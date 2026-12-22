import { describe, expect, it } from "vitest";
import { TEMPLATES } from "../services/templates";

describe("Hochschulvorlagen", () => {
  it("offers five university templates with the university on the title page", () => {
    const university = TEMPLATES.filter((template) => template.id.startsWith("uni-"));
    expect(university).toHaveLength(5);
    for (const template of university) {
      const main = template.files["main.tex"] ?? "";
      expect(main).not.toContain("Name der Hochschule");
      expect(main).toContain(template.name.replace("Abschlussarbeit · ", ""));
      expect(template.description).toContain("Inoffiziell");
    }
  });

  it("keeps the general templates", () => {
    expect(TEMPLATES.map((template) => template.id)).toEqual(
      expect.arrayContaining(["bachelor", "master", "dissertation", "hausarbeit", "expose"]),
    );
  });
});
