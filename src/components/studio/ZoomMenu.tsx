import { Minus, Plus } from "lucide-react";
import { t } from "@/lib/i18n";

/** A fixed size in percent, or one that follows the size of the pane. */
export type Zoom = "fit" | "height" | number;
const SIZES = [50, 75, 100, 125, 150, 200, 400];

export function ZoomMenu(p: { zoom: Zoom; scale: number; onZoom: (zoom: Zoom) => void }) {
  const percent = Math.round(p.scale * 100);
  const step = (delta: number) =>
    p.onZoom(Math.min(400, Math.max(30, Math.round((p.scale * 100 + delta) / 10) * 10)));
  return (
    <div className="zoom-controls" role="group" aria-label={t("Zoom")}>
      <button aria-label={t("Verkleinern")} onClick={() => step(-10)}>
        <Minus size={12} />
      </button>
      <select
        aria-label={t("Größe der Seite")}
        value="now"
        onChange={(event) => {
          const { value } = event.target;
          p.onZoom(value === "fit" || value === "height" ? value : Number(value));
        }}
      >
        <option value="now" hidden>
          {percent} %
        </option>
        <option value="fit">{t("Ganze Breite")}</option>
        <option value="height">{t("Ganze Seite")}</option>
        {SIZES.map((size) => (
          <option key={size} value={size}>
            {size} %
          </option>
        ))}
      </select>
      <button aria-label={t("Vergrößern")} onClick={() => step(10)}>
        <Plus size={12} />
      </button>
      <button className={p.zoom === "fit" ? "active" : ""} onClick={() => p.onZoom("fit")}>
        {t("Anpassen")}
      </button>
    </div>
  );
}
