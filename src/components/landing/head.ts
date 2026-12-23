import type { Language } from "@/lib/i18n";
import { COPY } from "./copy";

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
  };
};
