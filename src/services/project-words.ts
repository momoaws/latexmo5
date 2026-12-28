/**
 * The dictionary of the project: a plain text file in it, one word per line. So everybody who works
 * on the project has the same words, it is merged while people write at the same time, and it goes
 * along with exports, copies and git without any storage of its own.
 */
export const WORDS_FILE = "woerterbuch.txt";

const compare = (a: string, b: string) => a.localeCompare(b, "de");

/** One word per line; what stands behind a # is a note. */
export function projectWords(files: Record<string, string>): string[] {
  const lines = (files[WORDS_FILE] ?? "").split(/\r?\n/).map((line) => line.replace(/#.*/, "").trim());
  return [...new Set(lines.filter(Boolean))];
}

/** Puts each new word where the alphabet wants it and leaves every other line as it is. */
export function addProjectWords(files: Record<string, string>, words: string[]): Record<string, string> {
  const known = new Set(projectWords(files));
  const missing = [...new Set(words.map((word) => word.trim()))].filter((word) => word && !known.has(word));
  if (!missing.length) return files;
  const lines = (files[WORDS_FILE] ?? "").split("\n");
  while (lines.length && !lines[lines.length - 1]?.trim()) lines.pop();
  for (const word of missing) {
    const at = lines.findIndex((line) => {
      const entry = line.replace(/#.*/, "").trim();
      return entry !== "" && compare(entry, word) > 0;
    });
    lines.splice(at < 0 ? lines.length : at, 0, word);
  }
  return { ...files, [WORDS_FILE]: `${lines.join("\n")}\n` };
}

export function removeProjectWord(files: Record<string, string>, word: string): Record<string, string> {
  const text = files[WORDS_FILE];
  if (text === undefined) return files;
  const lines = text.split("\n").filter((line) => line.replace(/#.*/, "").trim() !== word);
  return { ...files, [WORDS_FILE]: lines.join("\n") };
}
