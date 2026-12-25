import { useState } from "react";
import { ExternalLink, FilePlus2, Search } from "lucide-react";
import { locale, t } from "@/lib/i18n";
import {
  TEMPLATE_GROUPS,
  findTemplates,
  searchForm,
  templateLanguage,
  type Template,
} from "@/services/templates";
import type { ProjectEntry } from "./ProjectMenu";

type Kind = "all" | "own" | Template["group"];
type Choice = { own: ProjectEntry } | { template: Template };
const idOf = (choice: Choice) => ("own" in choice ? choice.own.id : choice.template.id);

/** All templates to begin with: the person's own ones first, then those of the studio. */
export function TemplateCatalog(p: {
  /** Projects the person keeps as templates. */
  own: ProjectEntry[];
  busy: boolean;
  onTemplate: (template: Template) => void;
}) {
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState<Kind>("all");
  const [language, setLanguage] = useState<"" | "de" | "en">("");
  const [picked, setPicked] = useState<string | null>(null);
  const group = kind === "all" || kind === "own" ? undefined : kind;
  const words = searchForm(search).split(/\s+/).filter(Boolean);
  // The language of an own project is not known without reading it, so that filter leaves them out.
  const own =
    group || language
      ? []
      : p.own.filter((project) => words.every((word) => searchForm(project.title).includes(word)));
  const shown: Choice[] = [
    ...own.map((project) => ({ own: project })),
    ...(kind === "own"
      ? []
      : findTemplates(search, { group, language: language || undefined }, t).map((template) => ({
          template,
        }))),
  ];
  const chosen = shown.find((choice) => idOf(choice) === picked);
  const source = chosen && "template" in chosen ? chosen.template.source : undefined;
  const kinds: Array<[Kind, string]> = [
    ["all", t("Alle")],
    ["own", t("Eigene")],
    ...TEMPLATE_GROUPS.map((name): [Kind, string] => [name, t(name)]),
  ];
  const nameOf = (choice: Choice) =>
    "own" in choice ? choice.own.title : t(choice.template.name);
  return (
    <>
      <div className="template-search">
        <label className="project-home-search">
          <Search size={14} />
          <input
            type="search"
            aria-label={t("Vorlagen durchsuchen")}
            placeholder={t("Zum Beispiel Poster oder Köln")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        {kind !== "own" && (
          <select
            className="project-home-order"
            aria-label={t("Sprache der Vorlage")}
            value={language}
            onChange={(event) => setLanguage(event.target.value as typeof language)}
          >
            <option value="">{t("Jede Sprache")}</option>
            <option value="de">{t("Deutsch")}</option>
            <option value="en">{t("Englisch")}</option>
          </select>
        )}
      </div>
      <div className="project-home-sections" role="group" aria-label={t("Art der Vorlage")}>
        {kinds.map(([name, label]) => (
          <button
            key={name}
            type="button"
            aria-pressed={kind === name}
            onClick={() => {
              setKind(name);
              if (name === "own") setLanguage("");
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="citation-list template-list">
        {shown.map((choice) => (
          <button
            key={idOf(choice)}
            className={choice === chosen ? "template-card active" : "template-card"}
            aria-pressed={choice === chosen}
            onClick={() => setPicked(idOf(choice))}
          >
            <strong>
              {nameOf(choice)}
              <em>
                {"own" in choice
                  ? t("Eigene Vorlage")
                  : `${t(choice.template.group)} · ${templateLanguage(choice.template) === "de" ? t("Deutsch") : t("Englisch")}`}
              </em>
            </strong>
            <span>
              {"template" in choice
                ? t(choice.template.description)
                : choice.own.updatedAt
                  ? t("Zuletzt geändert: {0}", new Date(choice.own.updatedAt).toLocaleDateString(locale(), { dateStyle: "medium" }))
                  : t("Gerade geöffnet")}
            </span>
          </button>
        ))}
        {!shown.length && (
          <p className="field-hint">
            {kind === "own" && !p.own.length
              ? t("Du hast noch keine eigene Vorlage. Wähle bei einem Projekt über die drei Punkte „Als Vorlage speichern“.")
              : t("Keine Vorlage passt zu dieser Suche.")}
          </p>
        )}
      </div>
      {source && (
        <p className="field-hint">{t("Grundlage:")}{" "}<a href={source.url} target="_blank" rel="noreferrer">
            {t(source.label)}
            <ExternalLink size={11} />
          </a>
        </p>
      )}
      <button
        className="primary-button full-width"
        disabled={!chosen || p.busy}
        onClick={() => {
          if (!chosen) return;
          if ("own" in chosen) chosen.own.onUseTemplate();
          else p.onTemplate(chosen.template);
        }}
      >
        <FilePlus2 size={14} />
        {chosen ? t("{0} als neues Projekt öffnen", nameOf(chosen)) : t("Vorlage auswählen")}
      </button>
      <p className="field-hint">{t("Deine anderen Projekte bleiben, wie sie sind.")}</p>
    </>
  );
}
