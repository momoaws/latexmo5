import { t, useLanguage } from "@/lib/i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { latex, latexCompletionSource } from "codemirror-lang-latex";
import { vscodeDark, vscodeLight } from "@uiw/codemirror-theme-vscode";
import { useTheme } from "@/lib/theme";
import {
  autocompletion,
  completionKeymap,
  type CompletionContext,
  type CompletionResult,
} from "@codemirror/autocomplete";
import { EditorState, Prec } from "@codemirror/state";
import { EDITOR_PHRASES } from "./editor-phrases";
import { EditorView, keymap } from "@codemirror/view";
import type { EditorView as View } from "@codemirror/view";
import {
  ArrowLeftRight,
  ChevronDown,
  FileCode2,
  LayoutPanelLeft,
  PanelBottom,
  PanelRight,
  Sparkles,
  Upload,
  ShieldCheck,
  BookOpen,
  Download,
  Check,
  Bold,
  Italic,
  Heading2,
  Sigma,
  SquareFunction,
  List,
  Table,
  Image,
  Quote,
  Percent,
  LocateFixed,
  GitBranch,
  GraduationCap,
  History,
  MessageSquarePlus,
  ScanLine,
} from "lucide-react";
import { catchUp, liveText, remoteMarks, setRemoteMarks, type RemoteMarks } from "./collab-editor";
import type { LiveDoc } from "@/services/live-doc";
import { citeMarks, setKnownKeys } from "./cite-marks";
import { InlineAssist, type Ask } from "./InlineAssist";
import { preparePreamble } from "@/services/inline-actions";
import type { LiteratureResult } from "@/services/citations";
import { errorMarks, setErrorMarks, type ErrorMark } from "./error-marks";
import { spellCheck } from "./spell-marks";
import { SpellMenu, useSpellCheck } from "./SpellMenu";
import { commentQuote } from "@/services/comments";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";

export type CiteOption = { key: string; detail: string };
export type EditorProps = {
  file: string;
  content: string;
  onChange: (value: string) => void;
  onView: (view: View) => void;
  selected: string;
  onSelection: (text: string) => void;
  dock: "bottom" | "right";
  onDock: () => void;
  onSwap: () => void;
  onTool: (tool: string) => void;
  onSendSelection: () => void;
  onSidebar: () => void;
  sidebarHidden: boolean;
  dirty: boolean;
  citeOptions: CiteOption[];
  labels: string[];
  onShowInPreview: (line: number) => void;
  /** Cursors of other people and commented lines in this file. */
  marks: RemoteMarks;
  /** Errors of the last real LaTeX run in this file. */
  errors: ErrorMark[];
  onCursor: (
    cursor: { line: number; col: number; toLine: number; toCol: number },
    anchor: number,
    head: number,
  ) => void;
  /**
   * The shared document this file is edited in; without it the editor works on `content`. With
   * `original` the document is a private copy and the editor shows how it differs.
   */
  live?: { doc: LiveDoc; original?: LiveDoc } | undefined;
  readOnly: boolean;
  /** Switch between editing and suggesting, or a note about what this person may do. */
  modeControl?: React.ReactNode;
  /** Set while a cloud project is open: comments and versions are available. */
  onComment?: ((line: number, quote: string) => void) | undefined;
  /** The project, for AI actions at the text and the language of the document; `files[file]` can be a keystroke behind the editor. */
  files: Record<string, string>;
  aiReady: boolean;
  onAsk: Ask;
  onAiSettings: () => void;
  /** Adds a source to the .bib file and returns its key. */
  onCite: (item: LiteratureResult) => string;
  /** Adds lines to another file, such as packages to the preamble of the main file. */
  onPatch: (file: string, at: number, insert: string) => void;
};

