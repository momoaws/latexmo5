import { useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { t } from "@/lib/i18n";
import {
  nameProblem,
  projectSymbols,
  symbolPlaces,
  type SymbolKind,
  type SymbolName,
} from "@/services/rename-symbol";

type Props = {
  files: Record<string, string>;
  /** What stands at the cursor; null when it is neither a label nor a source. */
  start: SymbolName | null;
  onRename: (symbol: SymbolName, to: string) => void;
};

/** Gives a \label or the key of a source another name in the whole project. */
export function RenameDialog(p: Props & { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={p.open} onOpenChange={(open) => !open && p.onClose()}>
      <DialogContent className="studio-dialog">
        <DialogHeader>
          <DialogTitle>{t("Label oder Quelle umbenennen")}</DialogTitle>
          <DialogDescription>
            {t("Alle Verweise und Zitate im Projekt bekommen den neuen Namen mit.")}
          </DialogDescription>
        </DialogHeader>
        {p.open && <RenameForm {...p} />}
      </DialogContent>
    </Dialog>
  );
}

function RenameForm(p: Props) {
  const symbols = useMemo(() => projectSymbols(p.files), [p.files]);
  const of = (kind: SymbolKind) => symbols.filter((item) => item.kind === kind);
  const [symbol, setSymbol] = useState<SymbolName | null>(p.start ?? symbols[0] ?? null);
  const [typed, setTyped] = useState(symbol?.name ?? "");
  const places = useMemo(() => (symbol ? symbolPlaces(p.files, symbol) : []), [p.files, symbol]);
  if (!symbol)
    return (
      <p className="field-hint">{t("Das Projekt hat noch keine Labels und keine Quellen.")}</p>
    );
  const problem = nameProblem(p.files, symbol, typed);
  const next = typed.trim();
  const ready = next !== "" && next !== symbol.name && !problem;
  const choose = (item: SymbolName) => {
    setSymbol(item);
    setTyped(item.name);
  };
  const known = symbols.some((item) => item.kind === symbol.kind && item.name === symbol.name);
  return (
    <form
      className="rename-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) p.onRename(symbol, next);
      }}
    >
      <label>
        {t("Bisheriger Name")}
        <select
          className="field"
          value={`${symbol.kind} ${symbol.name}`}
          onChange={(event) => {
            const [kind = "", ...name] = event.target.value.split(" ");
            choose({ kind: kind as SymbolKind, name: name.join(" ") });
          }}
        >
          {!known && <option value={`${symbol.kind} ${symbol.name}`}>{symbol.name}</option>}
          {(
            [
              ["label", t("Labels")],
              ["cite", t("Quellen")],
            ] as const
          ).map(
            ([kind, title]) =>
              of(kind).length > 0 && (
                <optgroup key={kind} label={title}>
                  {of(kind).map(({ name }) => (
                    <option key={name} value={`${kind} ${name}`}>
                      {name}
                    </option>
                  ))}
                </optgroup>
              ),
          )}
        </select>
      </label>
      <label>
        {t("Neuer Name")}
        <input
          className="field"
          autoFocus
          spellCheck={false}
          autoCapitalize="off"
          maxLength={200}
          value={typed}
          aria-invalid={problem !== ""}
          onFocus={(event) => event.target.select()}
          onChange={(event) => setTyped(event.target.value)}
        />
      </label>
      {problem && (
        <p className="inline-warning" role="alert">
          {problem}
        </p>
      )}
      <ul className="rename-places" aria-label={t("Betroffene Stellen")}>
        {places.map((place, index) => (
          <li key={index}>
            <span>{t("{0}, Zeile {1}", place.file, place.line)}</span>
            <code>{place.text}</code>
          </li>
        ))}
      </ul>
      <button className="primary-button full-width" disabled={!ready}>
        {places.length === 1
          ? t("An einer Stelle umbenennen")
          : t("An {0} Stellen umbenennen", places.length)}
      </button>
    </form>
  );
}
