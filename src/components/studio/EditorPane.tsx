import { t, useLanguage } from "@/lib/i18n";
import "./editor.css";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { latex } from "codemirror-lang-latex";
import { useTheme } from "@/lib/theme";
import { useSettled } from "@/hooks/use-settled";
import { autocompletion, completionKeymap, startCompletion } from "@codemirror/autocomplete";
import { deleteLine } from "@codemirror/commands";
import { indentUnit } from "@codemirror/language";
import { gotoLine, openSearchPanel } from "@codemirror/search";
import { EditorState, Prec, type Extension } from "@codemirror/state";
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
  Omega,
  Redo2,
  Undo2,
  Search,
  Link,
  ListOrdered,
  Tag,
  Sigma,
  SquareFunction,
  List,
  Quote,
  Percent,
  Radical,
  LocateFixed,
  Maximize2,
  Minimize2,
  Columns2,
  X,
  FileSearch,
  ListChecks,
  GitBranch,
  GitCompare,
  GraduationCap,
  History,
  MessageSquarePlus,
  ScanLine,
  ScanSearch,
  TextCursorInput,
  SlidersHorizontal,
  TriangleAlert,
} from "lucide-react";
import { toast } from "sonner";
import { catchUp, liveText, remoteMarks, setRemoteMarks, type RemoteMarks } from "./collab-editor";
import type { LiveDoc } from "@/services/live-doc";
import { listTyping } from "./list-typing";
import { environmentTyping, jumpToOtherEnd } from "./environment-typing";
import { definitionLinks, goToDefinition, type Goto } from "./go-to-definition";
import { hardWrap } from "./line-width";
import { environmentTemplate } from "@/services/snippets";
import { trackMarks, type TrackOptions } from "./track-marks";
import { citeMarks, setKnownKeys } from "./cite-marks";
import { InlineAssist, type Ask } from "./InlineAssist";
import { preparePreamble } from "@/services/inline-actions";
import type { LiteratureResult } from "@/services/citations";
import { checkAgain, countRemarks, lintGrammar, lintSource, toggleRemarks } from "./lint-source";
import { errorMarks, setErrorMarks, type ErrorMark } from "./error-marks";
import { spellCheck } from "./spell-marks";
import { SpellMenu, useSpellCheck } from "./SpellMenu";
import { ColorMenu } from "./ColorMenu";
import { TableMenu } from "./TableMenu";
import { SymbolPalette } from "./SymbolPalette";
import { EditorSettingsMenu } from "./EditorSettingsMenu";
import { DRAGGED_FILE, EDITOR_FONTS, LINE_HEIGHTS, changeSettings, useEditorSettings } from "./editor-settings";
import { STUDIO_THEME, loadFont, loadTheme } from "./editor-themes";
import { FigureMenu } from "./FigureMenu";
import { insertIntoFormula } from "./FormulaPanel";
import { openFormula } from "./visual-panel";
import { refreshVisual, startOfText, visualEditor } from "./visual-editor";
import { definitionsOf, parseVisual } from "@/services/visual-parse";
import { FIGURE_EXTENSIONS, TEX_EXTENSIONS, folderOf, graphicsFolders, resolveFile } from "@/services/tex-refs";
import { imageSignature, isImageFile } from "@/services/assets";
import { rulesOff, setRulesOff } from "@/services/check-rules";
import { documentFor, findMainFile } from "@/services/migrate";
import { mathPreview } from "./math-preview";
import { linkedLine } from "./linked-line";
import { formulaHelper, helperOpen, toggleHelper } from "./formula-helper";
import { colorSample, completionSource, type CiteOption } from "./latex-complete";
import {
  changeCase,
  headingAt,
  history,
  insertLink,
  insertList,
  insertSymbol,
  insertTemplate,
  put,
  toggleFormat,
  setHeading,
  tableTemplate,
  tabStops,
  wrap,
  type Place,
} from "./editor-actions";
import { countWords } from "@/services/word-count";
import { commentQuote } from "@/services/comments";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
} from "@/components/ui/dropdown-menu";

