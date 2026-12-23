import { createFileRoute } from "@tanstack/react-router";
import {
  DraftNotice,
  LegalPage,
  OperatorAddress,
  OperatorEmail,
  OperatorPhone,
} from "@/components/Legal";
import { OPERATOR } from "@/services/operator";

const DESCRIPTION = "Anbieterkennzeichnung und Kontakt zu LaTeX AI Studio.";

export const Route = createFileRoute("/impressum")({
  head: () => ({
    meta: [
      { title: "Impressum | LaTeX AI Studio" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Impressum | LaTeX AI Studio" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ImprintPage,
});

function ImprintPage() {
  return (
    <LegalPage>
      <h1>Impressum</h1>
      <DraftNotice />

      <section>
        <h2>Angaben gemäß § 5 DDG</h2>
        <OperatorAddress />
      </section>

      <section>
        <h2>Kontakt</h2>
        <p>
          E-Mail: <OperatorEmail />
          {OPERATOR.phone !== null && (
            <>
              <br />
              Telefon: <OperatorPhone />
            </>
          )}
        </p>
      </section>

      {OPERATOR.register && (
        <section>
          <h2>Registereintrag</h2>
          <p>{OPERATOR.register}</p>
        </section>
      )}

      {OPERATOR.vatId && (
        <section>
          <h2>Umsatzsteuer- oder Wirtschafts-Identifikationsnummer</h2>
          <p>{OPERATOR.vatId}</p>
        </section>
      )}

      <section>
        <h2>Verbraucherstreitbeilegung</h2>
        <p>
          Wir sind nicht bereit und nicht verpflichtet, an Streitbeilegungsverfahren vor einer
          Verbraucherschlichtungsstelle teilzunehmen.
        </p>
      </section>
    </LegalPage>
  );
}
