import { useState } from "react";
import { Search, X } from "lucide-react";
import { t } from "@/lib/i18n";
import { SYMBOL_GROUPS, findSymbols } from "@/services/latex-symbols";

/** Mathematical symbols below the editor, to browse or to find by name, meaning or sign. */
export function SymbolPalette(p: {
  disabled: boolean;
  onSymbol: (command: string, pack?: string) => void;
  onClose: () => void;
}) {
  const [group, setGroup] = useState(0);
  const [query, setQuery] = useState("");
  const symbols = query.trim() ? findSymbols(query) : (SYMBOL_GROUPS[group]?.symbols ?? []);
  return (
    <section className="symbol-palette" aria-label={t("Symbole")}>
      <header>
        {SYMBOL_GROUPS.map((item, index) => (
          <button
            key={item.label}
            type="button"
            aria-pressed={!query.trim() && group === index}
            onClick={() => {
              setQuery("");
              setGroup(index);
            }}
          >
            {t(item.label)}
          </button>
        ))}
        <label>
          <Search size={11} />
          <input
            type="search"
            aria-label={t("Symbol suchen")}
            placeholder={t("Symbol suchen")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <button
          type="button"
          className="icon-button"
          aria-label={t("Symbole schließen")}
          onClick={p.onClose}
        >
          <X size={13} />
        </button>
      </header>
      <div className="symbol-grid">
        {symbols.map((symbol) => (
          <button
            key={symbol.command}
            type="button"
            disabled={p.disabled}
            title={symbol.pack ? t("{0} (Paket {1})", symbol.command, symbol.pack) : symbol.command}
            aria-label={symbol.command}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => p.onSymbol(symbol.command, symbol.pack)}
          >
            {symbol.glyph}
          </button>
        ))}
        {!symbols.length && <p>{t("Kein Symbol gefunden.")}</p>}
      </div>
    </section>
  );
}
