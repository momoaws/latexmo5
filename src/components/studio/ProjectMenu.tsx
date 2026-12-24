import { useRef, useState } from "react";
import {
  Copy,
  Download,
  FileUp,
  FolderInput,
  FolderOpen,
  LayoutList,
  LogOut,
  MoreHorizontal,
  Pencil,
  Trash2,
} from "lucide-react";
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
import { t } from "@/lib/i18n";

/** One entry of the project list with everything that can be done with it. */
export type ProjectEntry = {
  id: string;
  title: string;
  open: boolean;
  /** Belongs to somebody else: it can be left, not deleted. */
  shared: boolean;
  inCloud: boolean;
  /** When it was last saved; missing for the open project of this browser. */
  updatedAt?: string;
  /** Leads to the editor, also for the project that is open already. */
  onOpen: () => void;
  onRename: (title: string) => void;
  /** Adds files from the computer; a project that is not open is opened first. */
  onLoadFiles: (files: File[]) => void;
  onDuplicate: () => void;
  onDownload: () => void;
  onDelete: () => void;
};

/** What "load files" accepts: LaTeX sources, bibliographies, data and figures. */
export const PROJECT_FILES =
  ".tex,.ltx,.bib,.cls,.sty,.bst,.tikz,.txt,.csv,.dat,.png,.jpg,.jpeg,.svg,.webp,.bmp,.gif,.avif,.pdf,.eps";

/** The three dots beside a project's title. */
export function ProjectMenu(p: {
  project: ProjectEntry;
  busy: boolean;
  /** Offers "open" for the open project as well, where its editor is not in view. */
  offerOpen?: boolean;
  /** Turns the title into a text field. */
  onRename: () => void;
  /** Leads to the list of all projects; only offered beside the main title. */
  onProjects?: () => void;
  /** Opens an existing project from the computer; only offered beside the main title. */
  onImport?: () => void;
}) {
  const { project } = p;
  const [confirm, setConfirm] = useState(false);
  const renaming = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            className="icon-button"
            aria-label={t("Aktionen für {0}", project.title)}
            title={t("Projektaktionen")}
            disabled={p.busy}
          >
            <MoreHorizontal size={14} />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="w-52"
          onCloseAutoFocus={(event) => {
            // The text field takes the focus, not the three dots.
            if (!renaming.current) return;
            event.preventDefault();
            renaming.current = false;
            p.onRename();
          }}
        >
          {(p.offerOpen || !project.open) && (
            <DropdownMenuItem onSelect={project.onOpen}>
              <FolderOpen />
              {t("Öffnen")}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => (renaming.current = true)}>
            <Pencil />
            {t("Umbenennen")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => input.current?.click()}>
            <FileUp />
            {t("Dateien laden")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={project.onDuplicate}>
            <Copy />
            {t("Duplizieren")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={project.onDownload}>
            <Download />
            {t("Als ZIP herunterladen")}
          </DropdownMenuItem>
          {p.onProjects && (
            <DropdownMenuItem onSelect={p.onProjects}>
              <LayoutList />
              {t("Projekt wechseln")}
            </DropdownMenuItem>
          )}
          {p.onImport && (
            <DropdownMenuItem onSelect={p.onImport}>
              <FolderInput />
              {t("Projekt importieren")}
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem className="text-destructive" onSelect={() => setConfirm(true)}>
            {project.shared ? <LogOut /> : <Trash2 />}
            {project.shared ? t("Verlassen") : t("Löschen")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <input
        ref={input}
        type="file"
        accept={PROJECT_FILES}
        multiple
        className="hidden"
        aria-label={t("Dateien für {0} auswählen", project.title)}
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          if (files.length) project.onLoadFiles(files);
        }}
      />
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent className="studio-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {project.shared ? t("Projekt verlassen?") : t("Projekt löschen")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {project.shared
                ? t("„{0}“ verlassen? Für die anderen bleibt es erhalten.", project.title)
                : t("„{0}“ endgültig löschen?", project.title)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("Abbrechen")}</AlertDialogCancel>
            <button
              className="danger-button"
              onClick={() => {
                setConfirm(false);
                project.onDelete();
              }}
            >
              {project.shared ? t("Verlassen") : t("Löschen")}
            </button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
