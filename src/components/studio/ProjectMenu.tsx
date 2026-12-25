import { useRef, useState } from "react";
import { toast } from "sonner";
import {
  Archive,
  ArchiveRestore,
  Copy,
  FilePlus2,
  Download,
  FileUp,
  FolderInput,
  FolderOpen,
  LayoutList,
  LayoutTemplate,
  LogOut,
  MoreHorizontal,
  Pencil,
  Tag,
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { t } from "@/lib/i18n";
import { addTag, forgetProject, placeProject, tagProject, useShelf, type ShelfEntry } from "@/services/project-shelf";

/** One entry of the project list with everything that can be done with it. */
export type ProjectEntry = {
  id: string;
  /** Under this name its tags and its place in the list are kept. */
  shelfId: string;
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
  /** Keeps a copy as a template; the project itself stays as it is. */
  onSaveTemplate: () => void;
  /** Starts a new project with the contents of this template. */
  onUseTemplate: () => void;
  onDownload: () => void;
  onDelete: () => void;
};

const NOTHING: ShelfEntry = { tags: [] };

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
  const shelf = useShelf();
  const { tags: own, place } = shelf.projects[project.shelfId] ?? NOTHING;
  const [confirm, setConfirm] = useState(false);
  const [naming, setNaming] = useState(false);
  const newTag = () => {
    const name = addTag(tagInput.current?.value ?? "");
    if (name) tagProject(project.shelfId, name, true);
    setNaming(false);
  };
  const renaming = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const tagInput = useRef<HTMLInputElement>(null);
  const template = place === "template";
  const away = (to: "archive" | "trash") => {
    placeProject(project.shelfId, to);
    // Beside the open project's title only the list shows where it went.
    p.onProjects?.();
    toast.success(
      to === "trash"
        ? t("{0} liegt jetzt im Papierkorb", project.title)
        : t("{0} liegt jetzt im Archiv", project.title),
      { action: { label: t("Rückgängig"), onClick: () => placeProject(project.shelfId, place ?? null) } },
    );
  };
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
          {template && (
            <DropdownMenuItem onSelect={project.onUseTemplate}>
              <FilePlus2 />
              {t("Neues Projekt daraus")}
            </DropdownMenuItem>
          )}
          {(p.offerOpen || !project.open) && (
            <DropdownMenuItem onSelect={project.onOpen}>
              <FolderOpen />
              {template ? t("Vorlage bearbeiten") : t("Öffnen")}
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
          {!template && (
            <DropdownMenuItem onSelect={project.onSaveTemplate}>
              <LayoutTemplate />
              {t("Als Vorlage speichern")}
            </DropdownMenuItem>
          )}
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
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <Tag />
              {t("Schlagwörter")}
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="w-48">
              {shelf.tags.map((tag) => (
                <DropdownMenuCheckboxItem
                  key={tag}
                  checked={own.includes(tag)}
                  onCheckedChange={(on) => tagProject(project.shelfId, tag, on)}
                  onSelect={(event) => event.preventDefault()}
                >
                  {tag}
                </DropdownMenuCheckboxItem>
              ))}
              {shelf.tags.length > 0 && <DropdownMenuSeparator />}
              <DropdownMenuItem onSelect={() => setNaming(true)}>
                {t("Neues Schlagwort …")}
              </DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          {place ? (
            <DropdownMenuItem onSelect={() => placeProject(project.shelfId, null)}>
              <ArchiveRestore />
              {template ? t("Als Projekt führen") : t("Zurück in die Liste")}
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onSelect={() => away("archive")}>
              <Archive />
              {t("Archivieren")}
            </DropdownMenuItem>
          )}
          {place !== "trash" && (
            <DropdownMenuItem onSelect={() => away("trash")}>
              <Trash2 />
              {t("In den Papierkorb")}
            </DropdownMenuItem>
          )}
          {(place === "trash" || project.shared) && (
            <DropdownMenuItem className="text-destructive" onSelect={() => setConfirm(true)}>
              {project.shared ? <LogOut /> : <Trash2 />}
              {project.shared ? t("Verlassen") : t("Endgültig löschen")}
            </DropdownMenuItem>
          )}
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
      <Dialog open={naming} onOpenChange={setNaming}>
        <DialogContent className="studio-dialog">
          <DialogHeader>
            <DialogTitle>{t("Neues Schlagwort")}</DialogTitle>
            <DialogDescription>{t("Es wird „{0}“ gleich zugeordnet.", project.title)}</DialogDescription>
          </DialogHeader>
          <form
            className="tag-form"
            onSubmit={(event) => {
              event.preventDefault();
              newTag();
            }}
          >
            <input
              ref={tagInput}
              className="field"
              autoFocus
              maxLength={40}
              aria-label={t("Name des Schlagworts")}
              placeholder={t("zum Beispiel Bachelorarbeit")}
            />
            <button className="primary-button">{t("Anlegen")}</button>
          </form>
        </DialogContent>
      </Dialog>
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
                forgetProject(project.shelfId);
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
