import { useState } from "react";
import { FileCode2, FileImage } from "lucide-react";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { t } from "@/lib/i18n";
import { isImageFile } from "@/services/assets";

export type PaletteCommand = {
  group: string;
  label: string;
  keys?: string;
  run: () => void;
};

/** How well a name fits what was typed: as a beginning, as a word in it, anywhere, or not at all. */
export function rank(name: string, typed: string, group = ""): number {
  const wanted = typed.replace(/^\s*>\s*/, "").trim().toLowerCase();
  const value = name.toLowerCase();
  if (!wanted || value.startsWith(wanted)) return 1;
  if (value.includes(` ${wanted}`) || value.includes(`/${wanted}`)) return 0.8;
  if (value.includes(wanted)) return 0.6;
  const text = `${group.toLowerCase()} ${value}`;
  return wanted.split(/\s+/).every((word) => text.includes(word)) ? 0.4 : 0;
}

/** Finds every command and every file by typing. A leading ">" leaves the files out. */
export function CommandPalette(p: {
  open: boolean;
  onClose: () => void;
  commands: PaletteCommand[];
  files: string[];
  onFile: (name: string) => void;
}) {
  const [typed, setTyped] = useState("");
  const close = () => {
    setTyped("");
    p.onClose();
  };
  const pick = (action: () => void) => () => {
    close();
    // The dialog gives the focus back first; a command may want it elsewhere.
    window.setTimeout(action, 50);
  };
  const groups = [...new Set(p.commands.map((command) => command.group))];
  const withFiles = !typed.trimStart().startsWith(">");
  return (
    <Dialog open={p.open} onOpenChange={(open) => !open && close()}>
      <DialogContent className="command-palette overflow-hidden p-0">
        <DialogTitle className="sr-only">{t("Befehlspalette")}</DialogTitle>
        <DialogDescription className="sr-only">
          {t("Tippe, um Befehle und Dateien zu finden.")}
        </DialogDescription>
        <Command
          filter={(value, search, keywords) => rank(value, search, keywords?.join(" "))}
        >
          <CommandInput
            placeholder={t("Befehl oder Datei suchen …")}
            value={typed}
            onValueChange={setTyped}
          />
          <CommandList>
            <CommandEmpty>{t("Nichts gefunden.")}</CommandEmpty>
            {groups.map((group) => (
              <CommandGroup key={group} heading={group}>
                {p.commands
                  .filter((command) => command.group === group)
                  .map((command) => (
                    <CommandItem
                      key={command.label}
                      value={command.label}
                      keywords={[group]}
                      onSelect={pick(command.run)}
                    >
                      {command.label}
                      {command.keys && (
                        <CommandShortcut>{t("Strg/⌘ + {0}", command.keys)}</CommandShortcut>
                      )}
                    </CommandItem>
                  ))}
              </CommandGroup>
            ))}
            {withFiles && p.files.length > 0 && (
              <CommandGroup heading={t("Dateien")}>
                {p.files.map((name) => (
                  <CommandItem
                    key={name}
                    value={name}
                    keywords={[t("Datei")]}
                    onSelect={pick(() => p.onFile(name))}
                  >
                    {isImageFile(name) ? <FileImage /> : <FileCode2 />}
                    {name}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
