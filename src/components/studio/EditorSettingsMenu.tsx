import { Settings2 } from "lucide-react";
import { PopoverClose } from "@radix-ui/react-popover";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { t } from "@/lib/i18n";
import {
  EDITOR_FONTS,
  EDITOR_THEMES,
  FONT_SIZES,
  LINE_WIDTHS,
  TAB_SIZES,
  changeSettings,
  useEditorSettings,
  type EditorSettings,
} from "./editor-settings";

/** Font, keys and helpers of the editor; the choice stays in this browser. */
export function EditorSettingsMenu(p: { onRules: () => void }) {
  const settings = useEditorSettings();
  const toggle = (
    name: "wrap" | "complete" | "brackets" | "check" | "grammar" | "mathPreview" | "hardWrap",
    label: string,
    disabled = false,
  ) => (
    <label className="setting-check">
      <input
        type="checkbox"
        checked={settings[name] && !disabled}
        disabled={disabled}
        onChange={(event) => changeSettings({ [name]: event.target.checked })}
      />
      {label}
    </label>
  );
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          className="icon-button"
          aria-label={t("Editor-Einstellungen")}
          title={t("Editor-Einstellungen")}
        >
          <Settings2 size={13} />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="editor-popover w-72">
        <label className="setting-row">
          {t("Farben")}
          <select
            value={settings.theme}
            onChange={(event) =>
              changeSettings({ theme: event.target.value as EditorSettings["theme"] })
            }
          >
            {Object.entries(EDITOR_THEMES).map(([name, label]) => (
              <option key={name} value={name}>
                {name === "studio" ? t(label) : label}
              </option>
            ))}
          </select>
        </label>
        <label className="setting-row">
          {t("Schriftart")}
          <select
            value={settings.font}
            onChange={(event) =>
              changeSettings({ font: event.target.value as EditorSettings["font"] })
            }
          >
            {Object.entries(EDITOR_FONTS).map(([name, { label }]) => (
              <option key={name} value={name}>
                {name === "standard" ? t(label) : label}
              </option>
            ))}
          </select>
        </label>
        <label className="setting-row">
          {t("Schriftgröße")}
          <select
            value={settings.fontSize}
            onChange={(event) => changeSettings({ fontSize: Number(event.target.value) })}
          >
            {FONT_SIZES.map((size) => (
              <option key={size} value={size}>
                {size} px
              </option>
            ))}
          </select>
        </label>
        <label className="setting-row">
          {t("Zeilenabstand")}
          <select
            value={settings.lineHeight}
            onChange={(event) =>
              changeSettings({ lineHeight: event.target.value as EditorSettings["lineHeight"] })
            }
          >
            <option value="compact">{t("Eng")}</option>
            <option value="normal">{t("Normal")}</option>
            <option value="wide">{t("Weit")}</option>
          </select>
        </label>
        <label className="setting-row">
          {t("Tastenbelegung")}
          <select
            value={settings.keys}
            onChange={(event) =>
              changeSettings({ keys: event.target.value as EditorSettings["keys"] })
            }
          >
            <option value="default">{t("Standard")}</option>
            <option value="vim">Vim</option>
            <option value="emacs">Emacs</option>
          </select>
        </label>
        <label className="setting-row">
          {t("Einrücken mit")}
          <select
            value={settings.tabs ? "tabs" : "blanks"}
            onChange={(event) => changeSettings({ tabs: event.target.value === "tabs" })}
          >
            <option value="blanks">{t("Leerzeichen")}</option>
            <option value="tabs">{t("Tabs")}</option>
          </select>
        </label>
        <label className="setting-row">
          {t("Tab-Breite")}
          <select
            value={settings.tabSize}
            onChange={(event) => changeSettings({ tabSize: Number(event.target.value) })}
          >
            {TAB_SIZES.map((size) => (
              <option key={size} value={size}>
                {t("{0} Zeichen", size)}
              </option>
            ))}
          </select>
        </label>
        <label className="setting-row">
          {t("Zeilenbreite")}
          <select
            value={settings.lineWidth}
            onChange={(event) => changeSettings({ lineWidth: Number(event.target.value) })}
          >
            {LINE_WIDTHS.map((width) => (
              <option key={width} value={width}>
                {width ? t("{0} Zeichen", width) : t("Ganze Breite")}
              </option>
            ))}
          </select>
        </label>
        <label className="setting-row">
          {t("Formelhilfe")}
          <select
            value={settings.formulaHelp}
            onChange={(event) =>
              changeSettings({ formulaHelp: event.target.value as EditorSettings["formulaHelp"] })
            }
          >
            <option value="auto">{t("Automatisch")}</option>
            <option value="ask">{t("Nur auf Knopfdruck")}</option>
            <option value="off">{t("Aus")}</option>
          </select>
        </label>
        {toggle("hardWrap", t("Beim Tippen feste Zeilenumbrüche setzen"), !settings.lineWidth)}
        {toggle("wrap", t("Lange Zeilen umbrechen"))}
        {toggle("complete", t("Vorschläge beim Tippen"))}
        {toggle("brackets", t("Klammern automatisch schließen"))}
        {toggle("mathPreview", t("Formel am Cursor anzeigen"))}
        {toggle("check", t("LaTeX beim Tippen prüfen"))}
        {toggle("grammar", t("Grammatik und Stil beim Tippen prüfen"))}
        <PopoverClose asChild>
          <button className="setting-link" onClick={p.onRules}>
            {t("Prüfregeln des Projekts …")}
          </button>
        </PopoverClose>
        <h4>{t("Tastenkürzel")}</h4>
        <dl className="shortcut-list">
          {(
            [
              [t("Kompilieren"), "Enter"],
              [t("Fett, kursiv"), "B, I"],
              [t("Kommentar umschalten"), "/"],
              [t("Zeile löschen"), "D"],
              [t("Groß, klein schreiben"), "U, ⇧U"],
              [t("Gehe zu Zeile"), "⇧L"],
              [t("Zwischen \\begin und \\end springen"), "⇧E"],
              [t("Zur Definition springen"), t("Klick")],
              [t("Suchen und ersetzen"), "F"],
              [t("Befehlspalette"), "P"],
              [t("Fokusmodus: nur der Text"), "⇧Enter"],
            ] as const
          ).map(([label, keys]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{t("Strg/⌘ + {0}", keys)}</dd>
            </div>
          ))}
          <div>
            <dt>{t("Zur Definition, zurück")}</dt>
            <dd>F12, ⇧F12</dd>
          </div>
          <div>
            <dt>{t("Nächste Lücke einer Vorlage")}</dt>
            <dd>Tab</dd>
          </div>
          <div>
            <dt>{t("Frühere Fragen an die KI")}</dt>
            <dd>↑, ↓</dd>
          </div>
        </dl>
      </PopoverContent>
    </Popover>
  );
}
