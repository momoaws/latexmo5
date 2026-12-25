import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectHome } from "@/components/studio/ProjectHome";
import { byFileName } from "@/services/project-files";
import { scanCitations } from "@/services/citations";
import { compileProject } from "@/services/compiler";
import { blankProject, exampleDiff, isBlankStart, starterFiles, starterFilesEn } from "@/services/starter";
import { WORKSPACE_STORAGE_KEY, loadAiPrefs, saveAiPrefs } from "@/services/workspace-storage";

vi.mock("@/components/Legal", () => ({ LegalLinks: () => null }));

const actions = {
  onNew: vi.fn(),
  onImport: vi.fn(),
  onTemplates: vi.fn(),
  onSample: vi.fn(),
  onSignIn: vi.fn(),
};
const home = (state: { known: boolean; loading: boolean }) =>
  render(<ProjectHome projects={[]} busy={false} signedIn={false} {...state} {...actions} />);

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe("first start", () => {
  it("offers four ways to begin, but only once it is certain that there is no project", () => {
    home({ known: false, loading: false });
    expect(screen.queryByText("Womit möchtest du anfangen?")).toBeNull();
    cleanup();
    home({ known: true, loading: true });
    expect(screen.queryByText("Womit möchtest du anfangen?")).toBeNull();
    cleanup();
    home({ known: true, loading: false });
    for (const [name, action] of [
      ["Mit einer Vorlage", actions.onTemplates],
      ["Leeres Dokument", actions.onNew],
      ["Projekt mitbringen", actions.onImport],
      ["Beispiel ansehen", actions.onSample],
    ] as const) {
      screen.getByText(name).click();
      expect(action).toHaveBeenCalledOnce();
    }
  });

  it("shows a sample without missing sources or problems", () => {
    for (const files of [starterFiles, starterFilesEn]) {
      const citations = scanCitations(files);
      expect(citations.length).toBeGreaterThan(0);
      expect(citations.filter((citation) => citation.missing)).toEqual([]);
      expect(compileProject(files).diagnostics).toEqual([]);
      const main = files["main.tex"] ?? "";
      expect(main).toContain(exampleDiff(main)?.original ?? "–");
    }
  });

  it("recognises the empty frame in both languages until somebody uses it", () => {
    const project = { title: "Neues Projekt", files: blankProject("de"), messages: [] };
    expect(isBlankStart(project)).toBe(true);
    expect(isBlankStart({ ...project, title: "New project", files: blankProject("en") })).toBe(true);
    expect(isBlankStart({ ...project, title: "Bachelorarbeit" })).toBe(false);
    expect(isBlankStart({ ...project, messages: [{ role: "user", content: "Hallo" }] })).toBe(false);
    expect(isBlankStart({ ...project, files: { ...project.files, "a.tex": "" } })).toBe(false);
  });

  it("lets the assistant wait for a yes, unless this browser is used to something else", () => {
    expect(loadAiPrefs().reviewFirst).toBe(true);
    saveAiPrefs({ autoContext: true, reviewFirst: false, pdfCheck: false, sourcePdfs: true, autoClaims: false });
    expect(loadAiPrefs().reviewFirst).toBe(false);
    localStorage.clear();
    localStorage.setItem(WORKSPACE_STORAGE_KEY, "{}");
    expect(loadAiPrefs().reviewFirst).toBe(false);
  });

  it("sorts files by name and number", () => {
    expect(["c10.tex", "main.tex", "c3.tex", "C9.tex", "c4.tex"].sort(byFileName)).toEqual([
      "c3.tex",
      "c4.tex",
      "C9.tex",
      "c10.tex",
      "main.tex",
    ]);
  });
});
