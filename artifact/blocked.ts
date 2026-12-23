/** Dienste, die die App direkt aus dem Browser anspricht und die ein Artifact nicht erreichen darf. */
const SERVICES: Record<string, string> = {
  "nicht-verbunden.invalid": "Konto und Cloud",
  "latex.ytotech.com": "PDF erstellen",
  "api.crossref.org": "Crossref-Suche",
  "eutils.ncbi.nlm.nih.gov": "PubMed-Suche",
  "api.openalex.org": "Suche nach freien PDFs",
  "api.github.com": "Abgleich mit GitHub",
  "gitlab.com": "Abgleich mit GitLab",
  "api.zotero.org": "Zotero-Abgleich",
  "api.mendeley.com": "Mendeley-Abgleich",
  "generativelanguage.googleapis.com": "KI-Assistent",
  "api.groq.com": "KI-Assistent",
  "api.cerebras.ai": "KI-Assistent",
  "openrouter.ai": "KI-Assistent",
  "api.mistral.ai": "KI-Assistent",
  "api.deepseek.com": "KI-Assistent",
};
export const BLOCKED_EVENT = "studio-blocked";

export function reportBlocked(feature: string): Error {
  window.dispatchEvent(new CustomEvent(BLOCKED_EVENT, { detail: feature }));
  return new Error(`${feature}: in dieser Testversion nicht verfügbar.`);
}

/** Meldet gesperrte Anfragen sofort und verständlich, statt sie still scheitern zu lassen. */
export function guardFetch(): void {
  const original = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const address = input instanceof Request ? input.url : String(input);
    const feature = SERVICES[new URL(address, document.baseURI).hostname];
    return feature ? Promise.reject(reportBlocked(feature)) : original(input, init);
  };
}
