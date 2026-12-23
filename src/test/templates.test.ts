import { describe, expect, it } from "vitest";
import { compileProject } from "../services/compiler";
import { TEMPLATES } from "../services/templates";
import { usedFiles } from "../services/tex-refs";

const main = (id: string) =>
  TEMPLATES.find((template) => template.id === id)?.files["main.tex"] ?? "";

describe("Vorlagen", () => {
  it("covers general theses, five universities and four publishers", () => {
    const ids = TEMPLATES.map((template) => template.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(
      expect.arrayContaining([
        ...["bachelor", "master", "dissertation", "hausarbeit", "expose"],
        ...["uni-tum", "uni-lmu", "uni-rwth", "uni-hu-berlin", "uni-heidelberg"],
        ...[
          "ieee-conference",
          "ieee-journal",
          "acm-sigconf",
          "acm-small",
          "springer-lncs",
          "elsevier",
        ],
      ]),
    );
  });

  it.each(TEMPLATES.map((template) => [template.id, template] as const))(
    "%s is complete and shows no raw commands in the preview",
    (_, template) => {
      const { used, missing } = usedFiles(template.files, "main.tex");
      expect(missing).toEqual([]);
      expect([...used].sort()).toEqual(Object.keys(template.files).sort());
      const compiled = compileProject(template.files);
      expect(compiled.diagnostics).toEqual([]);
      const text = `${compiled.title} ${compiled.author} ${compiled.abstract} ${compiled.body}`
        .replace(/<annotation[\s\S]*?<\/annotation>/g, "")
        .replace(/<[^>]+>/g, " ");
      expect(text.match(/\\[a-zA-Z]+/g)).toBeNull();
      expect(text).not.toMatch(/(^|\s)english(\s|$)/);
    },
  );

  it("counts sections within the chapters of a thesis", () => {
    const { body } = compileProject(TEMPLATES.find((t) => t.id === "uni-tum")?.files ?? {});
    expect(body).toMatch(/<h2[^>]*>2&nbsp;&nbsp; Grundlagen/);
    expect(body).toMatch(/<h3[^>]*>2\.1&nbsp;&nbsp; Begriffe/);
  });

  it("names a source for everything that claims a publisher or university", () => {
    for (const template of TEMPLATES.filter((t) => t.group !== "Allgemein"))
      expect(template.source?.url).toMatch(/^https:\/\//);
    for (const template of TEMPLATES.filter((t) => t.group === "Hochschule"))
      expect(template.description).toContain("Inoffiziell");
  });

  it("follows the published rules of each faculty", () => {
    expect(main("uni-tum").replace(/^%.*$/gm, "")).not.toMatch(/Matrikelnummer|geboren/);
    expect(main("uni-tum")).toContain("Title of the Thesis in English");
    expect(main("uni-lmu")).toContain("\\chapter*{Verwendete Hilfsmittel}");
    expect(main("uni-rwth")).toContain("§ 161 StGB");
    expect(main("uni-heidelberg")).not.toContain("includegraphics");
  });
});
