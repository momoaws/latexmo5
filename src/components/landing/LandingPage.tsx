import { Link } from "@tanstack/react-router";
import { ArrowRight, Check, ShieldAlert, ShieldCheck, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { ThemeMenu } from "@/components/ThemeMenu";
import { StudioLogo } from "@/components/StudioLogo";
import { savedLanguage, setLanguage, showLanguage, type Language } from "@/lib/i18n";
import { WORKSPACE_STORAGE_KEY } from "@/lib/storage-keys";
import shotDarkDe from "@/assets/landing/studio-dark-de.webp";
import shotDarkEn from "@/assets/landing/studio-dark-en.webp";
import shotLightDe from "@/assets/landing/studio-light-de.webp";
import shotLightEn from "@/assets/landing/studio-light-en.webp";
import { COPY } from "./copy";
import "./landing.css";

/** OpenAI hands out Prism projects until this day. */
const PRISM_EXPORT_ENDS = Date.UTC(2027, 0, 2);
const SHOTS = {
  de: { light: shotLightDe, dark: shotDarkDe },
  en: { light: shotLightEn, dark: shotDarkEn },
};

/** True when this browser already holds a project, so the page offers to go on with it. */
function useReturning(): boolean {
  const [returning, setReturning] = useState(false);
  useEffect(() => {
    try {
      setReturning(localStorage.getItem(WORKSPACE_STORAGE_KEY) !== null);
    } catch {
      /* Without storage there is nothing to go on with. */
    }
  }, []);
  return returning;
}

/** Offers the English page to visitors whose browser is not set to German and who chose nothing yet. */
function useEnglishHint(language: Language): boolean {
  const [hint, setHint] = useState(false);
  useEffect(
    () => setHint(language === "de" && !savedLanguage() && !/^de\b/i.test(navigator.language)),
    [language],
  );
  return hint;
}

export function LandingPage({ language }: { language: Language }) {
  const copy = COPY[language];
  const home = language === "en" ? "/en" : "/";
  const hint = useEnglishHint(language);
  // The address decides here. Whoever comes to the English page first keeps English in the studio.
  useEffect(() => {
    if (language === "en" && !savedLanguage()) setLanguage("en");
    else showLanguage(language);
  }, [language]);
  const open = useReturning() ? copy.hero.resume : copy.hero.open;
  return (
    <div className="landing">
      {hint && (
        <p className="landing-hint" lang="en">
          This page is also available in English.{" "}
          <Link to="/en" onClick={() => setLanguage("en")}>
            Read it in English
          </Link>
        </p>
      )}
      <header className="landing-bar">
        <Link to={home} className="landing-brand">
          <StudioLogo small />
          LaTeX AI Studio
        </Link>
        <nav>
          <Link to="/umzug" className="landing-nav-link">
            {copy.nav.move}
          </Link>
          <Link to="/datenschutz" className="landing-nav-link">
            {copy.nav.privacy}
          </Link>
          <Link
            to={language === "en" ? "/" : "/en"}
            className="icon-button language-switch"
            lang={language === "en" ? "de" : "en"}
            aria-label={language === "en" ? "Deutsch" : "English"}
            title={language === "en" ? "Deutsch" : "English"}
            onClick={() => setLanguage(language === "en" ? "de" : "en")}
          >
            {language === "en" ? "DE" : "EN"}
          </Link>
          <ThemeMenu />
          <Link to="/studio" className="landing-nav-open">
            {copy.nav.open}
          </Link>
        </nav>
      </header>

      <main>
        <section className="landing-hero">
          <h1>{copy.hero.title}</h1>
          <div>
            <p>{copy.hero.lead}</p>
            <div className="landing-actions">
              <Link to="/studio" className="landing-primary">
                {open}
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link to="/umzug" className="landing-secondary">
                {copy.hero.move}
              </Link>
            </div>
            <small>{copy.hero.note}</small>
          </div>
        </section>

        <div className="landing-shot">
          {(["light", "dark"] as const).map((theme) => (
            <img
              key={theme}
              className={`only-${theme}`}
              src={SHOTS[language][theme]}
              width={2880}
              height={1680}
              loading="lazy"
              alt={copy.shot}
            />
          ))}
        </div>

        <section className="landing-row">
          <div>
            <h2>{copy.cite.title}</h2>
            <p>{copy.cite.text}</p>
          </div>
          <div className="landing-sample">
            <pre>
              {copy.cite.sentence}
              {"\n\\cite{"}
              <span className="sample-good">vaswani2017</span>
              {", "}
              <span className="sample-bad">keller2025</span>
              {"}."}
            </pre>
            <div className="sample-note good">
              <ShieldCheck size={16} aria-hidden="true" />
              <p>
                <strong>vaswani2017</strong> · {copy.cite.found}
                <span>{copy.cite.foundText}</span>
              </p>
            </div>
            <div className="sample-note bad">
              <ShieldAlert size={16} aria-hidden="true" />
              <p>
                <strong>keller2025</strong> · {copy.cite.missing}
                <span>{copy.cite.missingText}</span>
              </p>
            </div>
          </div>
        </section>

        <section className="landing-row">
          <div>
            <h2>{copy.change.title}</h2>
            <p>{copy.change.text}</p>
          </div>
          <div className="landing-sample">
            <pre>
              {copy.change.before.map((line) => (
                <span key={line} className="sample-removed">{`− ${line}`}</span>
              ))}
              {copy.change.after.map((line) => (
                <span key={line} className="sample-added">{`+ ${line}`}</span>
              ))}
            </pre>
            <div className="sample-foot" aria-hidden="true">
              <span>{copy.change.line}</span>
              <span className="sample-accept">
                <Check size={13} />
                {copy.change.accept}
              </span>
            </div>
          </div>
        </section>

        <section className="landing-row">
          <div>
            <h2>{copy.error.title}</h2>
            <p>{copy.error.text}</p>
          </div>
          <div className="landing-sample">
            <pre>
              <span className="sample-line">
                <i>42</i>
                {copy.error.code}
              </span>
            </pre>
            <div className="sample-note bad">
              <TriangleAlert size={16} aria-hidden="true" />
              <p>
                {copy.error.message}
                <code>{copy.error.raw}</code>
              </p>
            </div>
          </div>
        </section>

        <section className="landing-prism">
          <h2>{copy.prism.title}</h2>
          <div>
            <p>{Date.now() < PRISM_EXPORT_ENDS ? copy.prism.until : copy.prism.after}</p>
            <Link to="/umzug" className="landing-secondary">
              {copy.prism.action}
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
        </section>

        <section className="landing-more">
          <h2>{copy.more.title}</h2>
          <dl>
            {copy.more.items.map(([name, text]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="landing-data">
          <h2>{copy.data.title}</h2>
          <div>
            <dl>
              {copy.data.rows.map(([name, text]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{text}</dd>
                </div>
              ))}
            </dl>
            <Link to="/datenschutz" className="landing-text-link">
              {copy.data.link}
            </Link>
          </div>
        </section>

        <section className="landing-end">
          <h2>{copy.end.title}</h2>
          <Link to="/studio" className="landing-primary">
            {open}
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </section>
      </main>

      <footer className="landing-foot">
        <span>LaTeX AI Studio</span>
        <nav>
          <Link to="/umzug">{copy.nav.move}</Link>
          <Link to="/datenschutz">{copy.nav.privacy}</Link>
          <Link to="/impressum">{copy.nav.imprint}</Link>
        </nav>
      </footer>
    </div>
  );
}
