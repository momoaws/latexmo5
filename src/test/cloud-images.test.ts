import { beforeEach, describe, expect, it, vi } from "vitest";

/** The storage and the projects table as far as the app uses them. */
const objects = new Map<string, Blob>();
const rows = new Map<string, Record<string, unknown>>();
const calls = { upload: 0, download: 0 };
let broken = false;
const down = { data: null, error: { message: "Failed to fetch" } };

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    storage: {
      from: () => ({
        upload: async (path: string, blob: Blob) => {
          calls.upload++;
          if (broken) return down;
          if (objects.has(path))
            return { data: null, error: { message: "The resource already exists" } };
          objects.set(path, blob);
          return { data: { path }, error: null };
        },
        download: async (path: string) => {
          calls.download++;
          if (broken) return down;
          const data = objects.get(path);
          return data
            ? { data, error: null }
            : { data: null, error: { message: "Object not found", statusCode: "404" } };
        },
        list: async (folder: string) => ({
          data: [...objects.keys()]
            .filter((path) => path.startsWith(`${folder}/`))
            .map((path) => ({ name: path.slice(folder.length + 1) })),
          error: null,
        }),
        remove: async (paths: string[]) => ({
          data: paths.filter((path) => objects.delete(path)),
          error: null,
        }),
      }),
    },
    from: () => {
      let id = "";
      let action = () => rows.get(id);
      const query = {
        select: () => query,
        eq: (column: string, value: string) => {
          if (column === "id") id = value;
          return query;
        },
        insert: (row: Record<string, unknown>) => {
          id = `p${rows.size + 1}`;
          rows.set(id, { id, updated_at: "1", user_id: "u", ...row });
          return query;
        },
        update: (row: Record<string, unknown>) => {
          action = () => rows.set(id, { ...rows.get(id), ...row }).get(id);
          return query;
        },
        delete: () => {
          action = () => {
            rows.delete(id);
            return undefined;
          };
          return query;
        },
        single: async () => ({ data: action(), error: null }),
        maybeSingle: async () => ({ data: action() ?? null, error: null }),
        then: (done: (value: unknown) => unknown) => done({ data: action(), error: null }),
      };
      return query;
    },
  },
}));

const large = (letter: string) => `data:image/png;base64,${letter.repeat(3_000_000)}`;
const small = "data:image/png;base64,AAAA";
const project = (files: Record<string, string>) => ({
  title: "T",
  files,
  active: "main.tex",
  messages: [],
});

/** jsdom's Blob is unknown to Node's Response, which would read each one as "[object Blob]". */
vi.stubGlobal(
  "Response",
  class {
    constructor(private readonly blob: Blob) {}
    arrayBuffer = () =>
      new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
        reader.onerror = () => reject(reader.error);
        reader.readAsArrayBuffer(this.blob);
      });
  },
);

let cloud: typeof import("../services/cloud");
/** As after a reload: nothing is remembered. */
async function reload() {
  vi.resetModules();
  cloud = await import("../services/cloud");
}
beforeEach(async () => {
  objects.clear();
  rows.clear();
  calls.upload = calls.download = 0;
  broken = false;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  await reload();
});

describe("large images in the cloud", () => {
  it("keeps them out of the row and brings back exactly the same project", async () => {
    const files = { "main.tex": "x", "a.png": large("A"), "b.png": small, "copy.png": large("A") };
    const { id } = await cloud.createProject(project(files));
    const row = rows.get(id)?.["files"] as Record<string, string>;
    expect(row["a.png"]).toMatch(/^stored-image:[0-9a-f]{64}:image\/png$/);
    expect(row["b.png"]).toBe(small);
    expect(objects.size).toBe(1);

    await cloud.saveProject(id, project({ ...files, "main.tex": "y" }));
    expect(calls.upload).toBe(1);
    await reload();
    expect((await cloud.loadProject(id))?.files).toEqual({ ...files, "main.tex": "y" });
    await cloud.loadProject(id);
    expect(calls.download).toBe(1);
  });

  it("keeps the row small when many smaller images add up", async () => {
    const picture = (n: number) =>
      `data:image/png;base64,${String(n).padStart(4, "0").repeat(100_000)}`;
    const files: Record<string, string> = { "main.tex": "x", "logo.png": small };
    for (let n = 0; n < 60; n++) files[`${n}.png`] = picture(n);
    const { id } = await cloud.createProject(project(files));
    const row = rows.get(id)?.["files"] as Record<string, string>;
    expect(JSON.stringify(row).length).toBeLessThan(8_100_000);
    expect(row["logo.png"]).toBe(small);
    expect(objects.size).toBe(41);
    await cloud.saveProject(id, project({ ...files, "main.tex": "y" }));
    expect(calls.upload).toBe(41);
    await reload();
    expect((await cloud.loadProject(id))?.files).toEqual({ ...files, "main.tex": "y" });
  });

  it("never takes an unreachable image for a deleted one", async () => {
    const { id } = await cloud.createProject(project({ "main.tex": "", "a.png": large("A") }));
    await reload();
    broken = true;
    await expect(cloud.loadProject(id)).rejects.toThrow(/Bild a.png laden/);
    broken = false;
    objects.clear();
    const opened = await cloud.loadProject(id);
    expect(opened?.files["a.png"]).toMatch(/^stored-image:/);
    await cloud.saveProject(id, project(opened?.files ?? {}));
    expect((rows.get(id)?.["files"] as Record<string, string>)["a.png"]).toMatch(/^stored-image:/);
  });

  it("leaves no half project behind and saves nothing without its images", async () => {
    broken = true;
    const files = { "main.tex": "", "a.png": large("A") };
    await expect(cloud.createProject(project(files))).rejects.toThrow(/Bild a.png speichern/);
    expect(rows.size).toBe(0);
    broken = false;
    const { id } = await cloud.createProject(project({ "main.tex": "old" }));
    broken = true;
    await expect(cloud.saveProject(id, project(files))).rejects.toThrow();
    expect(rows.get(id)?.["files"]).toEqual({ "main.tex": "old" });
  });

  it("copies them with a project and deletes them with it", async () => {
    const first = await cloud.createProject(project({ "main.tex": "", "a.png": large("A") }));
    const opened = await cloud.loadProject(first.id);
    const second = await cloud.createProject(project(opened?.files ?? {}));
    expect(objects.size).toBe(2);
    await cloud.deleteProject(first.id);
    expect([...objects.keys()].every((path) => path.startsWith(`${second.id}/`))).toBe(true);
    expect(rows.has(first.id)).toBe(false);
  });
});
