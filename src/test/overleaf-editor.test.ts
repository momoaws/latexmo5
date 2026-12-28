import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { CompletionContext } from "@codemirror/autocomplete";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  changeCase,
  insertLink,
  insertList,
  insertSymbol,
  setHeading,
  insertTemplate,
  tableTemplate,
  wrap,
  type Place,
} from "../components/studio/editor-actions";
import { readSettings } from "../components/studio/editor-settings";
import { completionSource } from "../components/studio/latex-complete";
import { formulaAt } from "../components/studio/math-preview";
import { compileProject } from "../services/compiler";
import { exportDocx } from "../services/docx";
import { preparePreamble } from "../services/inline-actions";
import { mathColors, mixColor, modelColor, readPalette } from "../services/latex-colors";
import { SYMBOL_GROUPS, findSymbols } from "../services/latex-symbols";
import { angleHtml, numberHtml, unitHtml } from "../services/siunitx";

const HEAD = "\\documentclass{article}\n\\usepackage{amsmath}\n";
const doc = (body: string, head = "\\usepackage{xcolor}\n") =>
  `${HEAD}${head}\\begin{document}\n${body}\n\\end{document}\n`;
const compile = (body: string, head?: string) => compileProject({ "main.tex": doc(body, head) });

describe("xcolor", () => {
  const { names } = readPalette("");

  it("mixes colours the way the package does", () => {
    expect(mixColor("red", names)).toBe("FF0000");
    expect(mixColor("red!20", names)).toBe("FFCCCC");
    expect(mixColor("red!50!black", names)).toBe("800000");
    expect(mixColor("red!50!blue!50", names)).toBe("BF80BF");
    expect(mixColor("-red", names)).toBe("00FFFF");
    expect(mixColor("nix", names)).toBeNull();
  });

  it("reads every colour model", () => {
    expect(modelColor("HTML", "ff6600")).toBe("FF6600");
    expect(modelColor("rgb", "1,0.4,0")).toBe("FF6600");
    expect(modelColor("RGB", "255, 102, 0")).toBe("FF6600");
    expect(modelColor("cmyk", "0,0.6,1,0")).toBe("FF6600");
    expect(modelColor("gray", "0.5")).toBe("808080");
    expect(modelColor("hsb", "0.3333333,1,1")).toBe("00FF00");
    expect(modelColor("HTML", "red")).toBeNull();
  });

  it("knows the document's own colours and those of the package options", () => {
    const source =
      "\\usepackage[dvipsnames]{xcolor}\\definecolor{brand}{HTML}{112233}\\colorlet{soft}{brand!50}\n% \\definecolor{no}{HTML}{000000}";
    const palette = readPalette(source);
    expect(palette.own).toEqual(["brand", "soft"]);
    expect(palette.names.get("soft")).toBe("889199");
    expect(palette.names.get("ForestGreen")).toBe("159B52");
    expect(readPalette("\\usepackage{xcolor}").names.has("ForestGreen")).toBe(false);
  });

  it("shows text, boxes and switches in colour", () => {
    const { body, diagnostics } = compile(
      "\\textcolor{red}{A} {\\color{blue!50}B} C \\colorbox{yellow}{D} \\fcolorbox{red}{white}{E}",
    );
    expect(body).toContain('<span style="color:#FF0000">A</span>');
    expect(body).toContain('<span style="color:#8080FF">B</span> C');
    expect(body).toContain("background-color:#FFFF00");
    expect(body).toContain("border:1px solid #FF0000");
    expect(diagnostics).toEqual([]);
  });

  it("shades rows, cells and columns of tables", () => {
    const { body } = compile(
      "\\begin{tabular}{l>{\\columncolor{yellow}}c}\\rowcolor{red} a & b \\\\ c & \\cellcolor{blue}d \\\\ e & f\\end{tabular}",
    );
    const cells = [...body.matchAll(/<td style="([^"]*)">([^<]*)/g)].map((m) => [
      m[2],
      /background-color:(#\w+)/.exec(m[1] ?? "")?.[1],
    ]);
    expect(cells).toEqual([
      ["a", "#FF0000"],
      ["b", "#FF0000"],
      ["c", undefined],
      ["d", "#0000FF"],
      ["e", undefined],
      ["f", "#FFFF00"],
    ]);
  });

  it("uses the exact colours inside formulas", () => {
    expect(mathColors("\\textcolor{green}{x}+\\color[rgb]{1,0,0}y", names)).toBe(
      "\\textcolor{#00FF00}{x}+\\color{#FF0000}y",
    );
    expect(mathColors("\\textcolor{red}{\\textcolor{blue}{x}}", names)).toBe(
      "\\textcolor{#FF0000}{\\textcolor{#0000FF}{x}}",
    );
  });

  it("says what is missing", () => {
    const messages = (body: string, head?: string) =>
      compile(body, head).diagnostics.map((item) => item.message);
    expect(messages("\\textcolor{red}{A}", "")).toEqual([
      "Farben brauchen \\usepackage{xcolor} in der Präambel.",
    ]);
    expect(messages("\\textcolor{ForestGreen}{A}")).toEqual([
      "Farbe „ForestGreen“ braucht \\usepackage[dvipsnames]{xcolor}.",
    ]);
    expect(messages("\\textcolor{red}{A}", "\\usepackage{tikz}\n")).toEqual([]);
  });

  it("adds the package once, with a definition behind it", () => {
    const pre = preparePreamble({ "main.tex": doc("", "") }, "\\textcolor{a}{b}", [
      "\\definecolor{a}{HTML}{112233}",
    ]);
    expect(pre.insert).toBe("\\usepackage{xcolor}\n\\definecolor{a}{HTML}{112233}\n");
    expect(preparePreamble({ "main.tex": doc("") }, "\\textcolor{a}{b}").insert).toBe("");
    const table = doc("", "\\usepackage[table]{xcolor}\n");
    expect(preparePreamble({ "main.tex": table }, "\\rowcolor{red}").insert).toBe("");
  });

  it("keeps colours in the Word export", async () => {
    const { default: JSZip } = await import("jszip");
    const result = await exportDocx({
      "main.tex": doc("\\textcolor{red}{A} \\sout{B}"),
    });
    const zip = await JSZip.loadAsync(result.blob);
    const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
    expect(xml).toContain('<w:color w:val="FF0000"/>');
    expect(xml).toContain("<w:strike/>");
  });
});

