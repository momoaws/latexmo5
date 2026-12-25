import { describe, expect, it } from "vitest";
import { compileProject } from "../services/compiler";
import { TEMPLATES, findTemplates } from "../services/templates";
import { usedFiles } from "../services/tex-refs";

const main = (id: string) =>
  TEMPLATES.find((template) => template.id === id)?.files["main.tex"] ?? "";

describe("Vorlagen", () => {
  it("covers general theses, universities, publishers, talks, posters and CVs", () => {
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
        ...["uni-stuttgart", "uni-kit", "uni-koeln", "uni-dresden", "uni-hamburg", "uni-freiburg"],
        ...["beamer-vortrag", "beamer-kolloquium", "beamer-vorlesung", "beamer-conference"],
        ...["poster-hochformat", "poster-landscape"],
        ...["cv-tabellarisch", "cv-wissenschaft", "cv-english", "anschreiben"],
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
    for (const template of TEMPLATES.filter((t) => ["Hochschule", "Verlag"].includes(t.group)))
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
    // Stuttgart wants the declaration on the last page.
    expect(main("uni-stuttgart").lastIndexOf("\\chapter")).toBe(
      main("uni-stuttgart").indexOf("\\chapter*{Erklärung}"),
    );
    expect(main("uni-hamburg")).not.toMatch(/\\includegraphics|Matrikelnummer/);
  });

  it("finds templates by any word, group and language", () => {
    const ids = (...search: Parameters<typeof findTemplates>) =>
      findTemplates(...search).map((template) => template.id);
    expect(ids("")).toHaveLength(TEMPLATES.length);
    expect(ids("folien")).toEqual(
      TEMPLATES.filter((t) => t.group === "Präsentation").map((t) => t.id),
    );
    expect(ids("UNIVERSITAT koln")).toEqual(["uni-koeln"]);
    expect(ids("poster", { language: "en" })).toEqual(["poster-landscape"]);
    expect(ids("informatik", { group: "Verlag" })).toEqual([]);
    expect(ids("cover letter", {}, (text) => (text === "Bewerbungsanschreiben" ? "Cover letter" : text))).toEqual(
      ["anschreiben"],
    );
  });

  it("draws the slides of a talk with title, columns and boxes", () => {
    const { body, title } = compileProject({
      "main.tex": String.raw`\documentclass{beamer}
\title{Vortrag}
\begin{document}
\begin{frame}\titlepage\end{frame}
\begin{frame}[t]{Erste Folie}{Untertitel}
\begin{columns}[T]
\begin{column}{0.3\textwidth}links\end{column}
\begin{column}{0.7\textwidth}\begin{alertblock}<2->{Achtung}rechts\end{alertblock}\end{column}
\end{columns}
\end{frame}
\begin{frame}\frametitle{Zweite Folie}
\begin{itemize}\item<1-> eins \pause \item<2-> zwei\end{itemize}
\end{frame}
\end{document}`,
    });
    expect(title).toBe("Vortrag");
    expect(body.match(/class="paper-slide"/g)).toHaveLength(2);
    expect(body).toMatch(/Erste Folie<\/strong><br\/>Untertitel/);
    expect(body).toContain("Zweite Folie");
    expect(body).toContain('style="flex:0.3 1 0"');
    expect(body).toMatch(/paper-box[^>]*><p><strong>Achtung/);
    expect(body.replace(/<[^>]+>/g, "")).not.toMatch(/textwidth|\\|[<>]|\[T\]/);
  });
});
