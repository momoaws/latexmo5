import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { setLanguage, useLanguage } from "@/lib/i18n";

/** Changes the language of the page that is open; the start page has one address per language. */
export function LanguageSwitch() {
  const other = useLanguage() === "en" ? "de" : "en";
  const name = other === "en" ? "English" : "Deutsch";
  return (
    <button
      className="icon-button language-switch"
      lang={other}
      aria-label={name}
      title={name}
      onClick={() => setLanguage(other)}
    >
      {other.toUpperCase()}
    </button>
  );
}

/** Leads to the start page in the language on screen. */
export function HomeLink({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <Link to={useLanguage() === "en" ? "/en" : "/"} className={className}>
      {children}
    </Link>
  );
}
