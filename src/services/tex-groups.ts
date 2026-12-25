/** Reading {groups} and [options] of LaTeX; free of other modules, so every reader can use it. */

export function skipSpace(text: string, i: number): number {
  while (i < text.length && /\s/.test(text[i] ?? "")) i++;
  return i;
}

/** Reads a balanced {group} that starts at text[i]; returns its content and the index after it. */
export function readGroup(text: string, i: number): { content: string; end: number; start: number } | null {
  if (text[i] !== "{") return null;
  let depth = 0;
  for (let j = i; j < text.length; j++) {
    const ch = text[j];
    if (ch === "\\") j++;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0)
      return { content: text.slice(i + 1, j), end: j + 1, start: i + 1 };
  }
  return { content: text.slice(i + 1), end: text.length, start: i + 1 };
}

export function readOptional(text: string, i: number): { content: string; end: number } | null {
  if (text[i] !== "[") return null;
  let depth = 0;
  for (let j = i + 1; j < text.length; j++) {
    const ch = text[j];
    if (ch === "{") depth++;
    else if (ch === "}") depth--;
    else if (ch === "]" && depth <= 0) return { content: text.slice(i + 1, j), end: j + 1 };
  }
  return null;
}
