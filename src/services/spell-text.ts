/**
 * Finds the words of a LaTeX source that a reader will see: no commands, keys, formulas, code or
 * comments. Every word keeps its place in the source, so it can be marked and replaced there.
 */
export type SpellLanguage = "de" | "en";
export type SourceWord = {
  /** The word as it reads, with \"a and "a written out as ä. */
  word: string;
  from: number;
  to: number;
  /** The character right after it that can belong to it: "Vor-" in "Vor- und Nachteile", "bzw.". */
  after: "" | "-" | ".";
  /** Number of the paragraph, to recognise an abstract in the other language. */
  paragraph: number;
  /** Set where the source names the language itself; "other" for one without a dictionary. */
  language?: SpellLanguage | "other";
};

const SKIPPED_ENVIRONMENTS =
  /^(equation|align|alignat|flalign|gather|multline|eqnarray|math|displaymath|IEEEeqnarray|verbatim|Verbatim|lstlisting|minted|tikzpicture|pgfplots|axis|algorithm|algorithmic|algorithm2e|filecontents|comment|thebibliography|forest|circuitikz|CCSXML|CJK)\*?$/;
/** Commands whose arguments are keys, file names, lengths or code. */
const SKIPPED_COMMANDS =
  /^([a-zA-Z]*cite[a-zA-Z]*|[a-zA-Z]*ref|[a-zA-Z]*refrange|label|include|input|subfile|import|subimport|includegraphics|includepdf|includeonly|graphicspath|usepackage|RequirePackage|documentclass|LoadClass|url|path|bibliography|bibliographystyle|addbibresource|printbibliography|newcommand|renewcommand|providecommand|DeclareMathOperator|DeclareRobustCommand|newenvironment|renewenvironment|newtheorem|newcolumntype|newacronym|newglossaryentry|DeclareAcronym|acro|def|let|setlength|addtolength|setcounter|addtocounter|newcounter|newlength|vspace|hspace|vskip|hskip|rule|pagestyle|thispagestyle|pagenumbering|hypersetup|geometry|lstset|lstinputlisting|inputminted|tikzset|usetikzlibrary|pgfplotsset|sisetup|SI|si|qty|unit|num|numrange|qtyrange|SIrange|ce|gls[a-z]*|Gls[a-z]*|GLS[a-z]*|ac[a-z]?|Ac[a-z]?|acr[a-z]+|index|nomenclature|definecolor|colorlet|color|fontsize|fontfamily|selectfont|linespread|cline|cmidrule|crossref|orcidID|orcid|email|ead|affil|affiliation|author|institute|ensuremath|mathrm|mathbf|DeclareUnicodeCharacter|KOMAoptions|setkomafont|addtokomafont|captionsetup|theoremstyle|bibitem|hyphenation|babelhyphenation|shorthandoff|shorthandon|useshorthands|iffalse|setstretch|enlargethispage|vphantom|hphantom|phantom|raisebox|specialsetup|ccsdesc|acmConference|acmDOI|acmISBN|citestyle)$/;
/** Commands that take keys, colours or sizes before their text: \href{address}{text}. */
const FIRST_SKIPPED =
  /^(href|textcolor|colorbox|fcolorbox|parbox|makebox|framebox|resizebox|scalebox|rotatebox|multicolumn|multirow|hyperref|hyperlink|hypertarget|todo|setmainlanguage|fontspec)$/;
/** Environments that take arguments such as column types or widths. */
const ENVIRONMENT_ARGUMENTS =
  /^(tabular|tabularx|tabulary|longtable|array|minipage|wrapfigure|wraptable|subfigure|subtable|multicols|adjustbox|spacing|xltabular|tblr)\*?$/;

const LETTER = /[\p{L}\p{M}]/u;
const GERMAN = /^(n?german|germanb|n?austrian|naustrian|n?swissgerman|nswissgerman|de)$/;
const ENGLISH = /^(english|american|british|USenglish|UKenglish|usenglish|ukenglish|canadian|australian|en)$/;

export function languageOf(name: string): SpellLanguage | "other" {
  return GERMAN.test(name.trim()) ? "de" : ENGLISH.test(name.trim()) ? "en" : "other";
}

