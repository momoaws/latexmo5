import { useCallback, useEffect, useRef, useState } from "react";
import { Code2, Trash2, X } from "lucide-react";
import type { MathfieldElement } from "mathlive";
import { language, t } from "@/lib/i18n";
import {
  balanced,
  difference,
  drawable,
  fieldMacros,
  fromField,
  kindsFor,
  sameFormula,
  splitFormula,
  toField,
  withKind,
  type FormulaKind,
} from "@/services/latex-formula";
import { readMacros } from "@/services/macros";

/** Words that become a sign while typing. The rest of the field's own list gets in the way of names. */
const SHORTCUTS =
  /^(alpha|beta|gamma|Gamma|delta|Delta|epsilon|varepsilon|zeta|eta|theta|Theta|iota|kappa|lambda|Lambda|mu|nu|xi|Xi|pi|Pi|rho|sigma|Sigma|tau|upsilon|phi|Phi|varphi|chi|psi|Psi|omega|Omega|sin|cos|tan|cot|arcsin|arccos|arctan|sinh|cosh|tanh|log|ln|exp|lim|liminf|limsup|min|max|det|sum|int|prod|sqrt|infty|forall|exists|nabla|NN|ZZ|QQ|RR|CC|\+-|!=|<=|>=|~~|->|-->|=>|==>|<=>|\*|\.\.\.|∞|∑|≠|≥|≤|≈|∂|µ)$/;

let loading: Promise<typeof MathfieldElement> | null = null;
/** The drawn field is large, so it is fetched when somebody first opens a formula. */
function loadField(): Promise<typeof MathfieldElement> {
  loading ??= import("mathlive")
    .then(({ MathfieldElement: Field }) => {
      // Its letters are KaTeX's, which the page has loaded already; nothing comes from elsewhere.
      Field.fontsDirectory = null;
      Field.soundsDirectory = null;
      return Field;
    })
    .catch((error: unknown) => {
      loading = null;
      throw error;
    });
  return loading;
}

let open: ((command: string) => void) | null = null;
/** Puts a symbol into the formula that is open; false when none is. */
export function insertIntoFormula(command: string): boolean {
  open?.(command);
  return open !== null;
}

const KINDS: Record<FormulaKind, string> = {
  inline: "Im Text",
  display: "Eigene Zeile",
  numbered: "Eigene Zeile, nummeriert",
  lines: "Mehrere Zeilen",
  "numbered-lines": "Mehrere Zeilen, nummeriert",
};
/** What the field puts in: #@ is what was marked, #? a place to fill in. The code for typing after it. */
const PIECES: Array<{ sign: string; label: string; field: string; code: string }> = [
  { sign: "x²", label: "Hochstellen", field: "#@^{#?}", code: "^{}" },
  { sign: "x₂", label: "Tiefstellen", field: "#@_{#?}", code: "_{}" },
  { sign: "a⁄b", label: "Bruch", field: "\\frac{#@}{#?}", code: "\\frac{}{}" },
  { sign: "√", label: "Wurzel", field: "\\sqrt{#@}", code: "\\sqrt{}" },
  { sign: "∑", label: "Summe", field: "\\sum_{#?}^{#?}", code: "\\sum_{}^{}" },
  { sign: "∫", label: "Integral", field: "\\int_{#?}^{#?}", code: "\\int_{}^{}" },
  { sign: "( )", label: "Klammern, die mitwachsen", field: "\\left(#@\\right)", code: "\\left( \\right)" },
  {
    sign: "[⋮⋮]",
    label: "Matrix",
    field: "\\begin{pmatrix}#? & #?\\\\ #? & #?\\end{pmatrix}",
    code: "\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}",
  },
  {
    sign: "{ ⋮",
    label: "Fallunterscheidung",
    field: "\\begin{cases}#? & #?\\\\ #? & #?\\end{cases}",
    code: "\\begin{cases} a & x > 0 \\\\ b & \\text{sonst} \\end{cases}",
  },
];

type Props = {
  /** The formula as it stands in the document now. */
  source: string;
  preamble: string;
  indent: string;
  /** Text beside it in the same line, which decides how it can become a formula of its own line. */
  beside: { before: boolean; after: boolean };
  /** A new formula: what is in it is marked, to be typed over. */
  fresh: boolean;
  onChange: (change: { from: number; to: number; insert: string }) => void;
  onSource: () => void;
  onDelete: () => void;
  onClose: () => void;
};

