import { t } from "@/lib/i18n";
import type { ExportedProject } from "@/services/migrate";

/** An export of all Prism projects holds several; one of them opens. */
export function ProjectPicker(p: {
  projects: ExportedProject[];
  busy: boolean;
  onPick: (project: ExportedProject) => void;
}) {
  return (
    <div className="citation-list project-picker">
      {p.projects.map((project) => (
        <button
          key={project.folder}
          className="template-card"
          disabled={p.busy}
          onClick={() => p.onPick(project)}
        >
          <strong>{project.title}</strong>
          <span>{t("Ordner {0}", project.folder)}</span>
        </button>
      ))}
    </div>
  );
}
