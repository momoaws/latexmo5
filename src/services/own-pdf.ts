import type { LatexProblem } from "./latex-log";
import type { SyncMap } from "./synctex";

/** What only our own LaTeX service (pdf-service/) can do; see its server.py. */

/** R code was worked out first (knitr): the LaTeX made from it, and where its lines come from. */
export type Knitr = { tex: string; lines: number[] };
/** An answer of our own service. */
export type Bundle = {
  pdf: Uint8Array<ArrayBuffer>;
  synctex: Uint8Array<ArrayBuffer> | null;
  log: string;
  knitr: Knitr | null;
};

function bytes(base64: string): Uint8Array<ArrayBuffer> {
  const text = atob(base64);
  const result = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) result[i] = text.charCodeAt(i);
  return result;
}

export function readKnitr(value: unknown): Knitr | null {
  if (typeof value !== "object" || value === null) return null;
  const { tex, lines } = value as Record<string, unknown>;
  return typeof tex === "string" && Array.isArray(lines) && lines.every(Number.isInteger)
    ? { tex, lines: lines as number[] }
    : null;
}

export function readBundle(value: unknown): Bundle | null {
  if (typeof value !== "object" || value === null) return null;
  const { pdf, synctex, log, knitr } = value as Record<string, unknown>;
  if (typeof pdf !== "string") return null;
  try {
    return {
      pdf: bytes(pdf),
      synctex: typeof synctex === "string" ? bytes(synctex) : null,
      log: typeof log === "string" ? log : "",
      knitr: readKnitr(knitr),
    };
  } catch {
    return null;
  }
}

/** Leads clicks in the PDF to the lines people wrote instead of those knitr made. */
export function syncToSource(map: SyncMap, main: string, { lines }: Knitr): SyncMap {
  const here = <S extends { tag: number; line: number }>(spot: S): S =>
    map.files.get(spot.tag) === main ? { ...spot, line: lines[spot.line - 1] ?? spot.line } : spot;
  return {
    files: map.files,
    boxes: map.boxes.map((box) => ({ ...here(box), spots: box.spots.map(here) })),
  };
}

/** The same for errors; they were read from the log with the LaTeX knitr made as main file. */
export function problemsToSource(
  problems: LatexProblem[],
  main: string,
  source: string,
  { lines }: Knitr,
): LatexProblem[] {
  const written = source.split("\n");
  return problems.map((problem) => {
    const line = problem.file === main && problem.line ? lines[problem.line - 1] : undefined;
    return line ? { ...problem, line, quote: written[line - 1]?.trim() ?? "" } : problem;
  });
}

/** A secret for the intermediate files of one opened project. */
export const newCacheSecret = (): string =>
  [...crypto.getRandomValues(new Uint8Array(24))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

export type TexLiveVersions = { years: string[]; standard: string };

/** The TeX Live versions the service has; null when it does not answer. */
export async function texLiveVersions(builds: string): Promise<TexLiveVersions | null> {
  try {
    const answer: unknown = await (await fetch(new URL("/info", builds))).json();
    const { texlive, default: standard } = answer as Record<string, unknown>;
    if (!Array.isArray(texlive) || typeof standard !== "string") return null;
    return { years: texlive.filter((year): year is string => typeof year === "string"), standard };
  } catch {
    return null;
  }
}
