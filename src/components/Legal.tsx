import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { OPERATOR, isComplete } from "@/services/operator";

/** A detail of the operator, or a visible gap while it is missing. */
function Detail({ value, missing }: { value: string; missing: string }) {
  return value.trim() ? <>{value}</> : <mark className="legal-gap">[{missing} fehlt noch]</mark>;
}

export function OperatorAddress() {
  return (
    <address className="legal-address">
      <Detail value={OPERATOR.name} missing="Name" />
      <br />
      <Detail value={OPERATOR.street} missing="Straße und Hausnummer" />
      <br />
      <Detail value={OPERATOR.city} missing="Postleitzahl und Ort" />
      <br />
      {OPERATOR.country}
    </address>
  );
}

export function OperatorEmail() {
  return OPERATOR.email.trim() ? (
    <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a>
  ) : (
    <Detail value="" missing="E-Mail-Adresse" />
  );
}

export function OperatorPhone() {
  return OPERATOR.phone === null ? null : <Detail value={OPERATOR.phone} missing="Telefonnummer" />;
}

/** Stands above the legal pages until every detail of the operator is filled in. */
export function DraftNotice() {
  if (isComplete(OPERATOR)) return null;
  return (
    <p className="legal-draft" role="note">
      <strong>Entwurf.</strong> Die markierten Angaben zum Betreiber fehlen noch. Der Text wurde
      nicht anwaltlich geprüft und ist keine Rechtsberatung.
    </p>
  );
}

export function LegalLinks() {
  return (
    <nav className="legal-links" aria-label="Rechtliches">
      <Link to="/impressum">Impressum</Link>
      <Link to="/datenschutz">Datenschutz</Link>
    </nav>
  );
}

/** Frame of the legal pages: top bar, content, links to both pages. */
export function LegalPage({ children }: { children: ReactNode }) {
  return (
    <div className="move-page">
      <header className="move-bar">
        <Link to="/" className="move-brand">
          LaTeX AI Studio
        </Link>
        <Link to="/studio" className="move-link">
          Zum Arbeitsbereich
          <ArrowRight size={13} />
        </Link>
      </header>
      <main className="move-main privacy-page">{children}</main>
      <LegalLinks />
    </div>
  );
}
