/** Ein Artifact erreicht den LaTeX-Dienst nicht, also gibt es dort auch kein PDF anzuzeigen. */
export type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";

export function openPdf(): Promise<never> {
  return Promise.reject(new Error("Die PDF-Anzeige ist in dieser Testversion nicht verfügbar."));
}
