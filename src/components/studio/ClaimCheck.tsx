import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  CircleHelp,
  FileUp,
  KeyRound,
  LoaderCircle,
  ScanSearch,
  ShieldAlert,
  Sparkles,
  Square,
  TriangleAlert,
} from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { toast } from "sonner";
import { t } from "@/lib/i18n";
import { readableError } from "@/lib/readable-error";
import { bibFiles } from "@/services/bib-edit";
import { parseBib } from "@/services/bibliography";
import {
  checkClaims,
  citedClaims,
  evidenceFor,
  otherPage,
  pageDiff,
  requestsNeeded,
  type ClaimResult,
  type ClaimRun,
  type Claim,
  type Evidence,
  type Task,
} from "@/services/claim-check";
import type { ProposedDiff } from "@/services/gemini";
import { findAbstracts, type FoundAbstract } from "@/services/related";
import { SOURCE_FOLDER, readSources, type SourceText } from "@/services/source-pdfs";
import "./science.css";

type Files = Record<string, string>;
type Group = {
  id: string;
  label: string;
  Icon: typeof Check;
  folded?: boolean;
  fits: (item: ClaimResult) => boolean;
};

/** What needs a decision comes first, what is fine stays folded. */
const GROUPS: Group[] = [
  { id: "contradicted", label: "Quelle widerspricht", Icon: ShieldAlert, fits: (item) => item.verdict === "contradicted" },
  { id: "partly", label: "Nur teilweise belegt", Icon: TriangleAlert, fits: (item) => item.verdict === "partly" },
  {
    id: "not_found",
    label: "Kein Beleg gefunden",
    Icon: CircleHelp,
    fits: (item) => item.kind === "pdf" && (item.verdict === "not_found" || item.verdict === "unproven"),
  },
  {
    id: "abstract",
    label: "Mit dem Abstract nicht zu klären",
    Icon: CircleHelp,
    fits: (item) => item.kind === "abstract" && (item.verdict === "not_found" || item.verdict === "unproven"),
  },
  { id: "supported", label: "Belegt", Icon: Check, folded: true, fits: (item) => item.verdict === "supported" },
  { id: "reference", label: "Nur Verweis, nichts zu belegen", Icon: Check, folded: true, fits: (item) => item.verdict === "reference" },
];

/** So long nobody may have typed before new citations are checked. */
const AUTO_PAUSE = 12_000;
/** More new citations at once were pasted or loaded, not written; those the visitor starts. */
const AUTO_MOST = 6;

