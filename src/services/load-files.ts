import { t } from "@/lib/i18n";
import {
  MAX_IMAGE_BYTES,
  isConvertedImage,
  isImageFile,
  readImageFile,
  safeImageName,
  toPng,
} from "./assets";
import { TEXT_FILE, readSource } from "./migrate";
import { blankProject } from "./starter";

/** Text is saved with every pause in typing, so it has to stay small. */
const MAX_TEXT_BYTES = 2 * 1024 * 1024;

/** BMP files are not compressed; what counts is the size of the PNG they become. */
const MAX_CONVERTED_BYTES = 100 * 1024 * 1024;

/** A name that is still free: "kapitel.tex", then "kapitel-2.tex". */
function freeName(wanted: string, existing: Record<string, string>): string {
  const name = wanted.replace(/[^\p{L}\p{N}_.-]+/gu, "-");
  const dot = name.lastIndexOf(".");
  let candidate = name;
  for (let number = 2; existing[candidate] !== undefined; number++)
    candidate = `${name.slice(0, dot)}-${number}${name.slice(dot)}`;
  return candidate;
}

/**
 * Reads files from the computer for an open project. Nothing somebody wrote is replaced: a file
 * whose name is taken gets a number, unless the one there is empty or still the blank frame.
 */
export async function readProjectFiles(
  uploads: File[],
  project: Record<string, string>,
  /** Where they go, such as "kapitel/"; empty for the top level. */
  folder = "",
): Promise<{ added: Record<string, string>; problems: string[] }> {
  const existing = Object.fromEntries(
    Object.entries(project)
      .filter(([name]) => name.startsWith(folder))
      .map(([name, content]) => [name.slice(folder.length), content]),
  );
  const added: Record<string, string> = {};
  const problems: string[] = [];
  const blank = blankProject();
  for (const upload of uploads) {
    let file = upload;
    if (isConvertedImage(upload.name) && upload.size <= MAX_CONVERTED_BYTES)
      try {
        file = await toPng(upload);
      } catch {
        problems.push(t("{0} konnte nicht gelesen werden.", upload.name));
        continue;
      }
    const image = isImageFile(file.name) || isConvertedImage(file.name);
    if (!image && !TEXT_FILE.test(file.name)) {
      problems.push(t("{0}: Dieses Dateiformat wird nicht unterstützt.", file.name));
      continue;
    }
    const limit = image ? MAX_IMAGE_BYTES : MAX_TEXT_BYTES;
    if (file.size > limit) {
      problems.push(t("{0} ist größer als {1} MB. Bitte verkleinern.", file.name, limit / 1024 / 1024));
      continue;
    }
    try {
      const taken = { ...existing, ...added };
      if (image) {
        added[safeImageName(file.name, taken)] = await readImageFile(file);
        continue;
      }
      const text = readSource(new Uint8Array(await file.arrayBuffer()));
      const there = existing[file.name];
      const replaceable =
        added[file.name] === undefined &&
        there !== undefined &&
        (!there.trim() || there === blank[file.name]);
      added[replaceable ? file.name : freeName(file.name, taken)] = text;
    } catch {
      problems.push(t("{0} konnte nicht gelesen werden.", file.name));
    }
  }
  return {
    added: Object.fromEntries(Object.entries(added).map(([name, content]) => [folder + name, content])),
    problems,
  };
}
