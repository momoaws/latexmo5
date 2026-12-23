import { compileProject, type CompiledDocument } from "./compiler";
import { findMainFile } from "./migrate";

/** The document as the preview reads it, prepared for conversion into another format. */
export type ConvertibleDocument = {
  title: HTMLElement;
  author: HTMLElement;
  date: HTMLElement;
  abstract: HTMLElement;
  body: HTMLElement;
  /** Footnotes by their number. */
  footnotes: Map<string, HTMLElement>;
  english: boolean;
  errors: string[];
};

const IMAGE_PREFIX = "project-file:";

export function parseHtml(html: string): HTMLElement {
  return new DOMParser().parseFromString(`<!DOCTYPE html><body>${html}</body>`, "text/html").body;
}

/** The project file behind an image of the converted document. */
export function imageFile(image: Element): string {
  const source = image.getAttribute("src") ?? "";
  return source.startsWith(IMAGE_PREFIX)
    ? decodeURIComponent(source.slice(IMAGE_PREFIX.length))
    : "";
}

export function readDocument(files: Record<string, string>): ConvertibleDocument {
  const compiled: CompiledDocument = compileProject(files, {
    assetUrl: (name) => `${IMAGE_PREFIX}${encodeURIComponent(name)}`,
  });
  const body = parseHtml(compiled.body);
  const footnotes = new Map<string, HTMLElement>();
  const list = body.querySelector("section.paper-footnotes");
  list?.querySelectorAll("li").forEach((item) => {
    const text = item.querySelector("div");
    if (text) footnotes.set(item.id.replace(/^fn-/, ""), text);
  });
  list?.remove();
  const source = files[findMainFile(files)] ?? "";
  return {
    title: parseHtml(compiled.title),
    author: parseHtml(compiled.author),
    date: parseHtml(compiled.date),
    abstract: parseHtml(compiled.abstract),
    body,
    footnotes,
    english: !/\b(n?german|naustrian|nswissgerman)\b/.test(source),
    errors: compiled.diagnostics.filter((d) => d.severity === "error").map((d) => d.message),
  };
}

/** The LaTeX source KaTeX keeps next to every formula, or null for other elements. */
export function formulaSource(element: Element): string | null {
  if (!/(^| )katex(-display|-error)?( |$)/.test(element.getAttribute("class") ?? "")) return null;
  if (element.classList.contains("katex-error")) return element.textContent;
  return element.querySelector("annotation")?.textContent ?? null;
}