describe("package commands in the preview", () => {
  it("sets numbers and units", () => {
    expect(unitHtml("\\kilo\\meter\\per\\second\\squared")).toBe("km\u202fs<sup>−2</sup>");
    expect(unitHtml("m/s^2")).toBe("m/s<sup>2</sup>");
    expect(unitHtml("\\micro\\ohm")).toBe("µΩ");
    expect(numberHtml("12345.67")).toBe("12\u202f345.67");
    expect(numberHtml("-1.5e-3")).toBe("−1.5\u202f×\u202f10<sup>−3</sup>");
    expect(angleHtml("30;15;")).toBe("30°15′");
  });

  it("numbers the parts of a figure and keeps the captions apart", () => {
    const { body } = compile(
      "\\begin{figure}\\begin{subfigure}{0.4\\textwidth}X\\caption{one}\\label{s}\\end{subfigure}\\begin{subfigure}{0.5\\textwidth}Y\\caption{two}\\end{subfigure}\\caption{whole}\\label{m}\\end{figure}\n\nSee \\ref{s} and \\ref{m}.",
    );
    expect(body).toContain("(a) one");
    expect(body).toContain("(b) two");
    expect(body).toMatch(/<figcaption><strong>Figure 1:<\/strong> whole/);
    expect(body).toMatch(/>1a<\/a> and <a[^>]*>1<\/a>/);
  });

  it("lays out pseudocode", () => {
    const { body } = compile(
      "\\begin{algorithm}\\caption{Sum}\\begin{algorithmic}\\For{all i}\\State add \\EndFor\\State \\Return s\\end{algorithmic}\\end{algorithm}",
    );
    const text = body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(text).toContain("Algorithm 1: Sum for all i do add end for return s");
    expect(body).toContain("padding-left:1.4em");
  });

  it("knows verbatim snippets, comments, boxes and font switches", () => {
    const { body } = compile(
      "\\verb|a_b| {\\bfseries fat} \\sout{old}\n\\begin{comment}secret\\end{comment}\n\\begin{tcolorbox}[title=Note]In\\end{tcolorbox}",
    );
    expect(body).toContain("<code>a_b</code>");
    expect(body).toContain("<strong>fat</strong>");
    expect(body).toContain("<s>old</s>");
    expect(body).not.toContain("secret");
    expect(body).toContain("<strong>Note</strong>");
  });
});