const ACCENTS: Record<string, string> = {
  '"': "\u0308",
  "'": "\u0301",
  "`": "\u0300",
  "^": "\u0302",
  "~": "\u0303",
  c: "\u0327",
  v: "\u030c",
  r: "\u030a",
  "=": "\u0304",
  ".": "\u0307",
};
const LETTER_COMMANDS: Record<string, string> = {
  ss: "ß", ae: "æ", oe: "œ", AE: "Æ", OE: "Œ", o: "ø", O: "Ø", aa: "å", AA: "Å", l: "ł", L: "Ł", i: "i",
};

/** A letter written as a command at `at`: \"a, \"{a}, \c{c}, \ss{}, or null. */
function commandLetter(text: string, at: number): { letter: string; end: number } | null {
  if (text[at] !== "\\") return null;
  const accent = /^\\(["'`^~=.]\s*|[cvr](?=\{|\s))\s*(?:\{\\?([A-Za-z])\}|\\?([A-Za-z]))/.exec(text.slice(at, at + 12));
  if (accent) {
    const letter = accent[2] ?? accent[3] ?? "";
    const mark = ACCENTS[(accent[1] ?? "").trim()] ?? "";
    return { letter: `${letter}${mark}`.normalize("NFC"), end: at + accent[0].length };
  }
  const named = /^\\(ss|ae|oe|AE|OE|aa|AA|[oOlLi])(?![A-Za-z])(\{\}|\s)?/.exec(text.slice(at, at + 6));
  if (!named) return null;
  return { letter: LETTER_COMMANDS[named[1] ?? ""] ?? "", end: at + named[0].length };
}

/** The position after a balanced group that opens at `at`; stops at an empty line if it never closes. */
function afterGroup(text: string, at: number, open: string, close: string): number {
  let depth = 0;
  for (let i = at; i < text.length; i++) {
    const char = text[i];
    if (char === "\\") i++;
    else if (char === open) depth++;
    else if (char === close && --depth === 0) return i + 1;
  }
  const gap = text.indexOf("\n\n", at);
  return gap < 0 ? text.length : gap;
}

/** Skips the arguments that follow a command; `groups` limits how many in braces. */
function afterArguments(text: string, at: number, groups = Infinity): number {
  let end = at;
  let left = groups;
  for (;;) {
    const gap = /^[ \t]*\n?[ \t]*/.exec(text.slice(end, end + 200))?.[0].length ?? 0;
    const next = text[end + gap];
    if (next === "[") end = afterGroup(text, end + gap, "[", "]");
    else if (next === "{" && left > 0) {
      end = afterGroup(text, end + gap, "{", "}");
      left--;
    } else return end;
  }
}

/** A stretch of print and its place in the source, for checks that need whole sentences (prose.ts). */
export type SourcePiece = {
  /** "break" ends a cell or line, "note" opens a footnote that reaches to `to`. */
  kind: "text" | "break" | "note";
  value: string;
  from: number;
  to: number;
  paragraph: number;
  /** Only stands for something: a formula, a citation, a name. */
  hole?: boolean;
  language?: SpellLanguage | "other";
};

/** Commands that print nothing themselves; an unknown one without braces may print a name. */
const SILENT =
  /^(centering|raggedright|raggedleft|noindent|indent|tiny|scriptsize|footnotesize|small|normalsize|large|Large|LARGE|huge|Huge|bfseries|itshape|slshape|scshape|upshape|mdseries|rmfamily|sffamily|ttfamily|normalfont|em|bf|it|sc|tt|rm|sf|clearpage|cleardoublepage|newpage|pagebreak|linebreak|nolinebreak|nopagebreak|newline|hfill|vfill|hline|toprule|midrule|bottomrule|maketitle|tableofcontents|listoffigures|listoftables|item|protect|relax|xspace|left|right|big|Big|smallskip|medskip|bigskip|appendix|frontmatter|mainmatter|backmatter|onehalfspacing|singlespacing|doublespacing|sloppy|fussy|selectfont|begingroup|endgroup|bgroup|egroup|leavevmode|par|FloatBarrier|glqq|grqq|glq|grq|quad|qquad|enspace|thinspace|space|dots|ldots|textendash|textemdash|LaTeX|TeX)$/;
/** Commands whose argument is a text of its own, not a part of the sentence around it. */
const HEADS = /^\\(chapter|part|section|subsection|subsubsection|paragraph|subparagraph|caption)\*?$/;
/** What a skipped command leaves in print, as far as a sentence needs it. */
const CITES = /cite|bibentry/i;
const PRINTS =
  /ref(range)?$|^(gls|Gls|GLS|ac|Ac|acr|SI|si|qty|unit|num|numrange|qtyrange|SIrange|ce|url|path|ensuremath|mathrm|mathbf|orcid)/;

/** With `every`, words no dictionary could judge are there as well: numbers, names, single letters. */
export function sourceWords(
  text: string,
  every = false,
  onPiece?: (piece: SourcePiece) => void,
): SourceWord[] {
  const words: SourceWord[] = [];
  const begin = /^[^%\n]*\\begin\s*\{document\}/m.exec(text);
  const bodyAt = /^[^%\n]*\\documentclass/m.test(text) && begin ? begin.index : 0;
  /** In the preamble only the title is text. */
  if (bodyAt) {
    const title = /\\(?:title|subtitle|subject)\s*(?:\[[^\]]*\])?\s*(?=\{)/g;
    const preamble = text.slice(0, bodyAt);
    for (let match = title.exec(preamble); match; match = title.exec(preamble)) {
      const line = preamble.slice(preamble.lastIndexOf("\n", match.index) + 1, match.index);
      if (/(^|[^\\])%/.test(line)) continue;
      const from = match.index + match[0].length;
      read(from, Math.min(afterGroup(text, from, "{", "}"), bodyAt));
    }
  }
  read(bodyAt, text.length);
  return words;

  function read(start: number, stop: number): void {
    let i = start;
    let paragraph = (words[words.length - 1]?.paragraph ?? 0) + 1;
    /** Languages the source has switched to, with where each ends. */
    const languages: Array<{ language: SpellLanguage | "other"; end: number }> = [];
    let selected: SpellLanguage | "other" | undefined;
    const emit = (value: string, from: number, to: number, hole = false, kind: SourcePiece["kind"] = "text") => {
      if (!onPiece) return;
      const language = languages.filter(({ end }) => from < end).pop()?.language ?? selected;
      onPiece({ kind, value, from, to, paragraph, ...(hole ? { hole } : {}), ...(language ? { language } : {}) });
    };

    while (i < stop) {
      const char = text[i] ?? "";
      if (char === "%") {
        const end = text.indexOf("\n", i);
        i = end < 0 ? stop : end + 1;
        // The break before a comment line still counts, so two comments do not join paragraphs.
        if (/^[ \t]*\n/.test(text.slice(i, i + 80))) paragraph++;
        continue;
      }
      if (char === "\n") {
        if (/^\n[ \t]*\n/.test(text.slice(i, i + 80))) paragraph++;
        else emit(" ", i, i + 1);
        i++;
        continue;
      }
      if (char === "$") {
        const mark = text[i + 1] === "$" ? "$$" : "$";
        let end = i + mark.length;
        while (end < stop && !text.startsWith(mark, end)) {
          if (mark === "$" && /^\n[ \t]*\n/.test(text.slice(end, end + 80))) break;
          end += text[end] === "\\" ? 2 : 1;
        }
        emit("X", i, Math.min(end + mark.length, stop), true);
        i = end + mark.length;
        continue;
      }
      if (char === "\\" && !commandLetter(text, i)) {
        const before = paragraph;
        const next = command(i);
        if (onPiece && (paragraph === before || HEADS.test(text.slice(i, next)))) printed(i, next);
        i = next;
        continue;
      }
      if (LETTER.test(char) || char === "\\") {
        i = word(i);
        continue;
      }
      if (/\d/.test(char)) {
        // "3D", "2nd", "10px": what hangs on a number is not a word.
        const number = /^[\d.,]*[\p{L}\d]*/u.exec(text.slice(i, i + 80))?.[0] || char;
        emit(number, i, i + number.length);
        if (every) words.push({ word: number, from: i, to: i + number.length, after: "", paragraph });
        i += number.length;
        continue;
      }
      i = sign(i);
    }

    /** Any other character: quotation marks and dashes as LaTeX prints them. */
    function sign(at: number): number {
      if (!onPiece) return at + 1;
      const two = text.slice(at, at + 2);
      if (char(at) === "{" || char(at) === "}") return at + 1;
      if (char(at) === "&") {
        emit("", at, at + 1, false, "break");
        return at + 1;
      }
      if (text.startsWith("---", at)) {
        emit("—", at, at + 3);
        return at + 3;
      }
      const pairs: Record<string, string> = {
        "--": "–", "``": "“", "''": "”", ",,": "„", '"`': "„", "\"'": "“", '"=': "-", '"-': "", '""': "", '"|': "",
      };
      const value = pairs[two];
      if (value !== undefined) {
        if (value) emit(value, at, at + 2);
        return at + 2;
      }
      emit(char(at) === "~" || char(at) === "\t" ? " " : char(at), at, at + 1);
      return at + 1;
    }
    function char(at: number): string {
      return text[at] ?? "";
    }

    /** What a command that was just passed over leaves in print. */
    function printed(from: number, to: number): void {
      const name = /^\\([a-zA-Z@]+)/.exec(text.slice(from, from + 60))?.[1];
      if (!name) {
        const symbol = char(from + 1);
        if (symbol === "(" || symbol === "[") emit("X", from, to, true);
        else if (symbol === "\\") emit("", from, to, false, "break");
        else if (/[%&_#$]/.test(symbol)) emit(symbol, from, to);
        else if (/[ ,;:\n]/.test(symbol)) emit(" ", from, to);
        return;
      }
      if (/^(footnote|footnotetext|thanks|marginpar|marginnote|sidenote|todo)$/.test(name) || HEADS.test(`\\${name}`)) {
        const open = text.indexOf("{", name === "todo" ? from : char(to) === "[" ? afterGroup(text, to, "[", "]") : to);
        // The argument is still ahead, so it can be read as a text of its own.
        if (open >= 0 && (char(to) === "[" || open - to < 3)) emit("", from, afterGroup(text, open, "{", "}"), false, "note");
        return;
      }
      if (name === "begin") emit("X", from, to, true);
      else if (/^(dots|ldots|textellipsis)$/.test(name)) emit("…", from, to);
      else if (/^(quad|qquad|enspace|thinspace|space)$/.test(name)) emit(" ", from, to);
      else if (name === "glqq") emit("„", from, to);
      else if (name === "grqq") emit("“", from, to);
      else if (name === "textendash") emit("–", from, to);
      else if (/^(newline|par|item|linebreak)$/.test(name)) emit("", from, to, false, "break");
      else if (/^(LaTeX|TeX|BibTeX)$/.test(name)) emit("LaTeX", from, to, true);
      else if (/^[a-zA-Z]*cites?[a-zA-Z]*$/.test(name) || CITES.test(name))
        // \citet and \textcite name the authors, the others stand in brackets.
        emit(/^(citet|textcite|citeauthor|Citet|Textcite)/.test(name) ? "Autor" : "[1]", from, to, true);
      else if (/^(verb|lstinline|mintinline)$/.test(name) || (PRINTS.test(name) && !FIRST_SKIPPED.test(name)))
        emit("X", from, to, true);
      else if (!SILENT.test(name) && !SKIPPED_COMMANDS.test(name) && !FIRST_SKIPPED.test(name) && char(to) !== "{")
        emit("X", from, to, true);
      else if (!SILENT.test(name) && /^\{\}/.test(text.slice(to, to + 2))) emit("X", from, to, true);
    }

    function command(at: number): number {
      const match = /^\\([a-zA-Z@]+)\*?/.exec(text.slice(at, at + 60));
      if (!match) {
        const symbol = text[at + 1];
        if (symbol === "(" || symbol === "[") {
          const end = text.indexOf(symbol === "(" ? "\\)" : "\\]", at + 2);
          return end < 0 ? at + 2 : end + 2;
        }
        return at + 2;
      }
      const name = match[1] ?? "";
      const after = at + match[0].length;
      if (name === "verb" || name === "lstinline" || name === "mintinline") {
        let from = name === "mintinline" ? afterArguments(text, after, 1) : after;
        if (text[from] === "[") from = afterGroup(text, from, "[", "]");
        if (text[from] === "{") return afterGroup(text, from, "{", "}");
        const end = text.indexOf(text[from] ?? "\n", from + 1);
        return end < 0 ? from : end + 1;
      }
      if (name === "begin") {
        const environment = /^\s*\{([^{}]*)\}/.exec(text.slice(after, after + 80));
        if (!environment) return after;
        const kind = environment[1] ?? "";
        const inside = after + environment[0].length;
        if (SKIPPED_ENVIRONMENTS.test(kind)) {
          const end = text.indexOf(`\\end{${kind}}`, inside);
          return end < 0 ? stop : end + kind.length + 6;
        }
        if (/^otherlanguage\*?$/.test(kind)) {
          const language = /^\s*(?:\[[^\]]*\])?\s*\{([^{}]*)\}/.exec(text.slice(inside, inside + 80));
          const end = text.indexOf(`\\end{${kind}}`, inside);
          paragraph++;
          languages.push({ language: languageOf(language?.[1] ?? ""), end: end < 0 ? stop : end });
          return inside + (language?.[0].length ?? 0);
        }
        paragraph++;
        return ENVIRONMENT_ARGUMENTS.test(kind) ? afterArguments(text, inside) : afterArguments(text, inside, 0);
      }
      if (name === "end") {
        paragraph++;
        return afterArguments(text, after, 1);
      }
      if (name === "selectlanguage") {
        const language = /^\s*\{([^{}]*)\}/.exec(text.slice(after, after + 60));
        if (language) selected = languageOf(language[1] ?? "");
        paragraph++;
        return after + (language?.[0].length ?? 0);
      }
      if (/^(foreignlanguage|textenglish|textgerman)$/.test(name)) {
        const language = /^\s*(?:\[[^\]]*\])?\s*\{([^{}]*)\}/.exec(text.slice(after, after + 80));
        const from = name === "foreignlanguage" ? after + (language?.[0].length ?? 0) : after;
        languages.push({
          language: name === "foreignlanguage" ? languageOf(language?.[1] ?? "") : languageOf(name.slice(4)),
          end: afterGroup(text, from, "{", "}"),
        });
        return from;
      }
      if (FIRST_SKIPPED.test(name)) return afterArguments(text, after, /^multi/.test(name) ? 2 : 1);
      if (SKIPPED_COMMANDS.test(name)) return afterArguments(text, after);
      if (/^(chapter|part|section|subsection|subsubsection|paragraph|subparagraph|caption|item)$/.test(name)) {
        paragraph++;
        // The option of these is text: the short title, or the term of a description list.
        return after;
      }
      return afterArguments(text, after, 0);
    }

    function word(at: number): number {
      const address = /^(?:https?:\/\/|www\.)[^\s{}]+|^[\w.+-]+@[\w-]+\.[\w.-]+/.exec(text.slice(at, at + 200));
      if (address) {
        emit("X", at, at + address[0].length, true);
        return at + address[0].length;
      }
      let end = at;
      let value = "";
      let digits = false;
      while (end < stop) {
        const char = text[end] ?? "";
        if (LETTER.test(char)) {
          value += char;
          end++;
          continue;
        }
        const letter = commandLetter(text, end);
        if (letter) {
          value += letter.letter;
          end = letter.end;
          continue;
        }
        if (text.startsWith("\\-", end)) {
          end += 2;
          continue;
        }
        const next = text[end + 1] ?? "";
        // babel: "a is ä inside a word, "- and "" are places to break it, "= is a hyphen.
        if (char === '"' && value && /[aouAOUs]/.test(next) && LETTER.test(text[end + 2] ?? "")) {
          value += next === "s" ? "ß" : `${next}\u0308`.normalize("NFC");
          end += 2;
          continue;
        }
        if (char === '"' && value && /["\-=|]/.test(next) && LETTER.test(text[end + 2] ?? "")) {
          if (next === "=") value += "-";
          end += 2;
          continue;
        }
        if (/\d/.test(char)) {
          digits = true;
          value += char;
          end++;
          continue;
        }
        if (/['’-]/.test(char) && (LETTER.test(next) || (next === "\\" && commandLetter(text, end + 1)))) {
          value += char === "’" ? "'" : char;
          end++;
          continue;
        }
        break;
      }
      if (end === at) return at + 1;
      emit(value.normalize("NFC"), at, end);
      const before = text[at - 1];
      const following = text[end];
      // "\textbf{W}ort" and "\gls{KI}basiert" show only a part of the word here.
      const partial = before === "}" || before === "_" || before === "^" || following === "_";
      const wanted = every
        ? !/[}_^]/.test(before ?? "")
        : value.length > 1 && !digits && !partial && !isName(value);
      if (value && wanted) {
        while (languages.length && at >= (languages[languages.length - 1]?.end ?? 0)) languages.pop();
        const language = languages[languages.length - 1]?.language ?? selected;
        words.push({
          word: value.normalize("NFC"),
          from: at,
          to: end,
          after: following === "-" && text[end + 1] !== "-" ? "-" : following === "." ? "." : "",
          paragraph,
          ...(language ? { language } : {}),
        });
      }
      return end;
    }
  }
}

/** Abbreviations and product names (DNA, GitHub, LaTeX) are not in a dictionary. */
function isName(word: string): boolean {
  return word
    .split("-")
    .every((part) => (part.length > 1 && part === part.toUpperCase()) || /\p{Ll}\p{Lu}|\p{Lu}{2}/u.test(part));
}

const plain = (source: string) => source.replace(/(^|[^\\])%.*$/gm, "$1");

/** The language the document declares, or the one its words suggest; "other" has no dictionary. */
export function documentLanguage(
  main: string,
  text = main,
  undecided: SpellLanguage = "de",
): SpellLanguage | "other" {
  const source = plain(main);
  const magic = /^%\s*!\s*TeX\s+spellcheck\s*=\s*([a-zA-Z]+)/im.exec(main)?.[1];
  if (magic) return languageOf(magic.slice(0, 2).toLowerCase());
  const polyglossia = /\\set(?:main|default)language\s*(?:\[[^\]]*\])?\s*\{([^}]*)\}/.exec(source)?.[1];
  if (polyglossia) return languageOf(polyglossia);
  const babel = /\\usepackage\s*\[([^\]]*)\]\s*\{babel\}/.exec(source);
  if (babel) {
    const options = (babel[1] ?? "").split(",").map((option) => option.trim());
    const chosen = options.find((option) => option.startsWith("main="))?.slice(5);
    if (chosen) return languageOf(chosen);
    // Without main= babel takes the last language; options such as "shorthands=off" are none.
    const last = options.filter((option) => /^[a-zA-Z]+$/.test(option)).pop();
    if (last) return languageOf(last);
  }
  if (/\\usepackage\s*(\[[^\]]*\])?\s*\{n?german\}/.test(source)) return "de";
  if (/\\documentclass\s*\[[^\]]*\bn?german\b[^\]]*\]/.test(source)) return "de";
  const count = (pattern: RegExp) => plain(text).match(pattern)?.length ?? 0;
  const german = count(/\b(der|die|das|und|ist|nicht|ein|eine|von|mit|für|werden)\b/gi);
  const english = count(/\b(the|and|of|is|to|that|with|for|are|this|by|on)\b/gi);
  if (english === german) return undecided;
  return english > german ? "en" : "de";
}

