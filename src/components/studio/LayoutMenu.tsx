import { Columns2 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { t } from "@/lib/i18n";

export type LayoutView = "split" | "editor" | "pdf";

/** What stands side by side: text and PDF, only one of them, or nothing but the text. */
export function LayoutMenu(p: {
  view: LayoutView;
  onView: (view: LayoutView) => void;
  detached: boolean;
  onDetach: (() => void) | undefined;
  onAttach: () => void;
  onFocus: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="privacy-button layout-button" aria-label={t("Ansicht")} title={t("Ansicht")}>
          <Columns2 size={13} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuRadioGroup
          value={p.detached ? "tab" : p.view}
          onValueChange={(next) => {
            if (next === "tab") return p.onDetach?.();
            if (p.detached) p.onAttach();
            p.onView(next as LayoutView);
          }}
        >
          <DropdownMenuRadioItem value="split">{t("Editor und PDF")}</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="editor">{t("Nur Editor")}</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="pdf">{t("Nur PDF")}</DropdownMenuRadioItem>
          {p.onDetach && (
            <DropdownMenuRadioItem value="tab">{t("PDF in eigenem Tab")}</DropdownMenuRadioItem>
          )}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem inset onSelect={p.onFocus}>
          {t("Fokusmodus: nur der Text")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
