import type { Language } from "@/lib/i18n";
import { COPY } from "./copy";

const ORIGIN = "https://latexmo5.lovable.app";

export const landingHead = (language: Language) => {
  const { title, description } = COPY[language];
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
    // Search engines show each visitor the version in their language.
    links: [
      { rel: "alternate", hrefLang: "de", href: `${ORIGIN}/` },
      { rel: "alternate", hrefLang: "en", href: `${ORIGIN}/en` },
    ],
  };
};