describe("editor actions", () => {
  const views: EditorView[] = [];
  const open = (text: string, from: number, to = from, files: Record<string, string> = {}) => {
    const view = new EditorView({
      state: EditorState.create({ doc: text, selection: { anchor: from, head: to } }),
    });
    views.push(view);
    const place: Place = {
      file: "main.tex",
      files: { ...files, "main.tex": text },
      onPatch: vi.fn(),
    };
    return { view, place, text: () => view.state.doc.toString() };
  };
  const selected = (view: EditorView) =>
    view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to);
  afterEach(() => views.splice(0).forEach((view) => view.destroy()));

  it("colours the selection and defines a new colour in one step", () => {
    const source = doc("Hallo Welt", "");
    const at = source.indexOf("Welt");
    const { view, place, text } = open(source, at, at + 4);
    wrap(view, place, "\\textcolor{brand}{", "}", "Text", ["\\definecolor{brand}{HTML}{112233}"]);
    expect(text()).toContain("Hallo \\textcolor{brand}{Welt}");
    expect(text()).toContain(
      "\\usepackage{amsmath}\n\\usepackage{xcolor}\n\\definecolor{brand}{HTML}{112233}\n\\begin{document}",
    );
    expect(selected(view)).toBe("Welt");
  });

  it("puts the package into the main file when a chapter is open", () => {
    const { view, place } = open("Text", 0, 4);
    place.file = "chapter.tex";
    place.files = { "main.tex": doc("\\input{chapter}", ""), "chapter.tex": "Text" };
    wrap(view, place, "\\textcolor{red}{", "}");
    expect(place.onPatch).toHaveBeenCalledWith("main.tex", HEAD.length, "\\usepackage{xcolor}\n");
  });

  it("changes a line into a heading and back", () => {
    const { view, place, text } = open("  Methods", 4);
    setHeading(view, place, "section", "Title");
    expect(text()).toContain("\\section{Methods}");
    setHeading(view, place, "subsection", "Title");
    expect(text()).toContain("\\subsection{Methods}");
    setHeading(view, place, "", "Title");
    expect(text().trim()).toBe("Methods");
  });

  it("makes lists of marked lines, tables of any size, links", () => {
    const list = open("- a\n- b", 0, 7);
    insertList(list.view, list.place, "enumerate", "x");
    expect(list.text()).toBe("\\begin{enumerate}\n  \\item a\n  \\item b\n\\end{enumerate}");
    const table = open("", 0);
    insertTemplate(table.view, table.place, tableTemplate(3, 2, "Cap", "Col"));
    expect(table.text()).toContain("\\begin{tabular}{ll}");
    expect(table.text().match(/\\\\$/gm)).toHaveLength(3);
    expect(selected(table.view)).toBe("Cap");
    const link = open("site", 0, 4);
    insertLink(link.view, link.place, "Text");
    expect(link.text()).toBe("\\href{https://}{site}");
    expect(selected(link.view)).toBe("https://");
  });

  it("puts symbols into dollars only outside formulas", () => {
    const outside = open("a ", 2);
    insertSymbol(outside.view, outside.place, "\\alpha");
    expect(outside.text()).toBe("a $\\alpha$");
    const inside = open("$x$", 1);
    insertSymbol(inside.view, inside.place, "\\alpha");
    expect(inside.text()).toBe("$\\alpha x$");
  });

  it("changes the case of the text, not of commands", () => {
    const { view, text } = open("\\textbf{Abc}", 0, 12);
    changeCase(view, true);
    expect(text()).toBe("\\textbf{ABC}");
  });

  it("suggests colours, files and labels", () => {
    const files = {
      "main.tex": "\\definecolor{brand}{HTML}{112233}",
      "chapters/one.tex": "",
      "plot.png": "data:image/png;base64,AA==",
    };
    const source = completionSource(() => ({
      cites: [],
      labels: ["fig:a"],
      place: { file: "main.tex", files, onPatch: vi.fn() },
    }));
    const labels = (text: string) => {
      const state = EditorState.create({ doc: `${files["main.tex"]}\n${text}` });
      const result = source(new CompletionContext(state, state.doc.length, true));
      return result?.options.map((option) => option.label) ?? [];
    };
    expect(labels("\\textcolor{")).toEqual(expect.arrayContaining(["red", "brand"]));
    expect(labels("\\fcolorbox{red}{br")).toContain("brand");
    expect(labels("\\includegraphics[width=1cm]{")).toEqual(["plot.png"]);
    expect(labels("\\input{")).toEqual(["chapters/one.tex"]);
    expect(labels("\\ref{")).toEqual(["fig:a"]);
    expect(labels("\\cellc")).toContain("\\cellcolor");
  });

  it("finds the formula around the cursor", () => {
    expect(formulaAt("a $x+1$ b", 4)?.code).toBe("x+1");
    expect(formulaAt("a $x+1$ b", 8)).toBeNull();
    const align = "\n\n\\begin{align}a&=b\\label{q}\\end{align}";
    expect(formulaAt(align, 20)?.code).toBe("\\begin{aligned}a&=b\\end{aligned}");
  });

  it("finds symbols by name, meaning and sign", () => {
    const first = (query: string) => findSymbols(query)[0]?.command;
    expect(first("alpha")).toBe("\\alpha");
    expect(first("unendlich")).toBe("\\infty");
    expect(first("∈")).toBe("\\in");
    expect(SYMBOL_GROUPS.every((group) => group.symbols.length > 30)).toBe(true);
  });

  it("falls back to the defaults for damaged settings", () => {
    expect(readSettings("{")).toEqual(readSettings(null));
    const read = readSettings('{"fontSize":99,"keys":"vim","wrap":false,"check":"x"}');
    expect(read).toMatchObject({ fontSize: 13, keys: "vim", wrap: false, check: true });
  });
});