/** Replaces a range with generated LaTeX and loads what it needs in the preamble, as one undo step. */
export function acceptLatex(
  view: View,
  file: string,
  files: Record<string, string>,
  range: { from: number; to: number },
  latex: string,
  onPatch: (file: string, at: number, insert: string) => void,
): void {
  if (view.state.readOnly) return;
  const pre = preparePreamble({ ...files, [file]: view.state.doc.toString() }, latex);
  const line = view.state.doc.lineAt(range.from);
  const block = /^\s*(\\begin\{|\\\[|%)/.test(pre.snippet);
  // A block that comes in at the cursor gets lines of its own; a replaced passage keeps its place.
  const empty = range.from === range.to;
  const from = empty && block ? (line.text.trim() ? line.to : line.from) : range.from;
  const to = empty && block ? line.to : range.to;
  const insert = empty && block && line.text.trim() ? `\n${pre.snippet}` : pre.snippet;
  const here = pre.insert && pre.file === file && (pre.at <= from || pre.at >= to);
  if (pre.insert && pre.file !== file) onPatch(pre.file, pre.at, pre.insert);
  const shift = here && pre.at <= from ? pre.insert.length : 0;
  view.dispatch({
    changes: [{ from, to, insert }, ...(here ? [{ from: pre.at, insert: pre.insert }] : [])],
    selection: { anchor: from + shift + insert.length },
    scrollIntoView: true,
    userEvent: "input",
  });
  view.focus();
}

/** Wraps the selection, or inserts the snippet with the cursor where `|` stands. */
function insert(view: View, before: string, after = "", placeholder = ""): void {
  const range = view.state.selection.main;
  const selected = view.state.sliceDoc(range.from, range.to) || placeholder;
  view.dispatch({
    changes: { from: range.from, to: range.to, insert: `${before}${selected}${after}` },
    selection: {
      anchor: range.from + before.length,
      head: range.from + before.length + selected.length,
    },
    scrollIntoView: true,
    userEvent: "input",
  });
  view.focus();
}

/** Puts a block snippet on its own lines. */
function insertBlock(view: View, snippet: string, select: string): void {
  const range = view.state.selection.main;
  const line = view.state.doc.lineAt(range.from);
  const lead = line.text.trim() ? "\n" : "";
  const from = line.text.trim() ? line.to : line.from;
  const text = `${lead}${snippet}\n`;
  const start = from + text.indexOf(select);
  view.dispatch({
    changes: { from, to: line.to, insert: text },
    selection: select ? { anchor: start, head: start + select.length } : { anchor: from + text.length },
    scrollIntoView: true,
    userEvent: "input",
  });
  view.focus();
}

export function toggleComment(view: View): boolean {
  const { state } = view;
  const range = state.selection.main;
  const first = state.doc.lineAt(range.from).number;
  const last = state.doc.lineAt(range.to).number;
  const lines = Array.from({ length: last - first + 1 }, (_, i) => state.doc.line(first + i));
  const content = lines.filter((line) => line.text.trim());
  const uncomment = content.length > 0 && content.every((line) => /^\s*%/.test(line.text));
  view.dispatch({
    changes: content.map((line) => {
      const indent = /^\s*/.exec(line.text)?.[0].length ?? 0;
      if (!uncomment) return { from: line.from + indent, insert: "% " };
      const length = /^%\s?/.exec(line.text.slice(indent))?.[0].length ?? 0;
      return { from: line.from + indent, to: line.from + indent + length, insert: "" };
    }),
    userEvent: "input",
  });
  view.focus();
  return true;
}

const TABLE_SNIPPET = `\\begin{table}[htbp]
  \\centering
  \\caption{Beschreibung der Tabelle}
  \\label{tab:beispiel}
  \\begin{tabular}{lcr}
    \\toprule
    Spalte A & Spalte B & Spalte C \\\\
    \\midrule
    Wert 1 & Wert 2 & Wert 3 \\\\
    Wert 4 & Wert 5 & Wert 6 \\\\
    \\bottomrule
  \\end{tabular}
\\end{table}`;
const FIGURE_SNIPPET = `\\begin{figure}[htbp]
  \\centering
  \\includegraphics[width=0.8\\textwidth]{dateiname}
  \\caption{Beschreibung der Abbildung}
  \\label{fig:beispiel}
\\end{figure}`;

const SETUP = { foldGutter: true, highlightActiveLine: true, autocompletion: false };
/** The shared document brings its own undo, which leaves other people's changes alone. */
const LIVE_SETUP = { ...SETUP, history: false, historyKeymap: false };

export function EditorPane(p: EditorProps) {
  const view = useRef<View | null>(null);
  const cites = useRef(p.citeOptions);
  cites.current = p.citeOptions;
  const theme = useTheme();
  const language = useLanguage();
  const [created, setCreated] = useState<View | null>(null);
  const [shortcut, setShortcut] = useState(0);
  const labels = useRef(p.labels);
  labels.current = p.labels;

  const live = useRef(p.live).current;
  const spell = useSpellCheck(created, p.file, p.files, p.readOnly);
  const { handlers: spellHandlers } = spell;
  // With a live document the editor and the document update each other directly.
  const [initial] = useState(() => live?.doc.text(p.file).toString());

  const extensions = useMemo(() => {
    const commands = latexCompletionSource(true);
    const complete = (context: CompletionContext): CompletionResult | null => {
      const cite = context.matchBefore(
        /\\(?:cite[a-zA-Z]*|parencite|textcite|autocite|footcite|nocite)\*?(?:\[[^\]]*\])*\{[^}]*$/,
      );
      const ref = cite
        ? null
        : context.matchBefore(/\\(?:ref|eqref|autoref|cref|Cref|pageref)\{[^}]*$/);
      const found = cite ?? ref;
      if (found) {
        const from =
          found.from + Math.max(found.text.lastIndexOf("{"), found.text.lastIndexOf(",")) + 1;
        const lead = /^\s*/.exec(context.state.sliceDoc(from, context.pos))?.[0].length ?? 0;
        return {
          from: from + lead,
          options: cite
            ? cites.current.map((item) => ({
                label: item.key,
                detail: item.detail,
                type: "constant",
              }))
            : labels.current.map((label) => ({ label, type: "variable" })),
          validFor: /^[^,}\s]*$/,
        };
      }
      return commands(context) as CompletionResult | null;
    };
    return [
      latex({ enableAutocomplete: false, fileName: p.file }),
      live ? liveText(live.doc, p.file, live.original) : [],
      remoteMarks,
      citeMarks,
      errorMarks,
      p.file.endsWith(".tex") ? spellCheck(spellHandlers) : [],
      autocompletion({ override: [complete], activateOnTyping: true, icons: true }),
      keymap.of(completionKeymap),
      Prec.high(keymap.of([
          { key: "Mod-/", run: toggleComment },
          {
            key: "Mod-k",
            preventDefault: true,
            run: () => {
              setShortcut((n) => n + 1);
              return true;
            },
          },
        ])),
      EditorView.theme({
        "&": { backgroundColor: "var(--background)", height: "100%", fontSize: "13px" },
        ".cm-scroller": { fontFamily: "var(--font-code)", overflow: "auto" },
        ".cm-content": { padding: "22px 0" },
        ".cm-line": { padding: "0 18px 0 12px", lineHeight: "1.85" },
        ".cm-gutters": {
          backgroundColor: "var(--background)",
          border: "none",
          color: "var(--line-number)",
          paddingRight: "10px",
        },
        ".cm-activeLine, .cm-activeLineGutter": { backgroundColor: "var(--editor-line)" },
        "&.cm-focused": { outline: "none" },
        ".cm-selectionBackground": { backgroundColor: "var(--selection) !important" },
      }),
    ];
  }, [p.file, live, spellHandlers]);

  // Its own list, so that changing the language leaves the other extensions as they are.
  const allExtensions = useMemo(
    () => [extensions, language === "de" ? EditorState.phrases.of(EDITOR_PHRASES) : []],
    [extensions, language],
  );

  useEffect(() => {
    view.current?.dispatch({ effects: setRemoteMarks.of(p.marks) });
  }, [p.marks]);
  useEffect(() => {
    view.current?.dispatch({ effects: setErrorMarks.of(p.errors) });
  }, [p.errors]);

  // Only a new set of keys redraws the marks, not every change to the bibliography's text.
  const keyList = p.citeOptions.map((option) => option.key).join("\n");
  useEffect(() => {
    created?.dispatch({ effects: setKnownKeys.of(new Set(keyList.split("\n"))) });
  }, [created, keyList]);

  const run = (action: (view: View) => void) => () => {
    if (view.current) action(view.current);
  };
  const edit = (action: (view: View) => void) =>
    run((v) => {
      if (!v.state.readOnly) action(v);
    });
  const format: Array<{ label: string; icon: React.ReactNode; run: () => void; gap?: boolean }> = [
    { label: t("Fett"), icon: <Bold size={13} />, run: edit((v) => insert(v, "\\textbf{", "}", t("Text"))) },
    {
      label: t("Kursiv"),
      icon: <Italic size={13} />,
      run: edit((v) => insert(v, "\\textit{", "}", t("Text"))),
    },
    {
      label: t("Abschnitt"),
      icon: <Heading2 size={13} />,
      run: edit((v) => insert(v, "\\section{", "}", t("Überschrift"))),
      gap: true,
    },
    { label: t("Mathe"), icon: <Sigma size={13} />, run: edit((v) => insert(v, "$", "$", "x")) },
    {
      label: t("Gleichung"),
      icon: <SquareFunction size={13} />,
      run: edit((v) => insertBlock(v, "\\begin{equation}\n  a = b\n\\end{equation}", "a = b")),
    },
    {
      label: t("Aufzählung"),
      icon: <List size={13} />,
      run: edit((v) =>
        insertBlock(
          v,
          `\\begin{itemize}\n  \\item ${t("Punkt")}\n  \\item ${t("Punkt")}\n\\end{itemize}`,
          t("Punkt"),
        ),
      ),
      gap: true,
    },
    {
      label: t("Tabelle"),
      icon: <Table size={13} />,
      run: edit((v) => insertBlock(v, t(TABLE_SNIPPET), t("Beschreibung der Tabelle"))),
    },
    {
      label: t("Abbildung"),
      icon: <Image size={13} />,
      run: edit((v) => insertBlock(v, t(FIGURE_SNIPPET), t("dateiname"))),
    },
    {
      label: t("Bild in LaTeX umwandeln"),
      icon: <ScanLine size={13} />,
      run: () => p.onTool("sketch"),
    },
    {
      label: t("Zitat"),
      icon: <Quote size={13} />,
      run: edit((v) => insert(v, "\\cite{", "}", "")),
      gap: true,
    },
    {
      label: t("Kommentar umschalten"),
      icon: <Percent size={13} />,
      run: edit((v) => void toggleComment(v)),
    },
  ];

  return (
    <section className="editor-pane" aria-label={t("LaTeX-Editor")}>
      <div className="pane-toolbar">
        {p.sidebarHidden && (
          <button className="icon-button" aria-label={t("Seitenleiste öffnen")} onClick={p.onSidebar}>
            <LayoutPanelLeft size={15} />
          </button>
        )}
        <div className="file-tab">
          <FileCode2 size={13} />
          <span title={p.file}>
            {/* Two files of the same name can only be told apart by their folder. */}
            {Object.keys(p.files).some((name) => name !== p.file && name.split("/").pop() === p.file.split("/").pop())
              ? p.file
              : p.file.split("/").pop()}
          </span>
          {p.dirty ? (
            <span className="unsaved-dot" title={t("Noch nicht kompiliert")} />
          ) : (
            <Check size={11} className="subtle" />
          )}
        </div>
        <div className="toolbar-right">
          {p.onComment && (
            <button
              className="selection-button"
              title={t("Markierte Stelle kommentieren")}
              onClick={run((v) => {
                const range = v.state.selection.main;
                const line = v.state.doc.lineAt(range.from);
                p.onComment?.(line.number, commentQuote(v.state.sliceDoc(range.from, range.to), line.text));
              })}
            >
              <MessageSquarePlus size={12} />{t("Kommentieren")}</button>
          )}
          {p.selected && (
            <button className="selection-button" onClick={p.onSendSelection}>
              <Sparkles size={12} />{t("Auswahl an KI")}</button>
          )}
          <button
            className="selection-button"
            title={t("KI-Aktionen am Text (⌘K · Strg+K)")}
            disabled={p.readOnly}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setShortcut((n) => n + 1)}
          >
            <Sparkles size={12} />{t("KI-Aktion")}</button>
          <button
            className="icon-button"
            aria-label={p.dock === "bottom" ? t("KI rechts andocken") : t("KI unten andocken")}
            title={t("KI-Dock wechseln")}
            onClick={p.onDock}
          >
            {p.dock === "bottom" ? <PanelRight size={15} /> : <PanelBottom size={15} />}
          </button>
          <button
            className="icon-button"
            aria-label={t("Editor und Vorschau tauschen")}
            onClick={p.onSwap}
          >
            <ArrowLeftRight size={14} />
          </button>
          <span className="toolbar-divider" />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="tools-button">{t("Werkzeuge")}{" "}<ChevronDown size={12} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuItem onSelect={() => p.onTool("import")}>
                <Upload />{t("Overleaf / Prism ZIP importieren")}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => p.onTool("sketch")}>
                <ScanLine />{t("Bild in LaTeX umwandeln")}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => p.onTool("firewall")}>
                <ShieldCheck />{t("Zitations-Firewall")}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => p.onTool("conference")}>
                <BookOpen />{t("Konferenz-Konverter")}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => p.onTool("templates")}>
                <GraduationCap />{t("Vorlagen für Hochschule und Verlag")}</DropdownMenuItem>
              {p.onComment && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => p.onTool("comments")}>
                    <MessageSquarePlus />{t("Kommentare")}</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => p.onTool("versions")}>
                    <History />{t("Versionsverlauf")}</DropdownMenuItem>
                </>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => p.onTool("git")}>
                <GitBranch />{t("Mit GitHub oder GitLab abgleichen")}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => p.onTool("export")}>
                <Download />{t("Exportieren: Abgabe, arXiv, Word")}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <div className="format-toolbar" role="toolbar" aria-label={t("Formatierung")}>
        {format.map((item) => (
          <span key={item.label} className={item.gap ? "format-item gap" : "format-item"}>
            <button
              className="icon-button"
              aria-label={item.label}
              title={item.label === t("Kommentar umschalten") ? t("Kommentar umschalten (⌘/ · Strg+/)") : item.label}
              disabled={p.readOnly}
              onMouseDown={(e) => e.preventDefault()}
              onClick={item.run}
            >
              {item.icon}
            </button>
          </span>
        ))}
        <span className="status-spacer" />
        {p.modeControl}
        <button
          className="sync-button"
          title={t("Cursor-Position in der Vorschau zeigen")}
          onMouseDown={(e) => e.preventDefault()}
          onClick={run((v) =>
            p.onShowInPreview(v.state.doc.lineAt(v.state.selection.main.head).number),
          )}
        >
          <LocateFixed size={12} />
          <span>{t("In Vorschau zeigen")}</span>
        </button>
      </div>
      <div className="editor-content">
        <CodeMirror
          value={initial ?? p.content}
          readOnly={p.readOnly}
          theme={theme === "light" ? vscodeLight : vscodeDark}
          extensions={allExtensions}
          height="100%"
          {...(live ? {} : { onChange: p.onChange })}
          onCreateEditor={(created) => {
            view.current = created;
            if (live) catchUp(created, live.doc, p.file);
            setCreated(created);
            created.dispatch({ effects: [setRemoteMarks.of(p.marks), setErrorMarks.of(p.errors)] });
            p.onView(created);
          }}
          onUpdate={(update) => {
            if (update.selectionSet) {
              const range = update.state.selection.main;
              p.onSelection(update.state.sliceDoc(range.from, range.to));
            }
            if (update.selectionSet || update.docChanged) {
              const range = update.state.selection.main;
              const from = update.state.doc.lineAt(range.anchor);
              const to = update.state.doc.lineAt(range.head);
              p.onCursor(
                {
                  line: from.number,
                  col: range.anchor - from.from,
                  toLine: to.number,
                  toCol: range.head - to.from,
                },
                range.anchor,
                range.head,
              );
            }
          }}
          basicSetup={live ? LIVE_SETUP : SETUP}
          aria-label={t("LaTeX-Quelltext")}
        />
        {p.file.endsWith(".tex") && !p.readOnly && (
          <InlineAssist
            view={created}
            selection={p.selected}
            shortcut={shortcut}
            files={p.files}
            ready={p.aiReady}
            onSettings={p.onAiSettings}
            onAsk={p.onAsk}
            onCite={p.onCite}
            onAccept={(range, latex) => {
              if (created) acceptLatex(created, p.file, p.files, range, latex, p.onPatch);
            }}
          />
        )}
      </div>
      <div className="editor-status">
        <span>LaTeX</span>
        <span>UTF-8</span>
        <span className="status-spacer" />
        {spell.active && <SpellMenu spell={spell} view={created} />}
        <span>{t("{0} Zeilen", p.content.split("\n").length)}</span>
        <span>{t("{0} Wörter", p.content.trim().split(/\s+/).length)}</span>
      </div>
    </section>
  );
}
