/**
 * The LaTeX service takes only so much at once. A project with larger pictures is still typeset:
 * the largest ones go out with fewer pixels, at the same size on the page.
 */

/** Refused above 40 MB (tried on 28 December 2026); the rest is room for quotation marks and names. */
export const REQUEST_LIMIT = 38_000_000;
/** Longest side in pixels, step by step until everything fits: 4000 fill a page with 340 dpi. */
const SIDES = [4000, 3000, 2200, 1600];
/** Smaller pictures stay as they are; making them smaller gains nothing. */
const WORTH = 700_000;

type Resource = { path?: string; content?: string; file?: string };
type Bytes = Uint8Array<ArrayBuffer>;
/** Pixels per unit, in each format's own notation: PNG pHYs or the header of a JPEG. */
type Density = { unit: number; x: number; y: number };

const sizeOf = (resource: Resource) =>
  resource.file?.length ?? new TextEncoder().encode(JSON.stringify(resource.content ?? "")).length;
export const requestSize = (resources: Resource[]): number =>
  resources.reduce((sum, resource) => sum + sizeOf(resource) + 200, 0);

const viewOf = (data: Uint8Array) => new DataView(data.buffer, data.byteOffset, data.byteLength);
const nameAt = (data: Uint8Array, at: number) => String.fromCharCode(...data.subarray(at, at + 4));

function crc(data: Uint8Array): number {
  let value = ~0;
  for (const byte of data) {
    value ^= byte;
    for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  }
  return ~value >>> 0;
}

export function pngDensity(data: Uint8Array): Density | null {
  const view = viewOf(data);
  for (let at = 8; at + 12 <= data.length; at += view.getUint32(at) + 12) {
    const name = nameAt(data, at + 4);
    if (name === "pHYs")
      return { x: view.getUint32(at + 8), y: view.getUint32(at + 12), unit: data[at + 16] ?? 0 };
    if (name === "IDAT") return null;
  }
  return null;
}

/** Notes the density behind the header, where a fresh PNG of the browser has none. */
export function withPngDensity(data: Uint8Array, { x, y, unit }: Density): Bytes {
  const chunk = new Uint8Array(21);
  const view = viewOf(chunk);
  view.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4);
  view.setUint32(8, Math.max(1, Math.round(x)));
  view.setUint32(12, Math.max(1, Math.round(y)));
  chunk[16] = unit;
  view.setUint32(17, crc(chunk.subarray(4, 17)));
  const header = 33;
  const result = new Uint8Array(data.length + chunk.length);
  result.set(data.subarray(0, header));
  result.set(chunk, header);
  result.set(data.subarray(header), header + chunk.length);
  return result;
}

/** Density of a JPEG, and its bytes without camera data: LaTeX ignores the rotation noted there. */
export function readJpeg(data: Uint8Array): { density: Density | null; plain: Bytes } {
  const view = viewOf(data);
  const parts = [data.subarray(0, 2)];
  let density: Density | null = null;
  let at = 2;
  while (at + 4 <= data.length && data[at] === 0xff) {
    const kind = data[at + 1] ?? 0;
    if (kind === 0xda) break;
    const end = at + 2 + view.getUint16(at + 2);
    if (kind === 0xe0 && nameAt(data, at + 4) === "JFIF")
      density = { unit: data[at + 11] ?? 0, x: view.getUint16(at + 12), y: view.getUint16(at + 14) };
    if (kind !== 0xe1) parts.push(data.subarray(at, end));
    at = end;
  }
  parts.push(data.subarray(at));
  const plain = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let to = 0;
  for (const part of parts) {
    plain.set(part, to);
    to += part.length;
  }
  return { density, plain };
}

export function withJpegDensity(data: Uint8Array, { x, y, unit }: Density): Bytes {
  const result = new Uint8Array(data);
  if (nameAt(result, 6) !== "JFIF") return result;
  const view = viewOf(result);
  result[13] = unit;
  view.setUint16(14, Math.min(65535, Math.max(1, Math.round(x))));
  view.setUint16(16, Math.min(65535, Math.max(1, Math.round(y))));
  return result;
}

const toBytes = (base64: string): Bytes => {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
};
const toBase64 = (bytes: Bytes): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error ?? new Error("unreadable"));
    reader.readAsDataURL(new Blob([bytes]));
  });

/** The picture with at most `side` pixels a side, as wide on the page as before. */
async function shrink(path: string, file: string, side: number): Promise<string> {
  const png = /\.png$/i.test(path);
  const data = toBytes(file);
  const jpeg = png ? null : readJpeg(data);
  const type = png ? "image/png" : "image/jpeg";
  const bitmap = await createImageBitmap(new Blob([jpeg?.plain ?? data], { type }));
  const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (context) context.imageSmoothingQuality = "high";
  context?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.9));
  if (!context || !blob) return file;
  const drawn = new Uint8Array(await new Response(blob).arrayBuffer());
  // Without a note LaTeX counts 72 pixels to the inch.
  const known = png ? pngDensity(data) : (jpeg?.density ?? null);
  const real = known?.unit && known.x && known.y ? known : null;
  const density = real ?? (png ? { unit: 1, x: 72 / 0.0254, y: 72 / 0.0254 } : { unit: 1, x: 72, y: 72 });
  const next = { unit: density.unit, x: density.x * scale, y: density.y * scale };
  return toBase64(png ? withPngDensity(drawn, next) : withJpegDensity(drawn, next));
}

/**
 * Makes the largest pictures smaller until the request fits. Returns the names of those that were
 * changed, or null when even that is not enough.
 */
export async function fitPictures(
  resources: Resource[],
  limit = REQUEST_LIMIT,
  smaller = shrink,
): Promise<string[] | null> {
  if (requestSize(resources) <= limit) return [];
  const changed = new Set<string>();
  const originals = new Map(resources.map((resource) => [resource, resource.file]));
  for (const side of SIDES) {
    const large = resources
      .filter(({ path = "", file = "" }) => /\.(png|jpe?g)$/i.test(path) && file.length > WORTH)
      .sort((a, b) => sizeOf(b) - sizeOf(a));
    for (const resource of large) {
      const { path = "" } = resource;
      const original = originals.get(resource) ?? "";
      // Always from the original, so quality is lost only once. One that cannot be read stays.
      const next = await smaller(path, original, side).catch(() => original);
      if (next.length < sizeOf(resource)) {
        resource.file = next;
        changed.add(path);
      }
      if (requestSize(resources) <= limit) return [...changed];
    }
  }
  return null;
}
