import { useMemo, useState } from "react";
import { Palette as PaletteIcon } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { t } from "@/lib/i18n";
import { BASE_COLORS, readPalette } from "@/services/latex-colors";

type Kind = "text" | "back";

/** Text and background colour with xcolor: its own names, the document's and new ones. */
export function ColorMenu(p: {
  files: Record<string, string>;
  disabled: boolean;
  /** `definition` is the line a new colour needs in the preamble. */
  onColor: (command: "textcolor" | "colorbox", name: string, definition?: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind>("text");
  const [hex, setHex] = useState("#2563eb");
  const [name, setName] = useState("");
  const palette = useMemo(
    () =>
      open
        ? readPalette(
            Object.entries(p.files)
              .filter(([file]) => /\.(tex|sty|cls)$/i.test(file))
              .map(([, text]) => text)
              .join("\n"),
          )
        : null,
    [open, p.files],
  );
  const pick = (color: string, definition?: string) => {
    setOpen(false);
    p.onColor(kind === "text" ? "textcolor" : "colorbox", color, definition);
  };
  const wanted = name.trim();
  const valid = /^[A-Za-z][A-Za-z0-9-]*$/.test(wanted);
  const taken = palette?.names.has(wanted) ?? false;
  const swatches = (names: string[]) => (
    <div className="color-grid">
      {names.map((item) => (
        <button
          key={item}
          type="button"
          title={item}
          aria-label={item}
          style={{
            backgroundColor: `#${palette?.names.get(item) ?? BASE_COLORS[item] ?? "000000"}`,
          }}
          onClick={() => pick(item)}
        />
      ))}
    </div>
  );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          className="icon-button"
          aria-label={t("Farbe")}
          title={t("Schrift- und Hintergrundfarbe (xcolor)")}
          disabled={p.disabled}
        >
          <PaletteIcon size={13} />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="editor-popover w-64"
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <div className="segmented" role="group" aria-label={t("Wofür die Farbe gilt")}>
          <button type="button" aria-pressed={kind === "text"} onClick={() => setKind("text")}>
            {t("Schrift")}
          </button>
          <button type="button" aria-pressed={kind === "back"} onClick={() => setKind("back")}>
            {t("Hintergrund")}
          </button>
        </div>
        {swatches(Object.keys(BASE_COLORS))}
        {palette && palette.own.length > 0 && (
          <>
            <h4>{t("Farben dieses Dokuments")}</h4>
            {swatches(palette.own)}
          </>
        )}
        <h4>{t("Eigene Farbe")}</h4>
        <form
          className="color-new"
          onSubmit={(event) => {
            event.preventDefault();
            if (!valid || taken) return;
            pick(wanted, `\\definecolor{${wanted}}{HTML}{${hex.slice(1).toUpperCase()}}`);
            setName("");
          }}
        >
          <input
            type="color"
            aria-label={t("Farbton")}
            value={hex}
            onChange={(event) => setHex(event.target.value)}
          />
          <input
            type="text"
            aria-label={t("Name der Farbe")}
            placeholder={t("Name, z. B. akzent")}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <button type="submit" disabled={!valid || taken}>
            {t("Anlegen")}
          </button>
        </form>
        {wanted && (!valid || taken) && (
          <p role="alert">
            {taken
              ? t("Diesen Namen gibt es schon.")
              : t("Nur Buchstaben ohne Umlaute, Ziffern und Bindestrich, vorn ein Buchstabe.")}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}