/** A sentence as readers would see it, short enough for the list. */
const readable = (text: string) =>
  text
    .replace(/(?<!\\)%.*/g, "")
    .replace(/\\[a-zA-Z]*cite[a-zA-Z]*\*?(?:\[[^\]]*\])*\{([^{}]*)\}/gi, "[$1]")
    .replace(/\\[a-zA-Z]+\*?\{([^{}]*)\}/g, "$1")
    .replace(/~|\\[,;:!]/g, " ")
    .replace(/\\([%&_#$])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Checks whether the cited sources say what the sentences claim. The panel stays mounted while it
 * is closed, so the results are still there after a jump into the text.
 */
export function ClaimCheck(p: {
  open: boolean;
  onOpen: (open: boolean) => void;
  files: Files;
  english: boolean;
  /** The visitor's own access; null without a key. */
  company: string | null;
  budget: number;
  readOnly: boolean;
  onAsk: (request: { system: string; prompt: string; signal: AbortSignal }) => Promise<string>;
  onSettings: () => void;
  onJump: (file: string, line: number) => void;
  onApply: (diff: ProposedDiff) => boolean;
  onUpload: (files: File[], folder: string) => void;
  onOpenPaper: (name: string, page: number) => void;
  /** Whether newly written citations are checked without being asked. */
  auto: boolean;
  onAuto: (on: boolean) => void;
}) {
  const [papers, setPapers] = useState<{ files: Files; list: SourceText[] } | null>(null);
  const [abstracts, setAbstracts] = useState<Record<string, FoundAbstract | null>>({});
  const [results, setResults] = useState<Record<string, ClaimResult>>({});
  const [run, setRun] = useState<ClaimRun | null>(null);
  const [scope, setScope] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [settled, setSettled] = useState<Set<string>>(new Set());
  const stop = useRef<AbortController | null>(null);
  const upload = useRef<HTMLInputElement>(null);

  useEffect(() => () => stop.current?.abort(), []);
  useEffect(() => {
    if (!p.open) return;
    let stale = false;
    void readSources(p.files).then((list) => {
      if (!stale) setPapers({ files: p.files, list });
    });
    return () => {
      stale = true;
    };
  }, [p.open, p.files]);

  const claims = useMemo(() => (p.open ? citedClaims(p.files) : []), [p.open, p.files]);
  const entries = useMemo(
    () => (p.open ? bibFiles(p.files).flatMap((name) => parseBib(p.files[name] ?? "")) : []),
    [p.open, p.files],
  );
  const sections = useMemo(
    () => [...new Set(claims.map((claim) => claim.section))].filter(Boolean),
    [claims],
  );
  const chosen = useMemo(
    () => (sections.includes(scope) ? claims.filter((claim) => claim.section === scope) : claims),
    [claims, sections, scope],
  );
  const evidence = useMemo(() => {
    const texts = Object.fromEntries(
      Object.entries(abstracts).map(([key, item]) => [key, item?.abstract ?? ""]),
    );
    return evidenceFor(p.files, claims.map((claim) => claim.key), papers?.list ?? [], texts);
  }, [p.files, claims, papers, abstracts]);

  /** A result counts until the sentence changes or the whole paper replaces an abstract. */
  const isDone = (id: string, key: string, sources: Map<string, Evidence>) => {
    const result = results[id];
    return Boolean(result) && !(result?.kind === "abstract" && sources.get(key)?.kind === "pdf");
  };
  const tasksWith = (sources: Map<string, Evidence>): Task[] =>
    chosen.flatMap((claim) => {
      const own = sources.get(claim.key);
      return own && !isDone(claim.id, claim.key, sources) ? [{ claim, evidence: own }] : [];
    });
  const known = new Set(entries.map((entry) => entry.key));
  /** Sources OpenAlex has not been asked about. */
  const unasked = [...new Set(chosen.map((claim) => claim.key))].filter(
    (key) => known.has(key) && !evidence.has(key) && abstracts[key] === undefined,
  );
  const expected = useMemo(() => {
    if (!p.open || busy) return { claims: 0, requests: 0 };
    // Until OpenAlex has answered, every unknown source counts with an abstract of usual length.
    const guess = new Map(evidence);
    for (const key of unasked)
      guess.set(key, {
        key,
        title: "",
        kind: "abstract",
        texts: [{ name: "", pages: [{ page: 1, label: "", text: "x".repeat(1_500) }] }],
      });
    const tasks = tasksWith(guess);
    return { claims: tasks.length, requests: requestsNeeded(tasks, p.budget) };
    // Everything the two helpers read is listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.open, busy, evidence, abstracts, chosen, results, entries, p.budget]);

  const check = async (
    prepare: (signal: AbortSignal) => Promise<Task[]>,
  ): Promise<ClaimResult[]> => {
    const controller = new AbortController();
    stop.current = controller;
    setBusy(true);
    setRun(null);
    setError("");
    setNote("");
    try {
      const tasks = await prepare(controller.signal);
      controller.signal.throwIfAborted();
      if (!tasks.length) return [];
      const { results: found } = await checkClaims({
        tasks,
        budget: p.budget,
        signal: controller.signal,
        ask: (system, prompt, signal) => p.onAsk({ system, prompt, signal }),
        onProgress: (now) => {
          setRun(now);
          setResults((all) => ({
            ...all,
            ...Object.fromEntries(now.results.map((item) => [item.claim.id, item])),
          }));
        },
      });
      return found;
    } catch (reason) {
      if (!controller.signal.aborted)
        setError(readableError(reason, t("KI-Anfrage fehlgeschlagen.")));
      return [];
    } finally {
      setBusy(false);
      stop.current = null;
    }
  };

  /** The claims that can be compared, after asking OpenAlex for the abstracts still missing. */
  const gather = async (
    list: Claim[],
    texts: SourceText[],
    signal: AbortSignal,
  ): Promise<Task[]> => {
    const keys = list.map((claim) => claim.key);
    const sourcesWith = (all: Record<string, FoundAbstract | null>) =>
      evidenceFor(
        p.files,
        keys,
        texts,
        Object.fromEntries(Object.entries(all).map(([key, item]) => [key, item?.abstract ?? ""])),
      );
    let sources = sourcesWith(abstracts);
    const missing = bibFiles(p.files)
      .flatMap((name) => parseBib(p.files[name] ?? ""))
      .filter(
        ({ key }) => keys.includes(key) && !sources.has(key) && abstracts[key] === undefined,
      );
    if (missing.length)
      try {
        const found = await findAbstracts(missing, signal);
        const added = Object.fromEntries(missing.map(({ key }) => [key, found[key] ?? null]));
        setAbstracts((all) => ({ ...all, ...added }));
        sources = sourcesWith({ ...abstracts, ...added });
      } catch (reason) {
        signal.throwIfAborted();
        // The papers in the project can still be checked; the others are asked for next time.
        setNote(readableError(reason, t("OpenAlex ist gerade nicht erreichbar.")));
      }
    return list.flatMap((claim) => {
      const own = sources.get(claim.key);
      return own && !isDone(claim.id, claim.key, sources) ? [{ claim, evidence: own }] : [];
    });
  };
  const start = () => check((signal) => gather(chosen, papers?.list ?? [], signal));

  /** Citations that were there when the switch went on, or had their turn; null before that. */
  const settledIds = useRef<Set<string> | null>(null);
  const autoRun = useRef<() => Promise<void>>(async () => undefined);
  autoRun.current = async () => {
    const before = settledIds.current;
    if (!before) return;
    const fresh = citedClaims(p.files).filter((claim) => !before.has(claim.id));
    // Each one gets a single turn, so an error or a limit never sends it again and again.
    for (const claim of fresh) before.add(claim.id);
    if (!fresh.length || fresh.length > AUTO_MOST) return;
    const found = await check(async (signal) =>
      gather(fresh, await readSources(p.files), signal),
    );
    const doubtful = found.filter(
      (item) => item.verdict === "contradicted" || item.verdict === "partly",
    );
    if (doubtful.length && !shownNow.current)
      toast.warning(
        doubtful.length === 1
          ? t("Der neue Beleg {0} passt nicht ganz zur Quelle.", doubtful[0]?.claim.key ?? "")
          : t("{0} neue Belege passen nicht ganz zur Quelle.", doubtful.length),
        { action: { label: t("Ansehen"), onClick: () => p.onOpen(true) }, duration: 12_000 },
      );
  };
  const shownNow = useRef(p.open);
  shownNow.current = p.open;
  const automatic = p.auto && p.company !== null && !p.readOnly;
  useEffect(() => {
    if (!automatic) {
      settledIds.current = null;
      return;
    }
    settledIds.current ??= new Set(citedClaims(p.files).map((claim) => claim.id));
    if (busy) return;
    const timer = window.setTimeout(() => void autoRun.current(), AUTO_PAUSE);
    return () => window.clearTimeout(timer);
  }, [automatic, busy, p.files]);

  const searchOn = (item: ClaimResult) => {
    const own = evidence.get(item.claim.key);
    if (own) void check(async () => [{ claim: item.claim, evidence: own, seen: item.seen }]);
  };

  const shown = chosen.flatMap((claim) => {
    const result = results[claim.id];
    // Lines move while the text around a sentence changes.
    return result && !settled.has(claim.id) && isDone(claim.id, claim.key, evidence)
      ? [{ ...result, claim }]
      : [];
  });
  const settle = (item: ClaimResult) => setSettled((all) => new Set([...all, item.claim.id]));
  const withPaper = chosen.filter((claim) => evidence.get(claim.key)?.kind === "pdf").length;
  /** Sources without any text, with the number of sentences that rest on them. */
  const silent = new Map<string, number>();
  for (const claim of chosen)
    if (!evidence.has(claim.key) && !unasked.includes(claim.key))
      silent.set(claim.key, (silent.get(claim.key) ?? 0) + 1);
  const reading = p.open && !papers;

  const card = (item: ClaimResult, Icon: Group["Icon"]) => {
    const page = item.verdict === "supported" ? pageDiff(item, p.english) : null;
    // A rewritten sentence names the right page as well.
    const fix =
      item.fix &&
      (pageDiff({ ...item, claim: { ...item.claim, text: item.fix } }, p.english)?.replacement ??
        item.fix);
    const wrongPage = otherPage(item);
    const title = item.reason || item.claim.key;
    return (
      <div
        className={`check-item ${item.verdict === "contradicted" ? "fehler" : "hinweis"}`}
        key={item.claim.id}
      >
        <p>
          <Icon size={12} aria-hidden />
          <span>{item.verdict === "unproven" ? t("Die KI nannte eine Stelle, die so nicht in der Quelle steht. Ihr Urteil zählt deshalb nicht.") : title}</span>
        </p>
        <p className="change-text">{fix ? <del>{item.claim.text}</del> : <q>{readable(item.claim.text)}</q>}
          {fix && <> <ins>{fix}</ins></>}
        </p>
        {item.quote && (
          <blockquote className="claim-quote">
            <p>{item.quote}</p>
            <footer>
              {item.kind === "abstract"
                ? t("{0}, Abstract", item.claim.key)
                : item.cited
                  ? t("{0}, S. {1}", item.claim.key, item.cited)
                  : t("{0}, Seite {1} der Datei", item.claim.key, item.page)}
            </footer>
          </blockquote>
        )}
        {wrongPage && (
          <p className="field-hint">
            {t("Zitiert ist S. {0}, die Stelle steht auf S. {1}.", item.claim.page, item.cited)}
          </p>
        )}
        <div className="check-actions">
          <button
            className="text-button"
            onClick={() => {
              p.onOpen(false);
              p.onJump(item.claim.file, item.claim.line);
            }}
          >
            {t("{0}, Zeile {1}", item.claim.file, item.claim.line)}
          </button>
          {item.page > 0 && (
            <button className="text-button" onClick={() => p.onOpenPaper(item.name, item.page)}>
              {t("Seite öffnen")}
            </button>
          )}
          {item.kind === "pdf" && !item.quote && item.more && item.verdict !== "reference" && p.company !== null && (
            <button
              className="text-button"
              disabled={busy}
              title={t("Vergleicht den Satz mit weiteren Textstellen, 1 bis 2 Anfragen")}
              onClick={() => searchOn(item)}
            >
              {t("Weitersuchen")}
            </button>
          )}
          <span className="status-spacer" />
          {page && !p.readOnly && (
            <button className="text-button" onClick={() => p.onApply(page)}>
              {wrongPage ? t("Seite berichtigen") : t("Seite ergänzen")}
            </button>
          )}
          {fix && !p.readOnly && (
            <button
              className="text-button"
              onClick={() =>
                p.onApply({
                  file: item.claim.file,
                  title: t("Belege prüfen"),
                  original: item.claim.text,
                  replacement: fix,
                  reason: item.reason,
                }) && settle(item)
              }
            >
              <Check size={11} />
              {t("Übernehmen")}
            </button>
          )}
          <button className="text-button" onClick={() => settle(item)}>
            {t("Ausblenden")}
          </button>
        </div>
      </div>
    );
  };

  return (
    <Sheet open={p.open} onOpenChange={p.onOpen}>
      <SheetContent className="document-check flex w-full flex-col gap-3 sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{t("Belege prüfen")}</SheetTitle>
          <SheetDescription>
            {t("Sagt die zitierte Quelle wirklich, was der Satz behauptet?")}
          </SheetDescription>
        </SheetHeader>
        <div className="check-ai">
          {!claims.length ? (
            <p>{t("Im Dokument steht noch kein Satz mit einem Beleg.")}</p>
          ) : (
            <>
              {sections.length > 1 && (
                <select
                  className="field"
                  aria-label={t("Welcher Teil")}
                  value={sections.includes(scope) ? scope : ""}
                  disabled={busy}
                  onChange={(event) => setScope(event.target.value)}
                >
                  <option value="">{t("Ganzes Dokument")}</option>
                  {sections.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              )}
              <p>
                {reading ? (
                  <>
                    <LoaderCircle size={13} className="animate-spin" /> {t("Liest die Quellen-PDFs …")}
                  </>
                ) : (
                  chosen.length === 1
                    ? withPaper
                      ? t("1 Beleg, mit Quellen-PDF.")
                      : t("1 Beleg, ohne Quellen-PDF. Dann hilft höchstens der Abstract.")
                    : t("{0} Belege, davon {1} mit Quellen-PDF. Bei den übrigen hilft höchstens der Abstract.", chosen.length, withPaper)
                )}
              </p>
              <button className="secondary-button full-width" onClick={() => upload.current?.click()}>
                <FileUp size={13} />
                {t("PDFs hochladen")}
              </button>
              <input
                ref={upload}
                type="file"
                accept=".pdf,application/pdf"
                multiple
                className="hidden"
                aria-label={t("Quellen-PDFs auswählen")}
                onChange={(event) => {
                  const list = [...(event.target.files ?? [])];
                  event.target.value = "";
                  if (list.length) p.onUpload(list, SOURCE_FOLDER);
                }}
              />
              {p.company === null ? (
                <>
                  <p>{t("Den Vergleich macht die KI mit deinem eigenen API-Schlüssel.")}</p>
                  <button className="secondary-button full-width" onClick={p.onSettings}>
                    <KeyRound size={13} />
                    {t("API-Schlüssel eintragen")}
                  </button>
                </>
              ) : busy ? (
                <>
                  <p role="status">
                    <LoaderCircle size={13} className="animate-spin" />{" "}
                    {run
                      ? t("Anfrage {0} von {1} …", Math.min(run.done + 1, run.total), run.total)
                      : t("Holt fehlende Abstracts …")}
                  </p>
                  <button className="secondary-button full-width" onClick={() => stop.current?.abort()}>
                    <Square size={12} />
                    {t("Stopp")}
                  </button>
                </>
              ) : (
                expected.claims > 0 &&
                !reading && (
                  <>
                    <p>
                      {t("Die Sätze und passende Textstellen gehen an {0}, in etwa {1}.", p.company, expected.requests === 1 ? t("1 Anfrage") : t("{0} Anfragen", expected.requests))}{" "}
                      {unasked.length > 0 &&
                        t("Für fehlende Abstracts gehen DOI oder Titel an OpenAlex.")}
                    </p>
                    <button className="primary-button full-width" onClick={() => void start()}>
                      <Sparkles size={13} />
                      {expected.claims === 1
                        ? t("1 Beleg prüfen")
                        : t("{0} Belege prüfen", expected.claims)}
                    </button>
                  </>
                )
              )}
            </>
          )}
          {p.company !== null && !p.readOnly && (
            <>
              <label className="consent-label">
                <input
                  type="checkbox"
                  checked={p.auto}
                  onChange={(event) => p.onAuto(event.target.checked)}
                />
                {t("Neue Belege beim Schreiben von selbst prüfen")}
              </label>
              {p.auto && (
                <p className="field-hint">
                  {t("Startet nach einer kurzen Schreibpause mit deinem Schlüssel, meist 1 bis 2 Anfragen. Was schon im Text stand, prüfst du mit dem Knopf.")}
                </p>
              )}
            </>
          )}
          {error && <p className="error-text">{error}</p>}
          {note && <p className="field-hint">{note}</p>}
          {!busy && run && run.unanswered > 0 && (
            <p className="field-hint">
              {t("Für {0} Belege kam keine brauchbare Antwort. Prüfe sie noch einmal.", run.unanswered)}
            </p>
          )}
        </div>
        <div className="check-list">
          {shown.length > 0 && (
            <p className="field-hint">
              {t("Die KI kann falsch liegen. Jede Fundstelle hier steht aber wirklich so in der Quelle, das prüft die App.")}
            </p>
          )}
          {GROUPS.map((group) => {
            const own = shown.filter(group.fits);
            if (!own.length) return null;
            const heading = (
              <>
                {t(group.label)} <span>{own.length}</span>
              </>
            );
            const list = own.map((item) => card(item, group.Icon));
            return group.folded ? (
              <details key={group.id} className="claim-group">
                <summary>{heading}</summary>
                {list}
              </details>
            ) : (
              <section key={group.id} aria-label={t(group.label)}>
                <h4>{heading}</h4>
                {group.id === "not_found" && (
                  <p className="field-hint">
                    {t("Verglichen wurden nur die Textstellen, die am besten passen. Der Beleg kann trotzdem in der Quelle stehen.")}
                  </p>
                )}
                {group.id === "abstract" && (
                  <p className="field-hint">
                    {t("Lade diese Quellen als PDF hoch, dann prüft die KI den ganzen Text.")}
                  </p>
                )}
                {list}
              </section>
            );
          })}
          {silent.size > 0 && !reading && (
            <section aria-label={t("Kein Text vorhanden")}>
              <h4>
                {t("Kein Text vorhanden")} <span>{silent.size}</span>
              </h4>
              <p className="field-hint">
                {t("Ohne PDF und ohne Abstract lässt sich hier nichts prüfen. Ordnet die App ein PDF nicht selbst zu, wähle seinen Eintrag im Reiter „Literatur“.")}
              </p>
              {[...silent].map(([key, count]) => (
                <div className="check-item hinweis" key={key}>
                  <p>
                    <ScanSearch size={12} aria-hidden />
                    <span>
                      {key} ({count === 1 ? t("1 Beleg") : t("{0} Belege", count)})
                    </span>
                  </p>
                  {abstracts[key]?.pdf && (
                    <div className="check-actions">
                      <a className="text-button" href={abstracts[key]?.pdf} target="_blank" rel="noreferrer">
                        {t("Freies PDF öffnen")}
                      </a>
                    </div>
                  )}
                </div>
              ))}
            </section>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
