import { t } from "@/lib/i18n";
import { supabase } from "@/integrations/supabase/client";
import { IMAGE_REFERENCE, dataUrlToBlob, isImageFile } from "./assets";
import { inTurns } from "./git-remote";

/**
 * Large images of cloud projects. The project's row is written again with every save, so an image
 * above INLINE_LIMIT lies in the file storage, named after its content, and the row only holds a
 * reference to it. Many smaller ones add up the same way: above ROW_LIMIT together, the largest of
 * them go there too. Everywhere else in the app an image stays the data URL it always was:
 * `cloud.ts` swaps the two when it saves and loads.
 */
const BUCKET = "project-images";
/** Characters of a data URL that still go into the row: a file of 2 MB. */
const INLINE_LIMIT = Math.ceil((2 * 1024 * 1024 * 4) / 3) + 100;
/** Characters all images left in the row may have together. */
const ROW_LIMIT = 8_000_000;
const DATA_URL = /^data:([a-z0-9.+/-]+);base64,/;

type Files = Record<string, string>;

/** Data URL → its reference, so neither hashing nor loading happens twice for the open project. */
const references = new Map<string, string>();
/** "project/hash" of what is known to be in the storage. */
const stored = new Set<string>();

function fail(action: string, error: { message: string }): Error {
  console.error(`${action}: ${error.message}`);
  return new Error(t("{0} fehlgeschlagen. Bitte Verbindung prüfen und erneut versuchen.", action));
}

/** Only the images of the project at hand are remembered; each one can take many megabytes. */
function remember(files: Files): void {
  const current = new Set(Object.values(files));
  for (const data of references.keys()) if (!current.has(data)) references.delete(data);
}

async function hashOf(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await new Response(blob).arrayBuffer());
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function toDataUrl(blob: Blob, mime: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result);
      resolve(`data:${mime};base64,${url.slice(url.indexOf(",") + 1)}`);
    };
    reader.onerror = () => reject(reader.error ?? new Error("unreadable"));
    reader.readAsDataURL(blob);
  });
}

/** The images that do not go into the row, each content with the names it has in the project. */
function outsideRow(files: Files): Map<string, string[]> {
  const images = Object.entries(files)
    .filter(([name, data]) => isImageFile(name) && DATA_URL.test(data))
    .sort(([a, x], [b, y]) => y.length - x.length || (a < b ? -1 : 1));
  let left = images.reduce((sum, [, data]) => sum + data.length, 0);
  const outside = new Map<string, string[]>();
  for (const [name, data] of images) {
    if (data.length <= INLINE_LIMIT && left <= ROW_LIMIT) break;
    left -= data.length;
    outside.set(data, [...(outside.get(data) ?? []), name]);
  }
  return outside;
}

export const hasLargeImages = (files: Files): boolean => outsideRow(files).size > 0;

/** The files as the row holds them. Uploads what the storage does not have yet. */
export async function storeLargeImages(projectId: string, files: Files): Promise<Files> {
  const row = { ...files };
  await inTurns([...outsideRow(files)], async ([data, names]) => {
    const mime = DATA_URL.exec(data)?.[1] ?? "";
    let reference = references.get(data);
    let blob: Blob | undefined;
    if (!reference) {
      blob = dataUrlToBlob(data);
      reference = `stored-image:${await hashOf(blob)}:${mime}`;
      references.set(data, reference);
    }
    const path = `${projectId}/${reference.split(":")[1]}`;
    if (!stored.has(path)) {
      const { error } = await supabase.storage
        .from(BUCKET)
        .upload(path, blob ?? dataUrlToBlob(data), { contentType: mime, cacheControl: "31536000" });
      // The name is the content, so an image that is already there is the same one.
      if (error && !/exists|duplicate/i.test(error.message))
        throw fail(t("Bild {0} speichern", names[0] ?? ""), error);
      stored.add(path);
    }
    for (const name of names) row[name] = reference;
  });
  remember(files);
  return row;
}

/**
 * The files with their images back in place. Without a connection this fails as a whole: a project
 * that is missing an image must never be taken for one whose image was deleted. An image that is
 * gone from the storage keeps its reference, so the rest of the project still opens.
 */
export async function loadLargeImages(projectId: string, row: Files): Promise<Files> {
  const files = { ...row };
  const wanted = new Map<string, string[]>();
  for (const [name, value] of Object.entries(row))
    if (IMAGE_REFERENCE.test(value)) wanted.set(value, [...(wanted.get(value) ?? []), name]);
  await inTurns([...wanted], async ([value, names]) => {
    const [, hash, mime = ""] = IMAGE_REFERENCE.exec(value) ?? [];
    const put = (url: string) => {
      for (const name of names) files[name] = url;
    };
    const path = `${projectId}/${hash}`;
    const known = [...references].find(([, reference]) => reference === value)?.[0];
    if (known) {
      put(known);
      return;
    }
    const { data, error } = await supabase.storage.from(BUCKET).download(path);
    if (error || !data) {
      const status = (error as { status?: number; statusCode?: string } | null) ?? {};
      if (status.statusCode === "404" || /not.?found/i.test(error?.message ?? "")) {
        console.error(`${names.join(", ")}: ${error?.message ?? "missing"}`);
        return;
      }
      throw fail(t("Bild {0} laden", names[0] ?? ""), error ?? { message: "empty" });
    }
    const url = await toDataUrl(data, mime);
    put(url);
    references.set(url, value);
    stored.add(path);
  });
  return files;
}

/** Removes a project's images; called right before the project itself is deleted. */
export async function deleteLargeImages(projectId: string): Promise<void> {
  const action = t("Bilder löschen");
  for (;;) {
    const { data, error } = await supabase.storage.from(BUCKET).list(projectId, { limit: 100 });
    if (error) throw fail(action, error);
    if (!data.length) break;
    const removed = await supabase.storage
      .from(BUCKET)
      .remove(data.map((item) => `${projectId}/${item.name}`));
    if (removed.error) throw fail(action, removed.error);
    // Nothing went although something is there: not allowed, and asking again would never end.
    if (!removed.data.length) throw fail(action, { message: "not removed" });
  }
  for (const path of stored) if (path.startsWith(`${projectId}/`)) stored.delete(path);
}
