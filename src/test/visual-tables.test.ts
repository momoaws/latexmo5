import { describe, expect, it } from "vitest";
import { compileProject } from "../services/compiler";
import { escapeLatex, htmlToLatex } from "../services/html-to-latex";
import {
  alignCells, alignOf, areasOf, colorCells, complete, deleteColumns, deleteRows, insertColumn, insertRow, mergeCells,
  parseTable, setBorders, setCells, setWidth, splitCell, styleCells, widthOf, writeTable, type Box, type Table,
} from "../services/latex-table";

const SOURCE = `\\begin{tabular}{lc|p{3cm}}
  \\toprule
  A & B & C \\\\
  \\midrule
  1 & \\multicolumn{2}{c}{breit $a \\& b$} \\\\
  \\bottomrule
\\end{tabular}`;
const read = (source = SOURCE): Table => {
  const table = parseTable(source);
  if (!table) throw new Error("not read");
  return table;
};

const box = (top: number, left: number, bottom: number, right: number): Box => ({ top, bottom, left, right });
const MERGED = `\\begin{tabular}{|l|c|c|}
  \\hline
  \\multirow{2}{*}{Land} & \\multicolumn{2}{c|}{Jahr} \\\\
  \\cline{2-3}
   & 1 & 2 \\\\
  \\hline
  \\rowcolor{gray!20} DE & \\cellcolor[HTML]{FFEECC}a & \\textbf{b} \\\\
  \\hline
\\end{tabular}`;

describe("editing LaTeX tables", () => {
  it("reads and writes a table without changing it", () => {
    const table = read();
    expect(table.columns).toEqual(["l", "c", "p{3cm}"]);
    expect(table.between).toEqual(["", "", "|", ""]);
    expect(writeTable(table)).toBe(SOURCE);
    for (const row of table.rows) for (const cell of row.cells) expect(SOURCE.slice(cell.from, cell.to)).toBe(cell.text);
    expect(read("\\begin{tabular}{*{3}{c}}a&b&c\\end{tabular}").columns).toEqual(["c", "c", "c"]);
    expect(read("\\begin{tabularx}{\\textwidth}{@{}lX@{}}a & b\\end{tabularx}").between).toEqual(["@{}", "", "@{}"]);
  });

  it("leaves tables alone that hold more than cells", () => {
    expect(parseTable("\\begin{tabular}{l}a % Notiz\n\\end{tabular}")).toBeNull();
    expect(parseTable("\\begin{tabular}{l}\n% a \\\\\na\\end{tabular}")).toBeNull();
    expect(parseTable("\\begin{tabular}{l}a & b\\end{tabular}")).toBeNull();
  });

  it("adds and removes rows and columns", () => {
    expect(writeTable(insertRow(read(), 2))).toContain("\\\\\n   &  &  \\\\\n  \\bottomrule");
    expect(insertRow(read(), 0).rows.map((row) => row.rules)).toEqual([["\\toprule"], [], ["\\midrule"]]);
    expect(deleteRows(read(), 0, 0)?.rows[0]?.rules).toEqual(["\\toprule"]);
    expect(deleteRows(read(), 0, 1)).toBeNull();
    const wider = insertColumn(read(), 2);
    expect(wider.columns).toEqual(["l", "c", "l", "p{3cm}"]);
    expect(wider.rows[1]?.cells.map((cell) => cell.span)).toEqual([1, 3]);
    const slimmer = deleteColumns(read(), 2, 2);
    expect(slimmer?.columns).toEqual(["l", "c"]);
    expect(slimmer?.rows[1]?.cells.map((cell) => cell.span)).toEqual([1, 1]);
    expect(parseTable(writeTable(wider))).not.toBeNull();
  });

  it("aligns, frames, merges, splits and pastes", () => {
    expect(alignCells(read(), box(0, 0, 0, 1), "r").columns).toEqual(["r", "r", "p{3cm}"]);
    const framed = writeTable(setBorders(read(), "all"));
    expect(framed).toContain("{|l|c|p{3cm}|}");
    expect(framed.match(/\\hline/g)).toHaveLength(3);
    expect(writeTable(mergeCells(read(), box(0, 0, 0, 1)))).toContain("\\multicolumn{2}{c}{A B} & C");
    expect(splitCell(read(), 1, 2).rows[1]?.cells).toHaveLength(3);
    const pasted = setCells(read(), 1, 2, [["x", "y"], ["z", "w"]]);
    expect([pasted.rows.length, pasted.columns.length]).toEqual([3, 4]);
    expect(pasted.rows[2]?.cells.map((cell) => cell.text)).toEqual(["", "", "z", "w"]);
  });
});