export type { CiteOption };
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
  /** Everything but the text away, and back; undefined where there is nothing to hide. */
  onFocusMode?: (() => void) | undefined;
  focusMode: boolean;
  /** Two files stand side by side. */
  split: boolean;
  /** A second file beside this one; undefined where there is no room for two. */
  onSplit?: (() => void) | undefined;
  /** Closes this half; the file stays open as a tab. */
  onCloseHalf: () => void;
  /** Names the file here; tabs above the editor do so otherwise. */
  titled: boolean;
  onTool: (tool: string) => void;
  onCompile: () => void;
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
  /** Names and decisions for the tracked changes shown in the text. */
  track?: Omit<TrackOptions, "live" | "file"> | undefined;
  /** The first and last line on the screen. */
  onLines: (top: number, bottom: number) => void;
  /** The person moves in the text themselves: a key, the wheel or the pointer. */
  onOwnMove: (input: "wheel" | "touchmove" | "pointerdown" | "keydown") => void;
  readOnly: boolean;
  /** Stands over the text. */
  above?: React.ReactNode;
  /** Stands under the text, without covering it. */
  below?: React.ReactNode;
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
  /** Changes the files of the project; false when that is not allowed. */
  onFiles: (change: (files: Record<string, string>) => Record<string, string>) => boolean;
  onFile: (name: string) => void;
  /** Opens what a reference, citation, file name or own command leads to. */
  onDefinition: Goto;
  /** Returns to the place the last jump started from. */
  onBack: () => void;
  /** Address of a picture of the project, for showing it in the visual editor. */
  imageUrl: (name: string) => string | undefined;
  /** Goes up when the picture of another PDF figure is ready. */
  figures: number;
  onInsertImage: (name: string) => void;
  /** Files from the computer that go into the project and, at the cursor, into the text. */
  onInsertFiles: (files: File[]) => void;
};

