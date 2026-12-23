import { t, useLanguage } from "@/lib/i18n";
import { Check, Monitor, Moon, Sun } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { setTheme, useTheme, useThemeChoice, type ThemeChoice } from "@/lib/theme";

const CHOICES: Array<{ id: ThemeChoice; label: string; icon: typeof Sun }> = [
  { id: "light", label: "Hell", icon: Sun },
  { id: "dark", label: "Dunkel", icon: Moon },
  { id: "system", label: "Wie das Gerät", icon: Monitor },
];

/** Switches between the light and the dark design; used by the studio and the public pages. */
export function ThemeMenu() {
  useLanguage();
  const theme = useTheme();
  const choice = useThemeChoice();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="icon-button" aria-label={t("Design")} title={t("Design")}>
          {theme === "light" ? <Sun size={14} /> : <Moon size={14} />}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {CHOICES.map(({ id, label, icon: Icon }) => (
          <DropdownMenuItem
            key={id}
            role="menuitemradio"
            aria-checked={choice === id}
            onSelect={() => setTheme(id)}
          >
            <Icon />
            {t(label)}
            {choice === id && <Check className="ml-auto" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
