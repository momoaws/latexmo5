import { t } from "@/lib/i18n";
import { isImageDataUrl, isImageFile } from "./assets";

/** What a whole project may weigh when it is brought along, pictures counted as the files they are. */
export const MAX_PROJECT_BYTES = 40 * 1024 * 1024;
/**
 * Its written files may take less: they are searched while typing, and in the cloud every save,
 * version and live document holds them again.
 */
export const MAX_TEXT_CHARS = 10_000_000;

/** Adds up files as they are read and explains itself once they are too much for one project. */
export function projectBudget(): (name: string, content: string) => void {
  let total = 0;
  let text = 0;
  return (name, content) => {
    // A picture is kept as base64, which takes a third more room than the file itself.
    if (isImageFile(name) && isImageDataUrl(content))
      total += Math.floor(((content.length - content.indexOf(",") - 1) * 3) / 4);
    else {
      total += content.length;
      text += content.length;
    }
    if (text > MAX_TEXT_CHARS)
      throw new Error(t("Die Textdateien des Projekts sind zusammen zu groß (max. 10 MB)."));
    if (total > MAX_PROJECT_BYTES) throw new Error(t("Das Projekt ist zu groß (max. 40 MB)."));
  };
}