export function FormulaPanel(p: Props) {
  const formula = splitFormula(p.source);
  const [visual, setVisual] = useState(() => formula !== null && drawable(formula));
  const [ready, setReady] = useState(false);
  /** Why the formula is shown as code although drawing was asked for. */
  const [note, setNote] = useState("");
  const [code, setCode] = useState(formula?.body ?? "");
  const holder = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const field = useRef<MathfieldElement | null>(null);
  const timer = useRef(0);
  const latest = useRef({ ...p, formula });
  latest.current = { ...p, formula };
  /** The body this panel read or wrote last; another one in the document came from someone else. */
  const known = useRef(formula?.body ?? "");
  /** What the field held when it was last read. */
  const seen = useRef("");
  /** What was typed and is not in the document yet. */
  const pending = useRef<string | null>(null);

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    const body = pending.current;
    const { formula: now, onChange } = latest.current;
    // Half a formula waits here for its other half and is never written.
    if (body === null || !now || !body.trim() || !balanced(body)) return;
    pending.current = null;
    const change = difference(now.body, body);
    known.current = body;
    if (!change) return;
    onChange({ from: now.open.length + change.from, to: now.open.length + change.to, insert: change.insert });
  }, []);
  const type = useCallback(
    (body: string) => {
      pending.current = body;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, 350);
    },
    [flush],
  );
  // What was typed last is kept when the panel closes; an emptied formula disappears.
  useEffect(
    () => () => {
      const emptied = pending.current !== null && !pending.current.trim();
      if (emptied) {
        window.clearTimeout(timer.current);
        latest.current.onDelete();
      } else flush();
    },
    [flush],
  );

  useEffect(() => {
    if (!visual) return;
    let gone = false;
    loadField()
      .then((Field) => {
        const { formula: now, preamble, fresh, onClose } = latest.current;
        if (gone || !now || !holder.current) return;
        const element = new Field();
        element.className = "formula-field";
        element.setAttribute("aria-label", t("Formel"));
        holder.current.replaceChildren(element);
        Field.locale = language();
        element.smartFence = false;
        element.menuItems = [];
        element.macros = { ...element.macros, ...fieldMacros(readMacros(preamble)) };
        element.inlineShortcuts = Object.fromEntries(
          Object.entries(element.inlineShortcuts).filter(([word]) => SHORTCUTS.test(word)),
        );
        /** In front of and behind the lines nothing can be written; the cursor goes into them. */
        const stayInside = (at: MathfieldElement) => {
          if (!latest.current.formula?.inner || !at.selectionIsCollapsed) return;
          if (at.position === at.lastOffset) at.position = at.lastOffset - 1;
          else if (at.position === 0) at.position = 1;
        };
        const load = (value: string) => element.setValue(value, { silenceNotifications: true });
        const wanted = toField(now);
        // One keystroke makes the field write the formula anew. If that changes what it says, the
        // field does not know something in it, and only its code can be edited without harm.
        load(wanted);
        element.position = now.inner ? 1 : 0;
        element.executeCommand(["insert", "q"]);
        element.executeCommand("deleteBackward");
        if (!sameFormula(element.getValue("latex"), wanted)) {
          setNote(t("Diese Formel enthält Befehle, die sich nur als Code ändern lassen."));
          setVisual(false);
          return;
        }
        load(wanted);
        element.resetUndo();
        seen.current = element.getValue("latex");
        const read = () => {
          const { formula: current, indent } = latest.current;
          // A command that is still being typed after a backslash is no formula yet.
          const value = element.getValue("latex");
          if (!current || element.mode === "latex" || value === seen.current || value.includes("\\displaylines")) return;
          seen.current = value;
          type(fromField(value, current.inner, `${indent}  `));
        };
        element.addEventListener("input", read);
        /** The field reports what was typed a moment later, when the panel is gone already. */
        const leave = () => {
          read();
          onClose();
        };
        element.addEventListener(
          "keydown",
          (event) => {
            if (element.mode === "latex") return;
            stayInside(element);
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              event.stopImmediatePropagation();
              if (latest.current.formula?.inner) element.executeCommand("addRowAfter");
              else leave();
            } else if (event.key === "Escape") {
              event.preventDefault();
              event.stopImmediatePropagation();
              leave();
            }
          },
          { capture: true },
        );
        field.current = element;
        setReady(true);
        element.focus();
        if (fresh) element.select();
        else {
          element.executeCommand("moveToMathfieldEnd");
          stayInside(element);
        }
      })
      .catch(() => {
        if (gone) return;
        setNote(t("Das Formelfeld konnte nicht geladen werden. Der Code lässt sich trotzdem ändern."));
        setVisual(false);
      });
    return () => {
      gone = true;
      field.current = null;
      setReady(false);
    };
  }, [visual, type]);
  useEffect(() => {
    if (!visual) area.current?.focus();
  }, [visual]);

  // Someone else, or undo, has changed the formula: the document is right.
  const body = formula?.body ?? "";
  const inner = formula?.inner ?? null;
  const shape = useRef(inner);
  useEffect(() => {
    if (body === known.current && inner === shape.current) return;
    known.current = body;
    shape.current = inner;
    pending.current = null;
    window.clearTimeout(timer.current);
    setCode(body);
    const { formula: now } = latest.current;
    if (!now || !field.current) return;
    field.current.setValue(toField(now), { silenceNotifications: true });
    seen.current = field.current.getValue("latex");
  }, [body, inner]);

  useEffect(() => {
    const insert = (command: string) => {
      const element = field.current;
      if (element) {
        element.insert(command, { focus: true });
        element.dispatchEvent(new Event("input"));
        return;
      }
      const input = area.current;
      if (!input) return;
      input.focus();
      const next = input.value.slice(0, input.selectionStart) + command + input.value.slice(input.selectionEnd);
      const at = input.selectionStart + command.length;
      setCode(next);
      type(next);
      window.requestAnimationFrame(() => input.setSelectionRange(at, at));
    };
    open = insert;
    return () => {
      if (open === insert) open = null;
    };
  }, [type]);

  if (!formula) return null;
  const change = (kind: FormulaKind) => {
    // The last keystrokes may not be in the document yet, so they are taken along.
    const typed = pending.current;
    pending.current = null;
    window.clearTimeout(timer.current);
    const now = typed?.trim() && balanced(typed) ? typed : formula.body;
    const insert = withKind({ ...formula, body: now }, kind, p.indent, p.beside.before, p.beside.after);
    p.onChange({ from: 0, to: p.source.length, insert });
  };
  const button = (label: string, content: React.ReactNode, run: () => void) => (
    <button
      key={label}
      type="button"
      aria-label={label}
      title={label}
      onMouseDown={(event) => event.preventDefault()}
      onClick={run}
    >
      {content}
    </button>
  );
  const valid = balanced(code) && code.trim() !== "";
  const kinds = kindsFor(formula);
  return (
    <div role="dialog" aria-label={t("Formel bearbeiten")} className="formula-panel">
      {visual ? (
        <div className="field" ref={holder} aria-busy={!ready}>
          <span>{t("Formelfeld wird geladen …")}</span>
        </div>
      ) : (
        <textarea
          ref={area}
          className="code"
          rows={Math.min(8, Math.max(2, code.split("\n").length))}
          spellCheck={false}
          value={code}
          aria-label={t("LaTeX-Code der Formel")}
          aria-invalid={!valid}
          onChange={(event) => {
            setCode(event.target.value);
            type(event.target.value);
          }}
        />
      )}
      {!visual && note && <p>{note}</p>}
      {!visual && !valid && <p>{t("Noch nicht vollständig: Es fehlt eine Klammer oder der Inhalt.")}</p>}
      <div className="row">
        {PIECES.map((piece) =>
          button(t(piece.label), piece.sign, () => {
            const element = field.current;
            if (visual && element) {
              element.insert(piece.field, { focus: true, selectionMode: "placeholder" });
              element.dispatchEvent(new Event("input"));
            } else insertIntoFormula(piece.code);
          }),
        )}
      </div>
      <div className="row">
        {kinds.length > 0 && formula.kind && (
          <select
            aria-label={t("Art der Formel")}
            value={formula.kind}
            onChange={(event) => change(event.target.value as FormulaKind)}
          >
            {kinds.concat(kinds.includes(formula.kind) ? [] : [formula.kind]).map((kind) => (
              <option key={kind} value={kind}>
                {t(KINDS[kind])}
              </option>
            ))}
          </select>
        )}
        <div className="segmented" role="group" aria-label={t("Formel bearbeiten als")}>
          <button
            type="button"
            aria-pressed={visual}
            disabled={!drawable(formula)}
            onClick={() => {
              flush();
              setNote("");
              setVisual(true);
            }}
          >
            {t("Visuell")}
          </button>
          <button
            type="button"
            aria-pressed={!visual}
            onClick={() => {
              flush();
              setCode(known.current);
              setNote("");
              setVisual(false);
            }}
          >
            {t("Code")}
          </button>
        </div>
        <span className="space" />
        {button(t("Formel löschen"), <Trash2 size={14} />, () => {
          pending.current = null;
          p.onDelete();
        })}
        {button(t("Im Quelltext zeigen"), <Code2 size={14} />, p.onSource)}
        {button(t("Schließen"), <X size={14} />, p.onClose)}
      </div>
    </div>
  );
}
