import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_IMAGE_BYTES, isImageFile } from "../services/assets";
import { readProjectFiles } from "../services/load-files";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Stands in for the browser's own image reading, which the test environment lacks. */
function browser(png: Blob) {
  const close = vi.fn();
  vi.stubGlobal("createImageBitmap", async (file: File) => {
    if (file.size === 0) throw new Error("unreadable");
    return { width: 2, height: 2, close };
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage: vi.fn(),
  } as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done(png));
}

describe("uploading images LaTeX cannot print", () => {
  it("turns BMP and GIF into PNG files under a free name", async () => {
    browser(new Blob(["png"], { type: "image/png" }));
    const { added, problems } = await readProjectFiles(
      [new File(["bmp"], "Foto.BMP"), new File(["gif"], "Foto.gif")],
      {},
    );
    expect(problems).toEqual([]);
    expect(Object.keys(added)).toEqual(["Foto.png", "Foto-2.png"]);
    expect(added["Foto.png"]).toBe(`data:image/png;base64,${btoa("png")}`);
    expect(Object.keys(added).every(isImageFile)).toBe(true);
  });

  it("names the file that could not be read or is still too large", async () => {
    browser({ size: MAX_IMAGE_BYTES + 1 } as Blob);
    const broken = await readProjectFiles([new File([], "leer.bmp")], {});
    expect(broken.problems).toEqual(["leer.bmp konnte nicht gelesen werden."]);
    browser(new Blob([new Uint8Array(MAX_IMAGE_BYTES + 1)]));
    const large = await readProjectFiles([new File(["x"], "gross.bmp")], {});
    expect(large.added).toEqual({});
    expect(large.problems).toEqual(["gross.png ist größer als 25 MB. Bitte verkleinern."]);
  });
});
