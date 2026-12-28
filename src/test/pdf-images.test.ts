import { describe, expect, it } from "vitest";
import {
  fitPictures,
  pngDensity,
  readJpeg,
  withJpegDensity,
  withPngDensity,
} from "../services/pdf-images";

const picture = (path: string, size: number) => ({ path, file: "x".repeat(size) });

describe("pictures too large for the LaTeX service", () => {
  it("stay as they are while the project fits", async () => {
    const resources = [picture("a.png", 900_000)];
    expect(await fitPictures(resources, 1_000_000)).toEqual([]);
    expect(resources[0]?.file).toHaveLength(900_000);
  });

  it("get smaller from the largest on, and only as many as needed", async () => {
    const half = async (_path: string, file: string) => file.slice(0, file.length / 2);
    const resources = [picture("a.jpg", 1_000_000), picture("b.png", 3_000_000), { content: "x" }];
    expect(await fitPictures(resources, 2_600_000, half)).toEqual(["b.png"]);
    expect(resources[0]).toEqual(picture("a.jpg", 1_000_000));
  });

  it("are given up when nothing helps, such as for PDF figures", async () => {
    const broken = () => Promise.reject(new Error("unreadable"));
    expect(await fitPictures([picture("a.pdf", 3_000_000)], 1_000_000)).toBeNull();
    expect(await fitPictures([picture("a.png", 3_000_000)], 1_000_000, broken)).toBeNull();
  });

  it("keep their density and lose the camera's notes", () => {
    const png = new Uint8Array(45);
    png[11] = 13;
    png.set([0x49, 0x48, 0x44, 0x52], 12);
    png.set([0x49, 0x44, 0x41, 0x54], 37);
    expect(pngDensity(png)).toBeNull();
    expect(pngDensity(withPngDensity(png, { unit: 1, x: 5905.6, y: 11811 }))).toEqual({
      unit: 1,
      x: 5906,
      y: 11811,
    });
    const head = [0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 1, 0, 72, 0, 72, 0, 0];
    const jpeg = new Uint8Array([...head, 0xff, 0xe1, 0, 4, 9, 9, 0xff, 0xda, 1, 2]);
    const dense = withJpegDensity(jpeg, { unit: 1, x: 300, y: 150 });
    const { density, plain } = readJpeg(dense);
    expect(density).toEqual({ unit: 1, x: 300, y: 150 });
    expect([...plain.slice(20)]).toEqual([0xff, 0xda, 1, 2]);
  });
});