describe("merged, coloured and long tables", () => {
  it("reads merged rows and colours and writes them unchanged", () => {
    const table = read(MERGED);
    expect(writeTable(table)).toBe(MERGED);
    for (const row of table.rows) for (const cell of row.cells) expect(MERGED.slice(cell.from, cell.to)).toBe(cell.text);
    const areas = areasOf(table);
    expect(areas[1]?.[0]).toMatchObject({ top: 0, bottom: 1, left: 0, right: 0 });
    expect(areas[1]?.[0]?.cell.text).toBe("Land");
    expect(table.rows[2]).toMatchObject({ color: "{gray!20}", cells: [{ text: "DE" }, { color: "[HTML]{FFEECC}", text: "a" }, {}] });
  });

  it("keeps the text of a row that a merged cell would cover", () => {
    const table = read("\\begin{tabular}{l}\\multirow{3}{*}{x} \\\\ \\\\ voll \\end{tabular}");
    expect(areasOf(table)[0]?.[0]).toMatchObject({ top: 0, bottom: 1 });
    expect(areasOf(table)[2]?.[0]?.cell.text).toBe("voll");
  });

  it("merges a box, leads the lines around it and splits it again", () => {
    const plain = setBorders(read("\\begin{tabular}{lll}a & b & c \\\\ d & e & f \\\\ g & h & i\\end{tabular}"), "all");
    const merged = mergeCells(plain, box(0, 0, 1, 1));
    const written = writeTable(merged);
    expect(written).toContain("\\multicolumn{2}{|c|}{\\multirow{2}{*}{a b d e}} & c \\\\\n  \\cline{3-3}\n  \\multicolumn{2}{|c|}{} & f");
    expect(areasOf(read(written))[1]?.[1]).toMatchObject({ top: 0, bottom: 1, left: 0, right: 1 });
    const split = splitCell(read(written), 1, 1);
    expect(split.rows.map((row) => row.cells.length)).toEqual([3, 3, 3]);
    expect(split.rows.map((row) => row.rules)).toEqual([["\\hline"], ["\\hline"], ["\\hline"]]);
  });

  it("keeps merged rows whole when rows come and go", () => {
    const grown = insertRow(read(MERGED), 1);
    expect(grown.rows[0]?.cells[0]?.multi?.rows).toBe(3);
    expect(areasOf(grown)[2]?.[0]?.top).toBe(0);
    const less = deleteRows(grown, 0, 0);
    expect(less?.rows[0]?.cells[0]).toMatchObject({ text: "Land", multi: { rows: 2 } });
    expect(deleteRows(read(MERGED), 0, 0)?.rows[0]?.cells[0]).toEqual(expect.objectContaining({ text: "Land" }));
    expect(deleteRows(read(MERGED), 0, 0)?.rows[0]?.cells[0]?.multi).toBeUndefined();
  });

  it("puts the text of coloured merged rows into the last one", () => {
    const colored = colorCells(read(MERGED), box(0, 0, 1, 0), "red!15");
    expect(colored.rows[0]?.cells[0]).toMatchObject({ text: "", color: "{red!15}" });
    expect(colored.rows[1]?.cells[0]).toMatchObject({ text: "Land", multi: { rows: -2 }, color: "{red!15}" });
    expect(areasOf(colored)[0]?.[0]).toMatchObject({ top: 0, bottom: 1, row: 1 });
    expect(writeTable(colored)).toContain("\\cellcolor{red!15}\\multirow{-2}{*}{Land}");
    const cleared = colorCells(read(MERGED), box(2, 0, 2, 0), null);
    expect(cleared.rows[2]?.cells.map((cell) => cell.color)).toEqual([undefined, "[HTML]{FFEECC}", "{gray!20}"]);
    expect(cleared.rows[2]?.color).toBeUndefined();
  });

  it("styles cells and takes the style off again", () => {
    const bold = styleCells(read(MERGED), box(2, 0, 2, 2), "textbf");
    expect(bold.rows[2]?.cells.map((cell) => cell.text)).toEqual(["\\textbf{DE}", "\\textbf{a}", "\\textbf{b}"]);
    expect(styleCells(bold, box(2, 0, 2, 2), "textbf").rows[2]?.cells.map((cell) => cell.text)).toEqual(["DE", "a", "b"]);
  });

  it("gives columns a width that survives aligning", () => {
    const wide = setWidth(read(MERGED), 1, 1, 0.3);
    expect(wide.columns[1]).toBe(">{\\centering\\arraybackslash}p{0.3\\textwidth}");
    expect([alignOf(wide.columns[1] ?? ""), widthOf(wide.columns[1] ?? "")]).toEqual(["c", 0.3]);
    expect(alignCells(wide, box(0, 1, 2, 1), "l").columns[1]).toBe("p{0.3\\textwidth}");
    expect(setWidth(wide, 1, 1, null).columns[1]).toBe("c");
    expect(alignCells(read("\\begin{tabularx}{5cm}{>{\\bfseries}lX}a&b\\end{tabularx}"), box(0, 0, 0, 1), "r").columns).toEqual([
      ">{\\bfseries}r",
      ">{\\raggedleft\\arraybackslash}X",
    ]);
  });

  it("aligns a merged cell without its columns", () => {
    const table = alignCells(read(MERGED), box(0, 1, 0, 2), "r");
    expect(table.columns).toEqual(["l", "c", "c"]);
    expect(table.rows[0]?.cells[1]?.spec).toBe("r|");
  });

  it("keeps comments, captions and repeated heads of a longtable", () => {
    const long = `\\begin{longtable}{ll}
  \\caption{Werte}\\label{tab:w} \\\\
  \\toprule
  A & B \\\\
  \\midrule
  \\endfirsthead
  A & B \\\\
  \\endhead
  % die Daten
  1 & 2 \\\\
  \\bottomrule
\\end{longtable}`;
    const table = read(long);
    expect(writeTable(table)).toBe(long);
    expect(table.rows).toHaveLength(3);
    for (const borders of ["all", "none", "booktabs"] as const) {
      const written = writeTable(setBorders(table, borders));
      for (const mark of ["\\caption{Werte}", "\\endfirsthead", "\\endhead", "% die Daten"]) expect(written).toContain(mark);
      expect(parseTable(written)?.rows).toHaveLength(3);
    }
    const fewer = deleteRows(table, 1, 1);
    expect(fewer && writeTable(fewer)).toContain("\\endhead");
  });

  it("shows merged rows in the draft, also those written from below", () => {
    const { body } = compileProject({
      "main.tex": "\\documentclass{article}\\begin{document}\\begin{tabular}{ll}\\multirow{2}{*}{X} & a \\\\ & b \\\\ & c \\\\ \\multirow{-2}{*}{Y} & d\\end{tabular}\\end{document}",
    });
    expect(body.match(/<td[^>]*rowspan="2">[XY]</g)).toHaveLength(2);
    expect(body.match(/<td/g)).toHaveLength(6);
  });

  it("leaves a nested table inside its cell", () => {
    const table = read("\\begin{tabular}{ll}\\begin{tabular}{l}a \\\\ b\\end{tabular} & c\\end{tabular}");
    expect(table.rows[0]?.cells.map((cell) => cell.text)).toEqual(["\\begin{tabular}{l}a \\\\ b\\end{tabular}", "c"]);
  });

  it("never loses text, whatever is done", () => {
    let table: Table = complete(read(MERGED));
    const words = ["Land", "Jahr", "DE"];
    const steps: Array<(table: Table) => Table> = [
      (now) => insertColumn(now, 1),
      (now) => mergeCells(now, box(0, 0, 1, 1)),
      (now) => colorCells(now, box(0, 0, 2, 2), "blue!12"),
      (now) => insertRow(now, 1),
      (now) => deleteRows(now, 2, 2) ?? now,
      (now) => setWidth(now, 0, 2, 0.2),
      (now) => splitCell(now, 0, 0),
      (now) => setBorders(now, "booktabs"),
    ];
    for (const step of steps) {
      table = step(table);
      const written = writeTable(table);
      for (const word of words) expect(written, step.toString()).toContain(word);
      expect(writeTable(read(written))).toBe(written);
    }
  });
});

