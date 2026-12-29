import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { tabLabel, type Desk } from "@/services/open-tabs";
import { t } from "@/lib/i18n";

/** The open files above the editor. */
export function FileTabs(p: {
  desk: Desk;
  /** Changed since the last run. */
  dirty: boolean;
  onOpen: (name: string) => void;
  onClose: (name: string) => void;
}) {
  const { tabs, active, beside } = p.desk;
  const current = useRef<HTMLDivElement>(null);
  useEffect(() => {
    current.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active, tabs.length]);
  return (
    <div className="file-tabs" role="group" aria-label={t("Geöffnete Dateien")}>
      {tabs.map((name) => (
        <div
          key={name}
          ref={name === active ? current : undefined}
          className="open-tab"
          data-shown={name === active || name === beside || undefined}
          data-active={name === active || undefined}
          onMouseDown={(event) => {
            // The middle button would start scrolling.
            if (event.button === 1) event.preventDefault();
          }}
          onAuxClick={(event) => {
            if (event.button === 1) p.onClose(name);
          }}
        >
          <button
            className="open-tab-name"
            title={name}
            aria-current={name === active || undefined}
            onClick={() => p.onOpen(name)}
          >
            {tabLabel(name, tabs)}
            {name === active && p.dirty && (
              <span className="unsaved-dot" title={t("Noch nicht kompiliert")} />
            )}
          </button>
          {tabs.length > 1 && (
            <button
              className="open-tab-close"
              aria-label={t("{0} schließen", name)}
              title={t("Tab schließen")}
              onClick={() => p.onClose(name)}
            >
              <X size={11} />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
