import { openPdf, type PDFDocumentProxy } from "@/lib/pdfjs";
import { joinPieces } from "./source-pdfs";

// What a finished PDF shows about itself, read in the browser. `handin-check.ts` judges it.

export type PdfFacts = {
  pages: number;
  bytes: number;
  /** Every page size once, in points, with the first page that has it. */
  sizes: Array<{ page: number; width: number; height: number }>;
  /** Pages with a font that is not in the file; pdf.js does not pass on its name. */
  missingFonts: number[];
  /** Pages that show "??" or "[?]". */
  unresolved: number[];
  /** First and last page of the main text; null when the bookmarks do not tell. */
  body: { from: number; to: number } | null;
};

/** A bookmark of the top level: its page, and whether it starts below the head of that page. */
export type Mark = { title: string; page: number; low: boolean };

// Whole titles, because "Inhaltsanalyse" and "Erklärungsansätze" are chapters of the text.
const DECLARATION = "(?:erklärung|versicherung|declaration|declaration of \\w+)$";
const FRONT = new RegExp(
  `^inhalt$|^contents$|^zusammenfassung$|abstract$|^kurzfassung|^(?:executive )?summary$|verzeichnis$|^list of |^abkürzungen$|^acronyms|^abbreviations|^vorwort|^preface|^dank|^acknowledg|^symbole$|^glossar|^titel|sperrvermerk|${DECLARATION}`,
  "i",
);
const BACK = new RegExp(
  `^literatur|^bibliogra|^quellen$|^references$|^anhang|^appendi|verzeichnis$|^list of |hilfsmittel$|KI-Tools$|^glossar|${DECLARATION}`,
  "i",
);

export function bodyOf(marks: Mark[], pages: number): PdfFacts["body"] {
  const start = marks.findIndex((mark) => !FRONT.test(mark.title));
  const first = marks[start];
  if (!first) return null;
  const end = marks.slice(start + 1).find((mark) => BACK.test(mark.title));
  // A list that begins in the middle of a page shares it with the end of the text.
  const to = end ? (end.low ? end.page : end.page - 1) : pages;
  return { from: first.page, to: Math.max(first.page, to) };
}

async function marksOf(doc: PDFDocumentProxy): Promise<Mark[]> {
  const marks: Mark[] = [];
  for (const item of (await doc.getOutline().catch(() => null)) ?? []) {
    const dest = typeof item.dest === "string" ? await doc.getDestination(item.dest) : item.dest;
    const target: unknown = dest?.[0];
    if (!dest || typeof target !== "object" || target === null) continue;
    const index = await doc
      .getPageIndex(target as Parameters<typeof doc.getPageIndex>[0])
      .catch(() => -1);
    if (index < 0) continue;
    const top: unknown = dest[3];
    const height = (await doc.getPage(index + 1)).view[3] ?? 842;
    marks.push({
      title: item.title,
      page: index + 1,
      low: typeof top === "number" && top < height * 0.72,
    });
  }
  return marks;
}

export async function readFacts(data: Uint8Array, signal?: AbortSignal): Promise<PdfFacts> {
  const doc = await openPdf(data);
  try {
    const { OPS } = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const sizes = new Map<string, PdfFacts["sizes"][number]>();
    const missing = new Set<number>();
    const unresolved: number[] = [];
    for (let number = 1; number <= doc.numPages; number++) {
      signal?.throwIfAborted();
      const page = await doc.getPage(number);
      const { width, height } = page.getViewport({ scale: 1 });
      const size = `${Math.round(width)}x${Math.round(height)}`;
      if (!sizes.has(size)) sizes.set(size, { page: number, width, height });
      const [text, operators] = await Promise.all([page.getTextContent(), page.getOperatorList()]);
      if (/\?\?|\[\?\]/.test(joinPieces(text.items as Parameters<typeof joinPieces>[0])))
        unresolved.push(number);
      operators.fnArray.forEach((operator, index) => {
        if (operator !== OPS.setFont) return;
        const id: unknown = (operators.argsArray[index] as unknown[] | null)?.[0];
        if (typeof id !== "string" || !page.commonObjs.has(id)) return;
        const font = page.commonObjs.get(id) as { missingFile?: boolean } | null;
        if (font?.missingFile) missing.add(number);
      });
      page.cleanup();
    }
    return {
      pages: doc.numPages,
      bytes: data.length,
      sizes: [...sizes.values()],
      missingFonts: [...missing],
      unresolved,
      body: bodyOf(await marksOf(doc), doc.numPages),
    };
  } finally {
    void doc.loadingTask.destroy();
  }
}