describe("pasting formatted text", () => {
  it("escapes what LaTeX would misread", () => {
    expect(escapeLatex("50 % & 3_a {x} \\ $5")).toBe("50 \\% \\& 3\\_a \\{x\\} \\textbackslash{} \\$5");
  });

  it("converts headings, emphasis, lists, links and tables", () => {
    const latex = htmlToLatex(
      '<h1>Titel</h1><p>Ein <b>fettes </b><i>Wort</i> &amp; <a href="https://x.org/a%20b">Link</a>.</p><ul><li>eins</li><li>zwei<ol><li>innen</li></ol></li></ul><table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2 %</td></tr></table>',
    );
    expect(latex).toContain("\\section{Titel}\n\nEin \\textbf{fettes} \\textit{Wort} \\& \\href{https://x.org/a\\%20b}{Link}.");
    expect(latex).toContain("\\begin{itemize}\n  \\item eins\n  \\item zwei\n  \\begin{enumerate}\n    \\item innen\n  \\end{enumerate}\n\\end{itemize}");
    expect(latex).toContain("\\textbf{A} & \\textbf{B} \\\\\n    \\midrule\n    1 & 2 \\% \\\\");
  });

  it("understands Google Docs and Word", () => {
    expect(
      htmlToLatex(
        '<b style="font-weight:normal"><p><span style="font-weight:400">Normal </span><span style="font-weight:700">fett</span></p><p><span style="font-style:italic">schräg</span></p></b>',
      ),
    ).toBe("Normal \\textbf{fett}\n\n\\textit{schräg}");
    expect(htmlToLatex("<span>nur Text</span>")).toBeNull();
  });
});
