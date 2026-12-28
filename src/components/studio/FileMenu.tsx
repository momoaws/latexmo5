import { useRef, useState } from "react";
import { Columns2, Copy, Download, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { isImageFile } from "@/services/assets";
import { t } from "@/lib/i18n";

export type FileActions = {
  /** False when the name was refused; the visitor has been told why. */
  rename: (from: string, to: string) => boolean;
  /** Opens it in the other half of the editor; undefined where there is no room for two. */
  beside?: ((name: string) => void) | undefined;
  duplicate: (name: string) => void;
  download: (name: string) => void;
  remove: (name: string) => void;
  /** The files that name this one. */
  usersOf: (name: string) => string[];
};

/** The three dots beside a file. */
export function FileMenu(p: { name: string; actions: FileActions; onRename: () => void }) {
  const { name, actions } = p;
  /** Who still needs the file; null while nobody asks to delete it. */
  const [users, setUsers] = useState<string[] | null>(null);
  const renaming = useRef(false);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            className="icon-button"
            aria-label={t("Aktionen für {0}", name)}
            title={t("Dateiaktionen")}
          >
            <MoreHorizontal size={14} />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="w-60"
          onCloseAutoFocus={(event) => {
            // The text field takes the focus, not the three dots.
            if (!renaming.current) return;
            event.preventDefault();
            renaming.current = false;
            p.onRename();
          }}
        >
          {actions.beside && !isImageFile(name) && (
            <DropdownMenuItem onSelect={() => actions.beside?.(name)}>
              <Columns2 />
              {t("Daneben öffnen")}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => (renaming.current = true)}>
            <Pencil />
            {t("Umbenennen oder verschieben")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => actions.duplicate(name)}>
            <Copy />
            {t("Duplizieren")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => actions.download(name)}>
            <Download />
            {t("Herunterladen")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="text-destructive"
            onSelect={() => setUsers(actions.usersOf(name))}
          >
            <Trash2 />
            {t("Löschen")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog open={users !== null} onOpenChange={(open) => !open && setUsers(null)}>
        <AlertDialogContent className="studio-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("Datei löschen")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("„{0}“ endgültig löschen?", name)}
              {users?.length
                ? ` ${t("Sie wird noch verwendet in: {0}. Der Verweis dort bleibt stehen und führt dann ins Leere.", users.join(", "))}`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("Abbrechen")}</AlertDialogCancel>
            <button
              className="danger-button"
              onClick={() => {
                setUsers(null);
                actions.remove(name);
              }}
            >
              {t("Löschen")}
            </button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** A file's name as a text field, with its folder, so that a new folder moves the file. */
export function FileNameField(p: {
  name: string;
  onRename: (next: string) => boolean;
  onClose: () => void;
}) {
  const done = useRef(false);
  const finish = (typed: string, stay: boolean) => {
    if (done.current) return;
    const next = typed.trim();
    if (next && next !== p.name && !p.onRename(next) && stay) return;
    done.current = true;
    p.onClose();
  };
  return (
    <input
      className="field tree-rename"
      autoFocus
      aria-label={t("Neuer Name für {0}", p.name)}
      title={t(
        "Mit / in einen Ordner verschieben, zum Beispiel kapitel/{0}",
        p.name.split("/").pop() ?? "",
      )}
      defaultValue={p.name}
      maxLength={300}
      spellCheck={false}
      onFocus={(event) => {
        // The name without folder and extension is what is usually changed.
        const from = p.name.lastIndexOf("/") + 1;
        const dot = p.name.lastIndexOf(".");
        event.target.setSelectionRange(from, dot > from ? dot : p.name.length);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") finish(event.currentTarget.value, true);
        if (event.key === "Escape") finish(p.name, false);
      }}
      onBlur={(event) => finish(event.target.value, false)}
    />
  );
}
