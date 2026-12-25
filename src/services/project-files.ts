import { t } from "@/lib/i18n";
import { isImageFile } from "./assets";
import { chosenMain, setMain } from "./compile-settings";
import type { Hunk } from "./changes";
import type { Message } from "./gemini";
import { TEXT_FILE, findMainFile } from "./migrate";
import { filesNaming, folderOf, moveFile } from "./tex-refs";

type Files = Record<string, string>;
const collator = new Intl.Collator("de", { numeric: true, sensitivity: "base" });
/** File names as people count them: "kapitel2" before "kapitel10". */
export const byFileName = (a: string, b: string): number => collator.compare(a, b);

const isTex = (name: string) => /\.tex$/i.test(name);

/** The name as it will be stored; throws a readable message when it cannot be used. */
export function checkFileName(typed: string, existing: Files): string {
  const name = typed.trim().normalize("NFC");
  const parts = name.split("/");
  if (
    name.length > 300 ||
    !/^[\p{L}\p{N}_./ -]+$/u.test(name) ||
    parts.some((part) => !part || part.startsWith(".") || part !== part.trim())
  )
    throw new Error(
      t(
        "Bitte nur Buchstaben, Ziffern, Leerzeichen, Punkt, _ und - verwenden. Ordner mit / trennen.",
      ),
    );
  if (!TEXT_FILE.test(name) && !isImageFile(name))
    throw new Error(t("{0}: Dieses Dateiformat wird nicht unterstützt.", name));
  if (existing[name] !== undefined) throw new Error(t("Diese Datei existiert bereits."));
  // A file cannot also be a folder once the project is unpacked somewhere.
  if (
    Object.keys(existing).some(
      (other) => other.startsWith(`${name}/`) || name.startsWith(`${other}/`),
    )
  )
    throw new Error(t("Ein Ordner kann nicht so heißen wie eine Datei."));
  return name;
}

/** Renames or moves a file and corrects the paths that lead to it. Throws a readable message. */
export function renameFile(
  files: Files,
  from: string,
  typed: string,
): { files: Files; name: string; changed: number } {
  const extension = /\.[^./]+$/.exec(from)?.[0] ?? "";
  const known = TEXT_FILE.test(typed.trim()) || isImageFile(typed.trim());
  const others = Object.fromEntries(Object.entries(files).filter(([name]) => name !== from));
  const name = checkFileName(known ? typed : `${typed.trim()}${extension}`, others);
  // The content stays what it is: a picture called .tex, or a PNG called .jpg, would break the document.
  const kind = (file: string) => file.split(".").pop()?.toLowerCase().replace("jpeg", "jpg");
  if (isImageFile(from) !== isImageFile(name) || (isImageFile(from) && kind(from) !== kind(name)))
    throw new Error(t("Die Endung {0} muss bleiben.", extension));
  const moved = moveFile(files, findMainFile(files), from, name);
  // The main file names itself in a comment when it was chosen by hand.
  const main = chosenMain(files) === from;
  return { ...moved, files: main ? setMain(moved.files, name) : moved.files, name };
}

/** "kapitel.tex" → "kapitel-2.tex", in the same folder, with the same content. */
export function duplicateFile(files: Files, name: string): { files: Files; name: string } {
  const folder = folderOf(name);
  const file = name.slice(folder.length);
  const dot = file.lastIndexOf(".");
  let copy = name;
  for (let number = 2; files[copy] !== undefined; number++)
    copy = `${folder}${file.slice(0, dot)}-${number}${file.slice(dot)}`;
  return { files: { ...files, [copy]: files[name] ?? "" }, name: copy };
}

/** Throws a readable message for the one file a project cannot do without. */
export function removeFile(files: Files, name: string): Files {
  const rest = Object.fromEntries(Object.entries(files).filter(([other]) => other !== name));
  if (isTex(name) && !Object.keys(rest).some(isTex))
    throw new Error(t("Die letzte .tex-Datei lässt sich nicht löschen."));
  return rest;
}

/** The files that would miss this one. */
export const usersOf = (files: Files, name: string): string[] =>
  filesNaming(files, findMainFile(files), name).filter((file) => file !== name);

/** Changes in the chat can still be switched after their file got another name. */
export function renameInMessages(messages: Message[], from: string, to: string): Message[] {
  const affected = (hunk: Hunk) => hunk.file === from;
  const quoted = (message: Message) => message.passages?.some((item) => item.file === from);
  if (!messages.some((message) => message.changes?.some(affected) || quoted(message)))
    return messages;
  return messages.map((message) =>
    message.changes?.some(affected)
      ? {
          ...message,
          changes: message.changes.map((hunk) => (affected(hunk) ? { ...hunk, file: to } : hunk)),
        }
      : message.passages && quoted(message)
        ? {
            ...message,
            passages: message.passages.map((item) =>
              item.file === from ? { ...item, file: to } : item,
            ),
          }
        : message,
  );
}