const COMMON_WORDS: Record<SpellLanguage | "other", Set<string>> = {
  de: new Set(
    "der die das den dem des und oder aber ist sind war waren wird werden wurde wurden nicht kein keine ein eine einen einem einer eines von vom mit für auf aus bei beim zu zum zur im am als auch sich wir ich sie es er dass wenn weil durch nach über unter zwischen hat haben kann können diese dieser dieses wie nur noch sowie".split(" "),
  ),
  en: new Set(
    "the and or but is are were be been has have had not no a an of from with for on at by to in as also we i it they that this these those which who when because through after over under between can may should would its their our than there such into".split(" "),
  ),
  // French, Spanish, Italian, Portuguese and Dutch, so that they are not taken for one of the two.
  other: new Set(
    "le la les et est une dans pour que qui du au aux sur avec sont el los las y en con por una del lo il di che gli per della sono non o os um uma não com het een van niet zijn voor wordt deze naar ook".split(" "),
  ),
};

/** The language a passage itself is written in, whatever the document declares; undefined when unsure. */
export function passageLanguage(text: string): SpellLanguage | undefined {
  const words = sourceWords(text, true).map((word) => word.word.toLowerCase());
  const count = (language: SpellLanguage | "other") =>
    words.filter((word) => COMMON_WORDS[language].has(word)).length;
  const german = count("de");
  const english = count("en");
  const most = Math.max(german, english);
  if (german === english || most <= count("other") || most < 2 * Math.min(german, english))
    return undefined;
  return german > english ? "de" : "en";
}
