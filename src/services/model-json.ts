const N_COMMANDS =
  "n(?:abla|atural|earrow|eg|eq|e|ewcommand|ewline|ewpage|exists|i|ocite|oindent|olimits|onumber|ormalsize|ot|otin|u|ode)(?![a-zA-Z])";
const N_COMMAND = new RegExp(`^${N_COMMANDS}`);

/** What follows a quotation mark that really ends a string: the next entry, or the end of a list. */
const AFTER_STRING = /^\s*(?:$|,\s*["{[]|[)\s]*[}\]]\s*(?:$|[,}\]]))/;

/**
 * JSON as a model meant it: LaTeX commands whose backslash was not doubled, line breaks that
 * stand in a string as they are, and quotation marks inside a text, as in „Gruppe".
 */
function repair(json: string): string {
  let result = "";
  let quoted = false;
  let opened = 0;
  for (let i = 0; i < json.length; i++) {
    const c = json[i] ?? "";
    if (c === '"') {
      const rest = json.slice(i + 1);
      const name = /^\s*:/.test(rest) && /^\w+$/.test(json.slice(opened, i));
      if (quoted && !name && !AFTER_STRING.test(rest)) {
        result += '\\"';
        continue;
      }
      quoted = !quoted;
      opened = i + 1;
    }
    // Some close an edit with ")}".
    if (!quoted && c === ")") continue;
    if (!quoted || c !== "\\") {
      result += quoted && c === "\n" ? "\\n" : quoted && c === "\t" ? "\\t" : quoted && c === "\r" ? "" : c;
      continue;
    }
    const rest = json.slice(i + 1, i + 24);
    const escape =
      /^["\\/]/.test(rest) ||
      /^u[\da-fA-F]{4}/.test(rest) ||
      (rest.startsWith("n") && !N_COMMAND.test(rest)) ||
      /^[bfrt](?![a-zA-Z])/.test(rest);
    if (escape) {
      result += c + (rest[0] ?? "");
      i++;
    } else result += "\\\\";
  }
  return result;
}

/** "\textbf" with a single backslash is valid JSON, but reads as a tab and "extbf". */
const swallowed = (value: unknown): boolean =>
  typeof value === "string"
    ? /[\b\f]|[\t\r](?=[a-z])/.test(value)
    : typeof value === "object" && value !== null && Object.values(value).some(swallowed);

const TWICE = new RegExp(`\\\\\\\\(?=\\\\n|[a-zA-Z])|\\\\(?!${N_COMMANDS})n`, "g");

/** Text the model escaped twice: "\\n" stands in it as two characters, "\\begin" with two backslashes. */
export function unescapeTwice(text: string): string {
  if (!/\\n(?=\\|\s|$)/.test(text)) return text;
  return text.replace(TWICE, (match, at: number) => {
    if (match === "\\n") return "\n";
    // Two backslashes before a line break end a table row; before a command one is too many.
    return text.startsWith("\\n", at + 2) && !N_COMMAND.test(text.slice(at + 3)) ? match : "\\";
  });
}

/** Reads JSON a model wrote about LaTeX. Throws when it is not JSON even after repairs. */
export function parseModelJson(json: string): unknown {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return JSON.parse(repair(json));
  }
  if (!swallowed(value)) return value;
  try {
    return JSON.parse(repair(json));
  } catch {
    return value;
  }
}
