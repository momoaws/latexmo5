import { t } from "@/lib/i18n";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { EditorView } from "@codemirror/view";
import { ArrowUp, Check, LoaderCircle, RotateCcw, Search, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { bibKeys, searchLiterature, type LiteratureResult } from "@/services/citations";
import { citeCommand } from "@/services/cite-insert";
import { citedKeys, projectBib } from "@/services/cite-guard";
import {
  INLINE_ACTIONS,
  INLINE_SYSTEM,
  KEYWORDS_SYSTEM,
  cleanEdit,
  cleanLatex,
  inlinePrompt,
  keepLanguage,
  plainQuery,
  type InlineAction,
} from "@/services/inline-actions";
import {
  NATURAL_LIMIT,
  checkFacts,
  naturalRules,
  naturalTask,
  styleSample,
  type FactCheck,
} from "@/services/natural-style";
import { inlineTask } from "@/services/prompt-brief";
import { usePromptHistory } from "@/hooks/use-prompt-history";
import { diffLines } from "@/services/versions";

export type Ask = (request: {
  system: string;
  prompt: string;
  signal: AbortSignal;
  maxTokens?: number;
  onToken?: (text: string) => void;
}) => Promise<string>;

type Range = { from: number; to: number; text: string };
type Step =
  | { name: "menu" }
  | {
      name: "edit";
      task: string;
      build: boolean;
      /** Only the style may change: the answer is checked before it can be accepted. */
      natural: boolean;
      answer: string;
      done: boolean;
    }
  | { name: "cite"; query: string; results: LiteratureResult[] | null; error: string };

const QUICK = ["rewrite", "natural", "shorten", "academic", "cite"];
const WIDTH = 380;
/** Instructions typed since the page was opened; every file has its own menu, so they live here. */
const typedBefore: string[] = [];

/** What a change of style did to citations, numbers and formulas. */
function FactNote({ check }: { check: FactCheck }) {
  const list = (parts: string[]) =>
    [...new Set(parts)]
      .slice(0, 4)
      .map((part) => (part.length > 60 ? `${part.slice(0, 60)} …` : part))
      .join(" · ");
  if (check.missing.length || check.added.length)
    return (
      <p className="inline-warning" role="alert">
        {t("Nicht übernommen, weil sich mehr als der Stil geändert hat.")}
        {check.missing.length > 0 && ` ${t("Fehlt: {0}.", list(check.missing))}`}
        {check.added.length > 0 && ` ${t("Neu: {0}.", list(check.added))}`}
      </p>
    );
  if (check.softer.length)
    return (
      <p className="inline-warning">
        {t(
          "Eine Einschränkung oder Verneinung könnte fehlen: {0}. Bitte prüfe, ob die Aussage noch stimmt.",
          list(check.softer),
        )}
      </p>
    );
  if (check.moved)
    return (
      <p className="inline-warning">
        {t(
          "Belege, Zahlen oder Formeln stehen jetzt in anderer Reihenfolge. Bitte prüfe, ob sie noch zur richtigen Aussage gehören.",
        )}
      </p>
    );
  return (
    <p className="inline-note">
      {t(
        "Belege, Zahlen, Formeln und LaTeX-Befehle sind unverändert. Lies trotzdem nach, ob die Aussage noch stimmt.",
      )}
    </p>
  );
}

/** The words of both texts in one line of reading, old ones marked as gone and new ones as added. */
function WordDiff({ before, after }: { before: string; after: string }) {
  const split = (text: string) => text.trim().split(/\s+/).join("\n");
  return (
    <p className="inline-diff">
      {diffLines(split(before), split(after)).map((word, i) =>
        word.type === "same" ? (
          `${word.text} `
        ) : word.type === "add" ? (
          <ins key={i}>{word.text} </ins>
        ) : (
          <del key={i}>{word.text} </del>
        ),
      )}
    </p>
  );
}

/**
 * AI actions right at the text: a small bar under a selection, the full menu with ⌘K / Ctrl+K.
 * Nothing changes in the document before the visitor accepts the result.
 */
export function InlineAssist(p: {
  view: EditorView | null;
  selection: string;
  /** Goes up each time the button or the shortcut is pressed: opens the menu, or closes what is open. */
  shortcut: number;
  files: Record<string, string>;
  ready: boolean;
  onSettings: () => void;
  onAsk: Ask;
  /** Replaces the range and adds what the code needs to the preamble. */
  onAccept: (range: { from: number; to: number }, latex: string) => void;
  /** Adds the source to the .bib file and returns its key. */
  onCite: (item: LiteratureResult) => string;
}) {
  const [range, setRange] = useState<Range | null>(null);
  const [step, setStep] = useState<Step>({ name: "menu" });
  const [full, setFull] = useState(false);
  const [text, setText] = useState("");
  const recall = usePromptHistory(text, setText, () => typedBefore);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const working = step.name !== "menu" || full;
  const workingRef = useRef(working);
  workingRef.current = working;

  useEffect(() => () => abort.current?.abort(), []);

  const read = (view: EditorView): Range => {
    const { from, to } = view.state.selection.main;
    return { from, to, text: view.state.sliceDoc(from, to) };
  };
  const close = (refocus = true) => {
    abort.current?.abort();
    setRange(null);
    setStep({ name: "menu" });
    setFull(false);
    setText("");
    if (refocus) p.view?.focus();
  };
  const closeRef = useRef(close);
  closeRef.current = close;

  // The bar follows the selection once the mouse is released, unless something is in progress.
  useEffect(() => {
    if (workingRef.current || !p.view) return;
    const view = p.view;
    const show = () => {
      if (workingRef.current) return;
      const next = read(view);
      setRange(next.text.trim().length > 1 ? next : null);
    };
    const timer = window.setTimeout(show, 250);
    return () => window.clearTimeout(timer);
  }, [p.selection, p.view]);

  const seen = useRef(p.shortcut);
  useEffect(() => {
    if (p.shortcut === seen.current || !p.view) return;
    seen.current = p.shortcut;
    if (workingRef.current) {
      closeRef.current();
      return;
    }
    setRange(read(p.view));
    setStep({ name: "menu" });
    setFull(true);
  }, [p.shortcut, p.view]);
  // A hidden field takes no focus, so this waits until the menu has its place.
  const placed = place !== null;
  useEffect(() => {
    if (placed && full && step.name === "menu") input.current?.focus();
  }, [placed, full, step.name]);

  // Below the selection, above it when there is no room, always inside the editor.
  useLayoutEffect(() => {
    const view = p.view;
    if (!view || !range) {
      setPlace(null);
      return;
    }
    const update = () => {
      const area =
        box.current?.parentElement?.getBoundingClientRect() ?? view.dom.getBoundingClientRect();
      const size = view.state.doc.length;
      const end = view.coordsAtPos(Math.min(range.to, size));
      const start = view.coordsAtPos(Math.min(range.from, size));
      const height = box.current?.offsetHeight ?? 40;
      const width = Math.min(box.current?.offsetWidth ?? WIDTH, area.width - 16);
      const below = end ? end.bottom - area.top + 6 : area.height / 3;
      const above = start ? start.top - area.top - height - 6 : 8;
      const top = below + height > area.height - 8 && above > 8 ? above : below;
      setPlace({
        left: Math.max(
          8,
          Math.min((end?.left ?? area.left + 60) - area.left - 40, area.width - width - 8),
        ),
        top: Math.max(8, Math.min(top, area.height - height - 8)),
      });
    };
    update();
    const observer = new ResizeObserver(update);
    if (box.current) observer.observe(box.current);
    view.scrollDOM.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      view.scrollDOM.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [range, p.view, step.name]);

  const search = async (query: string) => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setStep({ name: "cite", query, results: null, error: "" });
    const answers = await Promise.allSettled(
      (["crossref", "arxiv", "pubmed"] as const).map((source) => searchLiterature(query, source)),
    );
    if (controller.signal.aborted) return;
    const lists = answers.map((answer) => (answer.status === "fulfilled" ? answer.value : []));
    const results: LiteratureResult[] = [];
    for (let i = 0; i < 6; i++)
      for (const list of lists) {
        const item = list[i];
        if (item && !results.some((r) => r.title.toLowerCase() === item.title.toLowerCase()))
          results.push(item);
      }
    const down = answers.filter((answer) => answer.status === "rejected").length;
    setStep({
      name: "cite",
      query,
      results,
      error: down ? t("{0} von 3 Literaturdiensten haben nicht geantwortet.", down) : "",
    });
  };

  const run = async (task: string, build: boolean, natural = false) => {
    if (!range || !p.view) return;
    if (!p.ready) {
      close(false);
      p.onSettings();
      return;
    }
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setStep({ name: "edit", task, build, natural, answer: "", done: false });
    const doc = p.view.state.doc;
    const clean = (latex: string) => (build ? cleanLatex(latex) : cleanEdit(latex, range.text));
    const system = natural
      ? `${INLINE_SYSTEM}\n\n${naturalRules(styleSample(p.files, doc.toString(), range))}`
      : INLINE_SYSTEM;
    try {
      const answer = await p.onAsk({
        system,
        prompt: inlinePrompt(natural ? naturalTask(task, range.text) : task, range.text || text, {
          before: doc.sliceString(Math.max(0, range.from - 700), range.from),
          after: doc.sliceString(range.to, range.to + 400),
        }),
        signal: controller.signal,
        onToken: (part) => {
          if (!controller.signal.aborted)
            setStep({ name: "edit", task, build, natural, answer: clean(part), done: false });
        },
      });
      if (!controller.signal.aborted)
        setStep({ name: "edit", task, build, natural, answer: clean(answer), done: true });
    } catch (error) {
      if (controller.signal.aborted) return;
      toast.error(error instanceof Error ? error.message : t("KI-Anfrage fehlgeschlagen."));
      setStep({ name: "menu" });
    }
  };

  const start = async (action: InlineAction) => {
    if (!range) return;
    if (action.kind !== "cite") {
      if (!range.text.trim() && !text.trim()) {
        input.current?.focus();
        toast.info(
          action.kind === "build"
            ? t("Beschreibe zuerst, was entstehen soll.")
            : t("Markiere zuerst eine Stelle."),
        );
        return;
      }
      if (action.kind === "edit" && !range.text.trim()) {
        toast.info(t("Markiere zuerst eine Stelle."));
        return;
      }
      const natural = action.id === "natural";
      if (natural && range.text.length > NATURAL_LIMIT) {
        toast.info(
          t(
            "Bitte höchstens {0} Zeichen auf einmal markieren, etwa zwei bis drei Absätze.",
            NATURAL_LIMIT,
          ),
        );
        return;
      }
      const extra =
        range.text.trim() && text.trim() ? t(" Zusätzlicher Wunsch: {0}", text.trim()) : "";
      const rule =
        range.text.trim() && !action.translates ? ` ${keepLanguage(range.text)}` : "";
      void run(action.task + rule + extra, action.kind === "build", natural);
      return;
    }
    const passage = range.text.trim() || text.trim();
    if (!passage) {
      toast.info(t("Markiere zuerst die Aussage, die einen Beleg braucht."));
      return;
    }
    setStep({ name: "cite", query: "", results: null, error: "" });
    const controller = new AbortController();
    abort.current?.abort();
    abort.current = controller;
    let query = plainQuery(passage);
    if (p.ready)
      try {
        const words = await p.onAsk({
          system: KEYWORDS_SYSTEM,
          prompt: passage.slice(0, 2_000),
          signal: controller.signal,
          maxTokens: 1024,
        });
        query = plainQuery(words.split("\n").find((line) => line.trim()) ?? "") || query;
      } catch {
        /* The words of the passage itself still make a search. */
      }
    if (!controller.signal.aborted) void search(query);
  };

  /** Where the passage is now: typing elsewhere in the file may have moved it. */
  const current = (): { from: number; to: number } | null => {
    if (!range || !p.view) return null;
    // An empty place is the cursor, which the editor moves along with other people's typing.
    if (range.from === range.to) {
      const at = p.view.state.selection.main.head;
      return { from: at, to: at };
    }
    const source = p.view.state.doc.toString();
    if (source.slice(range.from, range.to) === range.text && range.to <= source.length)
      return range;
    const at = range.text ? source.indexOf(range.text) : -1;
    if (at < 0 || source.indexOf(range.text, at + 1) >= 0) {
      toast.error(t("Die Stelle wurde inzwischen bearbeitet. Bitte neu markieren."));
      return null;
    }
    return { from: at, to: at + range.text.length };
  };

  const accept = (latex: string) => {
    const target = current();
    if (!target) return;
    // A triple click also marks the line break; without it two paragraphs would run together.
    const marked = range?.text.trim() ? range.text : "";
    const lead = /^\s*/.exec(marked)?.[0].length ?? 0;
    const tail = /\s*$/.exec(marked)?.[0].length ?? 0;
    p.onAccept({ from: target.from + lead, to: target.to - tail }, latex);
    close();
  };

  const cite = (item: LiteratureResult) => {
    const target = current();
    if (!target || !p.view || !range) return;
    const passage = p.view.state.sliceDoc(target.from, target.to);
    const end = target.from + passage.replace(/[\s.,;:!?]+$/, "").length;
    const key = p.onCite(item);
    if (!key) return;
    p.view.dispatch({ changes: { from: end, insert: `~\\${citeCommand(p.files)}{${key}}` }, userEvent: "input" });
    toast.success(t("Beleg {0} eingefügt", key));
    close();
  };

  if (!range) return null;
  const chips = INLINE_ACTIONS.filter((action) => full || QUICK.includes(action.id));
  const unknown =
    step.name === "edit" && step.done
      ? citedKeys(step.answer).filter(
          (key) => !bibKeys(projectBib(p.files)).has(key) && !citedKeys(range.text).includes(key),
        )
      : [];
  const facts =
    step.name === "edit" && step.natural && step.done ? checkFacts(range.text, step.answer) : null;
  const broken = Boolean(facts && (facts.missing.length || facts.added.length));
  return (
    <div
      ref={box}
      className="inline-assist"
      role="dialog"
      aria-label={t("KI-Aktionen am Text")}
      style={{
        left: place?.left ?? 0,
        top: place?.top ?? 0,
        visibility: place ? "visible" : "hidden",
        ...(working ? { width: WIDTH } : {}),
      }}
      onKeyDown={(e) => {
        const again = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k";
        if (e.key === "Escape" || again) {
          e.preventDefault();
          e.stopPropagation();
          close();
        }
      }}
    >
      {step.name === "menu" && (
        <>
          {full && (
            <form
              className="inline-ask"
              onSubmit={(e) => {
                e.preventDefault();
                if (!text.trim()) return;
                typedBefore.push(text.trim());
                void run(
                  inlineTask(
                    range.text.trim() ? text.trim() : `Erzeuge an dieser Stelle: ${text.trim()}`,
                    p.files,
                    range.text,
                  ),
                  !range.text.trim(),
                );
              }}
            >
              <Sparkles size={13} />
              <input
                ref={input}
                aria-label={t("Anweisung an die KI")}
                placeholder={
                  range.text.trim()
                    ? t("Was soll mit der Stelle passieren?")
                    : t("Beschreibe, was hier entstehen soll …")
                }
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={recall}
              />
              <button aria-label={t("Ausführen")} title={t("Ausführen")} disabled={!text.trim()}>
                <ArrowUp size={13} />
              </button>
              <button
                type="button"
                className="inline-close"
                aria-label={t("Schließen")}
                title={t("Schließen")}
                onClick={() => close()}
              >
                <X size={13} />
              </button>
            </form>
          )}
          <div className="inline-chips">
            {!full && <Sparkles size={12} />}
            {chips.map((action) => (
              <button
                key={action.id}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void start(action)}
              >
                {t(action.label)}
              </button>
            ))}
            {!full && (
              <button title={t("Alle KI-Aktionen (⌘K · Strg+K)")} onClick={() => setFull(true)}>
                {t("Mehr …")}
              </button>
            )}
          </div>
        </>
      )}
      {step.name === "edit" && (
        <>
          <div className="inline-result">
            {!step.answer ? (
              <p className="inline-wait">
                <LoaderCircle className="animate-spin" size={12} />
                {t("Schreibt …")}
              </p>
            ) : step.build || !range.text.trim() || !step.done ? (
              <pre>{step.answer}</pre>
            ) : (
              <WordDiff before={range.text} after={step.answer} />
            )}
          </div>
          {facts && <FactNote check={facts} />}
          {unknown.length > 0 && !broken && (
            <p className="inline-warning">
              {t(
                "Die KI hat Belege ergänzt, die nicht in deiner .bib-Datei stehen: {0}. Bitte prüfen oder vor dem Übernehmen neu versuchen.",
                unknown.join(", "),
              )}
            </p>
          )}
          <div className="inline-footer">
            <button
              className="strong"
              disabled={!step.done || !step.answer || broken}
              onClick={() => accept(step.answer)}
            >
              <Check size={12} />
              {range.text.trim() ? t("Ersetzen") : t("Einfügen")}
            </button>
            <button
              disabled={!step.done}
              onClick={() => void run(step.task, step.build, step.natural)}
            >
              <RotateCcw size={12} />
              {t("Neu versuchen")}
            </button>
            <span className="status-spacer" />
            <button onClick={() => close()}>
              <X size={12} />
              {t("Verwerfen")}
            </button>
          </div>
        </>
      )}
      {step.name === "cite" && (
        <>
          <form
            className="inline-ask"
            onSubmit={(e) => {
              e.preventDefault();
              if (step.query.trim()) void search(step.query.trim());
            }}
          >
            <Search size={13} />
            <input
              aria-label={t("Suchbegriffe")}
              value={step.query}
              placeholder={t("Suchbegriffe werden gewählt …")}
              onChange={(e) => setStep({ ...step, query: e.target.value })}
            />
            <button aria-label={t("Suchen")} disabled={!step.query.trim()}>
              <ArrowUp size={13} />
            </button>
          </form>
          <div className="inline-result">
            {step.results === null ? (
              <p className="inline-wait">
                <LoaderCircle className="animate-spin" size={12} />
                {t("Sucht in Crossref, arXiv und PubMed …")}
              </p>
            ) : step.results.length ? (
              step.results.map((item) => (
                <button
                  key={`${item.doi}${item.title}`}
                  className="inline-source"
                  onClick={() => cite(item)}
                >
                  <strong>{item.title}</strong>
                  <span>
                    {[item.authors.split(", ").slice(0, 3).join(", "), item.year, item.journal]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </button>
              ))
            ) : (
              <p className="inline-wait">{t("Keine Treffer. Versuche andere Suchbegriffe.")}</p>
            )}
            {step.error && <p className="inline-warning">{step.error}</p>}
          </div>
          <div className="inline-footer">
            <span>
              {t("Treffer sind echte Einträge. Ob sie die Aussage stützen, musst du prüfen.")}
            </span>
            <button onClick={() => close()}>
              <X size={12} />
              {t("Schließen")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