/** Replaces a range with generated LaTeX and loads what it needs in the preamble, as one undo step. */
export function acceptLatex(
  view: View,
  file: string,
  files: Record<string, string>,
  range: { from: number; to: number },
  latex: string,
  onPatch: (file: string, at: number, insert: string) => void,
  /** Line breaks around it, where the text beside it goes on in the same line. */
  around = { before: "", after: "" },
): void {
  if (view.state.readOnly) return;
  const pre = preparePreamble({ ...files, [file]: view.state.doc.toString() }, latex, [], file);
  const line = view.state.doc.lineAt(range.from);
  const block = /^\s*(\\begin\{|\\\[|%)/.test(pre.snippet);
  // A block that comes in at the cursor gets lines of its own; a replaced passage keeps its place.
  const empty = range.from === range.to;
  const from = empty && block ? (line.text.trim() ? line.to : line.from) : range.from;
  const to = empty && block ? line.to : range.to;
  const insert = empty && block && line.text.trim() ? `\n${pre.snippet}` : around.before + pre.snippet + around.after;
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

const HEADINGS = [
  ["", "Fließtext"],
  ["part", "Teil"],
  ["chapter", "Kapitel"],
  ["section", "Abschnitt"],
  ["subsection", "Unterabschnitt"],
  ["subsubsection", "Unterunterabschnitt"],
  ["paragraph", "Absatz mit Titel"],
] as const;

/** Loaded only for those who want it. */
async function loadKeys(keys: "vim" | "emacs", compile: () => void): Promise<Extension> {
  if (keys === "emacs") return (await import("@replit/codemirror-emacs")).emacs();
  const { Vim, vim } = await import("@replit/codemirror-vim");
  Vim.defineEx("write", "w", compile);
  return vim({ status: true });
}

export function EditorPane(p: EditorProps) {
  const view = useRef<View | null>(null);
  /** The latest props, for extensions that outlive a render. */
  const latest = useRef(p);
  latest.current = p;
  const settings = useEditorSettings();
  const [heading, setHeadingKind] = useState("");
  const [symbols, setSymbols] = useState(false);
  const [helping, setHelping] = useState(false);
  const theme = useTheme();
  const language = useLanguage();
  const [created, setCreated] = useState<View | null>(null);
  const [shortcut, setShortcut] = useState(0);
  /** How many remarks the check while typing has on this file. */
  const [remarks, setRemarks] = useState(0);

  const visual = settings.visual && /\.(tex|ltx)$/i.test(p.file);
  const dark = theme !== "light";
  // A written page keeps the colours of the app; themes are for source code.
  const themed = settings.theme !== "studio" && !visual;
  const [colors, setColors] = useState(STUDIO_THEME);
  useEffect(() => {
    let gone = false;
    loadTheme(settings.theme)
      .then((pair) => gone || setColors(pair))
      .catch(() => gone || toast.error(t("Das Design des Editors konnte nicht geladen werden.")));
    return () => {
      gone = true;
    };
  }, [settings.theme]);
  useEffect(() => {
    // Without the font the next one in the list is used.
    void loadFont(settings.font).catch(() => undefined);
  }, [settings.font]);

  const definitions = useMemo(() => definitionsOf(p.files), [p.files]);
  const definitionsRef = useRef(definitions);
  definitionsRef.current = definitions;

  const live = useRef(p.live).current;
  const spell = useSpellCheck(created, p.file, p.files, p.readOnly, p.onFiles);
  const { handlers: spellHandlers } = spell;
  // With a live document the editor and the document update each other directly.
  const [initial] = useState(() => live?.doc.text(p.file).toString());

  const extensions = useMemo(() => {
    const place = (): Place => {
      const { file, files, onPatch } = latest.current;
      return { file, files, onPatch };
    };
    const preamble = () =>
      Object.entries(latest.current.files)
        .filter(([name]) => /\.(tex|sty|cls)$/i.test(name))
        .map(([, text]) => text)
        .join("\n");
    const complete = completionSource(() => ({
      cites: latest.current.citeOptions,
      labels: latest.current.labels,
      place: place(),
    }));
    const isTex = /\.(tex|ltx)$/i.test(p.file);
    /** Switches a rule of the checks off for everybody in the project. */
    const switchOff = (rule: string) => {
      const done = latest.current.onFiles((files) => {
        const main = findMainFile(files);
        const source = files[main] ?? "";
        return { ...files, [main]: setRulesOff(source, [...rulesOff(source), rule]) };
      });
      if (done)
        toast.success(t("Diese Regel ist im Projekt jetzt aus"), {
          action: { label: t("Prüfregeln"), onClick: () => latest.current.onTool("rules") },
        });
    };
    const edit = (action: (view: View) => void) => (view: View) => {
      if (!view.state.readOnly) action(view);
      return true;
    };
    const tex = /\.(tex|ltx)$/i.test(p.file);
    return [
      latex({
        enableAutocomplete: false,
        // Our own knows the whole text and the chosen indentation (environment-typing.ts).
        autoCloseTags: false,
        // The studio's own check below knows the whole project and speaks the visitor's language.
        enableLinting: false,
        autoCloseBrackets: settings.brackets,
        fileName: p.file,
      }),
      settings.check && !visual && isTex ? lintSource(() => latest.current, switchOff) : [],
      settings.grammar && isTex ? lintGrammar(() => latest.current, switchOff) : [],
      countRemarks(setRemarks),
      settings.wrap || visual ? EditorView.lineWrapping : [],
      EditorState.tabSize.of(settings.tabSize),
      indentUnit.of(settings.tabs ? "\t" : " ".repeat(settings.tabSize)),
      tabStops,
      tex ? environmentTyping : [],
      tex && !visual && settings.hardWrap && settings.lineWidth ? hardWrap(settings.lineWidth) : [],
      definitionLinks(
        () => latest.current,
        (link, target) => latest.current.onDefinition(link, target),
      ),
      EditorView.domEventHandlers({
        paste(event, view) {
          const data = event.clipboardData;
          const pictures = [...(data?.files ?? [])].filter((file) => file.type.startsWith("image/"));
          // Word and Excel add a picture of the text to the text itself.
          if (view.state.readOnly || !pictures.length || data?.getData("text/plain")) return false;
          event.preventDefault();
          latest.current.onInsertFiles(pictures);
          return true;
        },
        dragover(event) {
          if (event.dataTransfer?.types.some((type) => type === DRAGGED_FILE || type === "Files"))
            event.preventDefault();
        },
        drop(event, view) {
          const data = event.dataTransfer;
          const own = data?.getData(DRAGGED_FILE);
          const list = [...(data?.files ?? [])];
          if (!own && !list.length) return false;
          event.preventDefault();
          event.stopPropagation();
          if (view.state.readOnly) return true;
          const at = view.posAtCoords({ x: event.clientX, y: event.clientY });
          if (at !== null) view.dispatch({ selection: { anchor: at } });
          if (list.length) latest.current.onInsertFiles(list);
          else if (own && isImageFile(own)) latest.current.onInsertImage(own);
          else if (own && /\.tex$/i.test(own) && own !== latest.current.file)
            {
            const { head: from } = view.state.selection.main;
            const insert = `\\input{${own.replace(/\.tex$/i, "")}}`;
            const end = insert.length;
            put(view, place(), { from, to: from, insert }, { from: end, to: end });
          }
          return true;
        },
      }),
      visual
        ? visualEditor({
            preamble: () => definitionsRef.current,
            main: () => {
              const { file, files } = latest.current;
              return files[documentFor(files, file)] ?? "";
            },
            image: (path) => {
              const { files, file, imageUrl } = latest.current;
              const folders = graphicsFolders(definitionsRef.current);
              const name = resolveFile(files, path, FIGURE_EXTENSIONS, ["", ...folders, folderOf(file)]);
              return name ? imageUrl(name) : undefined;
            },
            pictures: () => Object.keys(latest.current.files).filter(isImageFile),
            cite: (key) =>
              latest.current.citeOptions.find((option) => option.key === key)?.detail ?? "",
            onOpenFile: (path) => {
              const { files, file, onFile } = latest.current;
              const name = resolveFile(files, path, TEX_EXTENSIONS, ["", folderOf(file)]);
              if (name) onFile(name);
              else toast.error(t("Datei fehlt: {0}", path));
            },
            packages: (view, latex) => {
              const { file, files, onPatch } = latest.current;
              const pre = preparePreamble({ ...files, [file]: view.state.doc.toString() }, latex, [], file);
              if (!pre.insert) return null;
              if (pre.file === file) return { from: pre.at, insert: pre.insert };
              onPatch(pre.file, pre.at, pre.insert);
              return null;
            },
            onPaste: (view, latex) => {
              const { from, to } = view.state.selection.main;
              const { file, files, onPatch } = latest.current;
              const { doc } = view.state;
              // Headings, lists and paragraphs need lines of their own.
              const blocks = /\n\n|^\\(?:begin\{|(?:sub)*section|chapter)/.test(latex);
              const before = doc.sliceString(doc.lineAt(from).from, from).trim() ? "\n\n" : "";
              const after = doc.sliceString(to, doc.lineAt(to).to).trim() ? "\n\n" : "";
              acceptLatex(view, file, files, { from, to }, latex, onPatch, blocks ? { before, after } : undefined);
            },
          })
        : [],
      settings.mathPreview ? mathPreview(preamble, helperOpen) : [],
      isTex && !visual && settings.formulaHelp !== "off"
        ? formulaHelper({
            auto: settings.formulaHelp === "auto",
            preamble,
            sources: () =>
              Object.entries(latest.current.files)
                .filter(([name]) => /\.(tex|ltx)$/i.test(name) && name !== latest.current.file)
                .map(([, text]) => text),
            place,
          })
        : [],
      live ? liveText(live.doc, p.file, live.original) : [],
      live
        ? trackMarks({
            live: live.doc,
            file: p.file,
            name: (id) => latest.current.track?.name(id) ?? "",
            decide: () => latest.current.track?.decide() ?? null,
          })
        : [],
      remoteMarks,
      citeMarks,
      errorMarks,
      linkedLine,
      p.file.endsWith(".tex") ? spellCheck(spellHandlers) : [],
      autocompletion({
        override: [complete],
        activateOnTyping: settings.complete,
        icons: true,
        addToOptions: [colorSample],
      }),
      keymap.of(completionKeymap),
      // The visual editor has its own Enter; completionKeymap stands first, Enter takes a suggestion.
      /\.(tex|ltx)$/i.test(p.file) && !visual ? listTyping : [],
      Prec.high(
        keymap.of([
          { key: "Mod-/", run: toggleComment },
          {
            key: "F2",
            preventDefault: true,
            run: () => {
              latest.current.onTool("rename");
              return true;
            },
          },
          {
            key: "F12",
            preventDefault: true,
            run: (view: View) => {
              const { onDefinition } = latest.current;
              if (!goToDefinition(view, () => latest.current, onDefinition))
                toast.info(t("Hier steht nichts, wohin man springen könnte: Setz den Cursor in einen Verweis, ein Zitat oder einen Dateinamen."));
              return true;
            },
            shift: () => {
              latest.current.onBack();
              return true;
            },
          },
          {
            key: "Mod-Enter",
            preventDefault: true,
            run: () => {
              latest.current.onCompile();
              return true;
            },
          },
          // Vim and Emacs use these keys themselves.
          ...(settings.keys === "default"
            ? [
                {
                  key: "Mod-k",
                  preventDefault: true,
                  run: () => {
                    setShortcut((n) => n + 1);
                    return true;
                  },
                },
                {
                  key: "Mod-b",
                  preventDefault: true,
                  run: edit((view) => toggleFormat(view, place(), "textbf", t("Text"))),
                },
                {
                  key: "Mod-i",
                  preventDefault: true,
                  run: edit((view) => toggleFormat(view, place(), "textit", t("Text"))),
                },
                { key: "Mod-d", preventDefault: true, run: deleteLine },
                { key: "Mod-Shift-e", preventDefault: true, run: jumpToOtherEnd },
                { key: "Mod-Shift-l", preventDefault: true, run: gotoLine },
                { key: "Mod-u", preventDefault: true, run: (view: View) => changeCase(view, true) },
                {
                  key: "Mod-Shift-u",
                  preventDefault: true,
                  run: (view: View) => changeCase(view, false),
                },
              ]
            : []),
        ]),
      ),
      EditorView.theme({
        "&": {
          height: "100%",
          fontSize: `${settings.fontSize}px`,
          ...(themed ? {} : { backgroundColor: "var(--background)" }),
        },
        ".cm-scroller": { fontFamily: EDITOR_FONTS[settings.font].family, overflow: "auto" },
        ".cm-content": {
          padding: "22px 0",
          // 30px is the padding of a line.
          ...(settings.lineWidth && !visual ? { maxWidth: `calc(${settings.lineWidth}ch + 30px)` } : {}),
        },
        ".cm-line": { padding: "0 18px 0 12px", lineHeight: String(LINE_HEIGHTS[settings.lineHeight]) },
        "&.cm-focused": { outline: "none" },
        ...(themed
          ? { ".cm-gutters": { border: "none", paddingRight: "10px" } }
          : {
              ".cm-gutters": {
                backgroundColor: "var(--background)",
                border: "none",
                color: "var(--line-number)",
                paddingRight: "10px",
              },
              ".cm-activeLine, .cm-activeLineGutter": { backgroundColor: "var(--editor-line)" },
              ".cm-selectionBackground": { backgroundColor: "var(--selection) !important" },
            }),
      }),
    ];
  }, [p.file, live, spellHandlers, settings, visual, themed]);

  const [keys, setKeys] = useState<Extension>([]);
  useEffect(() => {
    if (settings.keys === "default") return setKeys([]);
    let gone = false;
    loadKeys(settings.keys, () => latest.current.onCompile())
      .then((extension) => gone || setKeys(Prec.highest(extension)))
      .catch(() => gone || toast.error(t("Die Tastenbelegung konnte nicht geladen werden.")));
    return () => {
      gone = true;
    };
  }, [settings.keys]);

  const setup = useMemo(
    () => ({
      foldGutter: !visual,
      lineNumbers: !visual,
      highlightActiveLine: !visual,
      autocompletion: false,
      closeBrackets: settings.brackets,
      // The shared document brings its own undo, which leaves other people's changes alone.
      ...(live ? { history: false, historyKeymap: false } : {}),
    }),
    [live, settings.brackets, visual],
  );

  // Its own list, so that changing the language leaves the other extensions as they are.
  const allExtensions = useMemo(
    () => [keys, extensions, language === "de" ? EditorState.phrases.of(EDITOR_PHRASES) : []],
    [keys, extensions, language],
  );

  useEffect(() => {
    view.current?.dispatch({ effects: setRemoteMarks.of(p.marks) });
  }, [p.marks]);
  useEffect(() => {
    view.current?.dispatch({ effects: setErrorMarks.of(p.errors) });
  }, [p.errors]);

  useEffect(() => {
    if (!created) return;
    const box = created.scrollDOM;
    let frame = 0;
    const tell = () => {
      frame = 0;
      const { top, bottom } = box.getBoundingClientRect();
      // Hidden behind another view there are no lines on the screen.
      if (bottom <= top) return;
      const { doc } = created.state;
      const line = (y: number) =>
        doc.lineAt(created.lineBlockAtHeight(Math.max(0, y - created.documentTop)).from).number;
      latest.current.onLines(line(top + 4), line(bottom - 4));
    };
    const scrolled = () => {
      frame ||= requestAnimationFrame(tell);
    };
    const moved = (event: Event) =>
      latest.current.onOwnMove(event.type as Parameters<EditorProps["onOwnMove"]>[0]);
    const own = ["wheel", "touchmove", "pointerdown", "keydown"] as const;
    scrolled();
    box.addEventListener("scroll", scrolled, { passive: true });
    for (const name of own) created.dom.addEventListener(name, moved, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      box.removeEventListener("scroll", scrolled);
      for (const name of own) created.dom.removeEventListener(name, moved);
    };
  }, [created]);
  const quiet = [...rulesOff(p.files[findMainFile(p.files)] ?? "")].join();
  useEffect(() => {
    created?.dispatch({ effects: checkAgain.of(null) });
  }, [created, quiet]);

  // What the page shows of other files: commands, title, pictures and sources.
  const elsewhere = useDeferredValue(
    visual
      ? [
          definitions,
          imageSignature(p.files),
          p.figures,
          p.citeOptions.map((option) => `${option.key} ${option.detail}`).join("\n"),
        ].join("\n")
      : "",
  );
  useEffect(() => {
    if (!elsewhere) return;
    // The effect of a render in which the visual editor was just added comes before its field.
    const timer = window.setTimeout(() => created?.dispatch({ effects: refreshVisual.of(null) }), 50);
    return () => window.clearTimeout(timer);
  }, [created, elsewhere]);
  useEffect(() => {
    if (!visual || !created) return;
    const at = startOfText(created.state);
    if (at !== null) created.dispatch({ selection: { anchor: at } });
  }, [created, visual]);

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
  const place: Place = { file: p.file, files: p.files, onPatch: p.onPatch };
  /** Puts in a command and offers what belongs between its braces. */
  const ask = (command: string) =>
    edit((v) => {
      wrap(v, place, `\\${command}{`, "}");
      startCompletion(v);
    });
  /** On the written page a new formula is filled in drawn, not in its source. */
  const showFormula = (v: View) => {
    if (visual) openFormula(v, parseVisual(v.state.doc.toString()));
  };
  type Button = { label: string; hint?: string; icon: React.ReactNode; run: () => void; gap?: boolean };
  const button = (item: Button) => (
    <span key={item.label} className={item.gap ? "format-item gap" : "format-item"}>
      <button
        className="icon-button"
        aria-label={item.label}
        title={item.hint ? `${item.label} (${item.hint})` : item.label}
        disabled={p.readOnly}
        onMouseDown={(e) => e.preventDefault()}
        onClick={item.run}
      >
        {item.icon}
      </button>
    </span>
  );
  const helpable = /\.(tex|ltx)$/i.test(p.file) && !visual && !p.readOnly && settings.formulaHelp !== "off";
  const isBook = useMemo(
    () =>
      Object.entries(p.files).some(
        ([name, text]) =>
          name.endsWith(".tex") &&
          /\\documentclass\s*(?:\[[^\]]*\])?\s*\{[^}]*(?:report|book|reprt|thesis|memoir)[^}]*\}/i.test(text),
      ),
    [p.files],
  );
  // What a reader sees, not commands and formulas. Counting a long text takes longer than a key
  // may, so it waits for a pause.
  const settled = useSettled(p.content, 600, p.file);
  const words = useMemo(
    () => {
      if (!p.file.endsWith(".tex")) return null;
      const { text, headings, outside } = countWords(settled);
      return text + headings + outside;
    },
    [settled, p.file],
  );

  return (
    <section className="editor-pane" aria-label={t("LaTeX-Editor")}>
      <div className="pane-toolbar">
        {p.sidebarHidden && (
          <button className="icon-button" aria-label={t("Seitenleiste öffnen")} onClick={p.onSidebar}>
            <LayoutPanelLeft size={15} />
          </button>
        )}
        {p.titled && <div className="file-tab">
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
        </div>}
        {/\.(tex|ltx)$/i.test(p.file) && (
          <div className="mode-switch editor-mode" role="group" aria-label={t("Ansicht des Editors")}>
            <button
              aria-pressed={!visual}
              title={t("LaTeX-Quelltext bearbeiten")}
              onClick={() => changeSettings({ visual: false })}
            >
              {t("Code")}
            </button>
            <button
              aria-pressed={visual}
              title={t("Schreiben wie in Word, ohne LaTeX-Befehle zu sehen")}
              onClick={() => changeSettings({ visual: true })}
            >
              {t("Visuell")}
            </button>
          </div>
        )}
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
            className="selection-button roomy-only"
            title={t("KI-Aktionen am Text (⌘K · Strg+K)")}
            disabled={p.readOnly}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setShortcut((n) => n + 1)}
          >
            <Sparkles size={12} />{t("KI-Aktion")}</button>
          {!p.split && (
            <>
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
            </>
          )}
          {p.onSplit && (
            <button
              className="icon-button"
              aria-label={p.split ? t("Diese Hälfte schließen") : t("Zwei Dateien nebeneinander")}
              title={p.split ? t("Diese Hälfte schließen") : t("Zwei Dateien nebeneinander")}
              onClick={p.split ? p.onCloseHalf : p.onSplit}
            >
              {p.split ? <X size={14} /> : <Columns2 size={14} />}
            </button>
          )}
          {p.onFocusMode && (
            <button
              className="icon-button roomy-only"
              aria-pressed={p.focusMode}
              aria-label={p.focusMode ? t("Fokusmodus beenden") : t("Fokusmodus: nur der Text")}
              title={`${p.focusMode ? t("Fokusmodus beenden") : t("Fokusmodus: nur der Text")} (${t("Strg/⌘ + {0}", "⇧Enter")})`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={p.onFocusMode}
            >
              {p.focusMode ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            </button>
          )}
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
              <DropdownMenuItem onSelect={() => p.onTool("rename")}>
                <TextCursorInput />{t("Label oder Quelle umbenennen")}<DropdownMenuShortcut>F2</DropdownMenuShortcut></DropdownMenuItem>
              <DropdownMenuItem onSelect={() => p.onTool("firewall")}>
                <ShieldCheck />{t("Zitations-Firewall")}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => p.onTool("check")}>
                <FileSearch />{t("Dokument prüfen")}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => p.onTool("handin")}>
                <ListChecks />{t("Abgabe-Check")}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => p.onTool("rules")}>
                <SlidersHorizontal />{t("Prüfregeln")}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => p.onTool("claims")}>
                <ScanSearch />{t("Belege prüfen")}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => p.onTool("compare")}>
                <GitCompare />{t("Stände vergleichen")}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => p.onTool("conference")}>
                <BookOpen />{t("Konferenz-Konverter")}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => p.onTool("templates")}>
                <GraduationCap />{t("Neues Projekt aus Vorlage")}</DropdownMenuItem>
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
                <Download />{t("Exportieren: PDF, Abgabe, arXiv, Word")}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <div className="format-toolbar" role="toolbar" aria-label={t("Formatierung")}>
        {button({
          label: t("Rückgängig"),
          hint: t("Strg/⌘ + {0}", "Z"),
          icon: <Undo2 size={13} />,
          run: edit((v) => history(v, "undo", Boolean(live))),
        })}
        {button({
          label: t("Wiederholen"),
          hint: t("Strg/⌘ + {0}", "Y"),
          icon: <Redo2 size={13} />,
          run: edit((v) => history(v, "redo", Boolean(live))),
          gap: true,
        })}
        <select
          className="heading-select"
          aria-label={t("Art der Überschrift")}
          value={heading}
          disabled={p.readOnly}
          onChange={(event) => {
            const kind = event.target.value;
            edit((v) => setHeading(v, place, kind, t("Überschrift")))();
          }}
        >
          {HEADINGS.filter(
            ([kind]) => isBook || !/^(part|chapter)$/.test(kind) || kind === heading,
          ).map(([kind, label]) => (
            <option key={kind} value={kind}>
              {t(label)}
            </option>
          ))}
        </select>
        {button({
          label: t("Fett"),
          hint: t("Strg/⌘ + {0}", "B"),
          icon: <Bold size={13} />,
          run: edit((v) => toggleFormat(v, place, "textbf", t("Text"))),
        })}
        {button({
          label: t("Kursiv"),
          hint: t("Strg/⌘ + {0}", "I"),
          icon: <Italic size={13} />,
          run: edit((v) => toggleFormat(v, place, "textit", t("Text"))),
        })}
        <span className="format-item gap">
          <ColorMenu
            files={p.files}
            disabled={p.readOnly}
            onColor={(command, name, definition) =>
              edit((v) =>
                wrap(v, place, `\\${command}{${name}}{`, "}", t("Text"), definition ? [definition] : []),
              )()
            }
          />
        </span>
        {button({
          label: t("Mathe"),
          icon: <Sigma size={13} />,
          run: edit((v) => {
            wrap(v, place, "$", "$", "x");
            showFormula(v);
          }),
        })}
        {button({
          label: t("Gleichung"),
          icon: <SquareFunction size={13} />,
          run: edit((v) => {
            insertTemplate(v, place, "\\begin{equation}\n\t${1:a = b}\n\\end{equation}");
            showFormula(v);
          }),
        })}
        {button({
          label: t("Symbole"),
          icon: <Omega size={13} />,
          run: () => setSymbols(!symbols),
          gap: !helpable,
        })}
        {helpable && (
          <span className="format-item gap">
            <button
              className="icon-button"
              aria-label={t("Formelhilfe")}
              aria-pressed={helping}
              title={t("Formelhilfe")}
              onMouseDown={(e) => e.preventDefault()}
              onClick={run((v) => {
                if (!toggleHelper(v))
                  toast.info(t("Setz den Cursor in eine Formel, dann hilft dir die Formelhilfe beim Schreiben."));
              })}
            >
              <Radical size={13} />
            </button>
          </span>
        )}
        {button({
          label: t("Link"),
          icon: <Link size={13} />,
          run: edit((v) => insertLink(v, place, t("Text"))),
        })}
        {button({ label: t("Verweis"), icon: <Tag size={13} />, run: ask("ref") })}
        {button({ label: t("Zitat"), icon: <Quote size={13} />, run: ask("cite"), gap: true })}
        <span className="format-item">
          <FigureMenu
            files={p.files}
            disabled={p.readOnly}
            onImage={p.onInsertImage}
            onUpload={p.onInsertFiles}
            onFrame={edit((v) => {
              insertTemplate(v, place, environmentTemplate("figure"));
              if (Object.keys(p.files).some(isImageFile)) startCompletion(v);
            })}
          />
        </span>
        {button({
          label: t("Bild in LaTeX umwandeln"),
          icon: <ScanLine size={13} />,
          run: () => p.onTool("sketch"),
        })}
        <span className="format-item gap">
          <TableMenu
            disabled={p.readOnly}
            onTable={(rows, columns) =>
              edit((v) =>
                insertTemplate(
                  v,
                  place,
                  tableTemplate(rows, columns, t("Beschreibung der Tabelle"), t("Spalte")),
                ),
              )()
            }
          />
        </span>
        {button({
          label: t("Aufzählung"),
          icon: <List size={13} />,
          run: edit((v) => insertList(v, place, "itemize", t("Punkt"))),
        })}
        {button({
          label: t("Nummerierte Liste"),
          icon: <ListOrdered size={13} />,
          run: edit((v) => insertList(v, place, "enumerate", t("Punkt"))),
          gap: true,
        })}
        {button({
          label: t("Kommentar umschalten"),
          hint: t("Strg/⌘ + {0}", "/"),
          icon: <Percent size={13} />,
          run: edit((v) => void toggleComment(v)),
        })}
        <span className="format-item">
          <button
            className="icon-button"
            aria-label={t("Suchen und ersetzen")}
            title={`${t("Suchen und ersetzen")} (${t("Strg/⌘ + {0}", "F")})`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={run((v) => void openSearchPanel(v))}
          >
            <Search size={13} />
          </button>
        </span>
        <span className="format-item">
          <EditorSettingsMenu onRules={() => p.onTool("rules")} />
        </span>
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
      {p.above}
      <div className={themed ? "editor-content themed" : "editor-content"}>
        <CodeMirror
          value={initial ?? p.content}
          readOnly={p.readOnly}
          theme={(themed ? colors : STUDIO_THEME)[dark ? 1 : 0]}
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
            setHelping(helperOpen(update.state));
            if (update.selectionSet) {
              const range = update.state.selection.main;
              p.onSelection(update.state.sliceDoc(range.from, range.to));
            }
            if (update.selectionSet || update.docChanged) {
              setHeadingKind(headingAt(update.view));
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
          basicSetup={setup}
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
      {symbols && (
        <SymbolPalette
          disabled={p.readOnly}
          onSymbol={(command, pack) => edit((v) => {
              if (!insertIntoFormula(command)) insertSymbol(v, place, command, pack);
            })()}
          onClose={() => setSymbols(false)}
        />
      )}
      {p.below}
      <div className="editor-status">
        <span>LaTeX</span>
        <span>UTF-8</span>
        <span className="status-spacer" />
        {remarks > 0 && ((settings.check && !visual) || settings.grammar) && (
          <button
            className="spell-button"
            data-found
            title={t("Hinweise zu Text und LaTeX zeigen oder schließen")}
            onMouseDown={(e) => e.preventDefault()}
            onClick={run(toggleRemarks)}
          >
            <TriangleAlert size={11} />
            {remarks === 1 ? t("1 Hinweis") : t("{0} Hinweise", remarks)}
          </button>
        )}
        {spell.active && <SpellMenu spell={spell} view={created} />}
        <span>{t("{0} Zeilen", p.content.split("\n").length)}</span>
        {words !== null && (
          <button
            className="word-count"
            title={t("Wörter in dieser Datei. Klick zählt das ganze Dokument.")}
            onClick={() => p.onTool("words")}
          >
            {t("{0} Wörter", words)}
          </button>
        )}
      </div>
    </section>
  );
}
