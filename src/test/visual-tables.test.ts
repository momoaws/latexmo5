import { describe, expect, it } from "vitest";
import { escapeLatex, htmlToLatex } from "../services/html-to-latex";
import {
  alignColumns, deleteColumns, deleteRows, insertColumn, insertRow, mergeCells, parseTable, setBorders,
  setCells, splitCell, writeTable, type Table,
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
    expect(parseTable("\\begin{tabular}{l}\\begin{tabular}{l}a\\end{tabular}\\end{tabular}")).toBeNull();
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
    expect(alignColumns(read(), 0, 1, "r").columns).toEqual(["r", "r", "p{3cm}"]);
    const framed = writeTable(setBorders(read(), "all"));
    expect(framed).toContain("{|l|c|p{3cm}|}");
    expect(framed.match(/\\hline/g)).toHaveLength(3);
    expect(writeTable(mergeCells(read(), 0, 0, 1))).toContain("\\multicolumn{2}{c}{A B} & C");
    expect(splitCell(read(), 1, 2).rows[1]?.cells).toHaveLength(3);
    const pasted = setCells(read(), 1, 2, [["x", "y"], ["z", "w"]]);
    expect([pasted.rows.length, pasted.columns.length]).toEqual([3, 4]);
    expect(pasted.rows[2]?.cells.map((cell) => cell.text)).toEqual(["", "", "z", "w"]);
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
