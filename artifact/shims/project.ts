export { exportProject, importProject } from "../../src/services/project";

type Downloads = { save(file: { filename: string; data: Blob }): Promise<unknown> };
type ClaudeRuntime = { use(name: "downloads"): Promise<Downloads | null> };

const runtime = () => (window as { claude?: ClaudeRuntime }).claude;

/** Ein Artifact darf nicht selbst herunterladen; die Datei geht über den Dialog von Claude. */
export async function deliverFile(blob: Blob, filename: string): Promise<void> {
  const downloads = await runtime()?.use("downloads");
  if (!downloads) throw new Error("Herunterladen ist in dieser Ansicht nicht verfügbar.");
  try {
    await downloads.save({ filename, data: blob });
  } catch (error) {
    if ((error as { code?: string }).code !== "declined") throw error;
  }
}
