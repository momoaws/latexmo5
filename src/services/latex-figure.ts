import { readGroup, readOptional } from "./compiler";
import type { VisualDocument } from "./visual-parse";

type Span = { from: number; to: number };
export type Change = Span & { insert: string };
export type ImageCommand = Span & { path: string; options: string };
/** One of several pictures side by side: a subfigure, a minipage or \subfloat with one picture. */
export type Part = Span & {
  image: ImageCommand;
  /** The width of the environment; without one the picture's own width counts. */
  width: Span | null;
  caption: Span | null;
  label: Span | null;
};
/** Pictures side by side from the first to the last; `breaks` are the parts that begin a new row. */
export type Group = Span & { parts: Part[]; breaks: number[] };
export type Align = "left" | "center" | "right" | "wrap-left" | "wrap-right";
/** A picture with everything around it that decides how it looks. */
export type Figure = {
  image: ImageCommand;
  /** The environment that places it: a float, one the text runs around, or only an alignment. */
  holder: (Span & { kind: "float" | "wrap" | "align"; name: string; inner: Span; width: Span | null; side: Span | null }) | null;
  part: { group: Group; index: number } | null;
  /** Its width as a share of the text; null when it is given in another way. */
  share: number | null;
  align: Align;
  /** Nothing else stands in its line, so it can be aligned. */
  alone: boolean;
  caption: Span | null;
  label: Span | null;
};

const FLOAT = /^(figure|SCfigure|sidewaysfigure)\*?$/;
const ALIGN: Record<string, Align> = { center: "center", flushleft: "left", flushright: "right" };
const ALIGN_COMMAND = /\\(centering|raggedright|raggedleft)(?![a-zA-Z])/;
const COMMANDS: Record<string, Align> = { centering: "center", raggedright: "left", raggedleft: "right" };
const RELATIVE = /^\s*([\d.]*)\s*\\(text|line|column)width\s*$/;
/** The usual width of the text in LaTeX's own classes, to judge a width in centimetres by. */
const TEXT_POINTS = 345;
const POINTS: Record<string, number> = { pt: 1, bp: 1.00375, mm: 2.845, cm: 28.45, in: 72.27 };

/** A length as a share of the text's width, as far as it can be told. */
export function shareOf(length: string): number | null {
  const relative = RELATIVE.exec(length);
  if (relative) return relative[1] ? Number(relative[1]) || null : 1;
  const absolute = /^\s*([\d.]+)\s*(pt|bp|mm|cm|in)\s*$/.exec(length);
  return absolute ? (Number(absolute[1]) * (POINTS[absolute[2] ?? ""] ?? 1)) / TEXT_POINTS || null : null;
}

/** The options of \includegraphics, split at commas outside of braces. */
const optionsOf = (options: string): string[] =>
  options
    .split(/,(?![^{]*\})/)
    .map((option) => option.trim())
    .filter(Boolean);
const valueOf = (options: string, name: string): string | undefined =>
  optionsOf(options)
    .find((option) => new RegExp(`^${name}\\s*=`).test(option))
    ?.replace(/^[^=]*=\s*/, "");
/** The width of a picture within the place it stands in. */
export const imageShare = (options: string): number | null => shareOf(valueOf(options, "width") ?? "");

const round = (share: number) => String(Math.round(share * 100) / 100);
const widthText = (share: number, unit = "text") => `${share === 1 ? "" : round(share)}\\${unit}width`;

function readImage(text: string, from: number): ImageCommand | null {
  if (!text.startsWith("\\includegraphics", from)) return null;
  let at = from + 16;
  if (text[at] === "*") at++;
  const options = readOptional(text, at);
  const path = readGroup(text, options ? options.end : at);
  return path?.content.trim() ? { from, to: path.end, path: path.content.trim(), options: options?.content ?? "" } : null;
}

const group = (text: string, at: number): (Span & { end: number }) | null => {
  const found = readGroup(text, at);
  return found && { from: found.start, to: found.end - 1, end: found.end };
};

/** \caption{…} or \label{…} at a place: the text between the braces and where the command ends. */
function readText(text: string, command: string, at: number): (Span & { end: number }) | null {
  if (!text.startsWith(command, at) || /[a-zA-Z]/.test(text[at + command.length] ?? "")) return null;
  let from = at + command.length;
  if (text[from] === "*") from++;
  return group(text, readOptional(text, from)?.end ?? from);
}

const SPACE = /^(?:\s+|%[^\n]*(?:\n|$)|~|\\(?:hfill|hfil|quad|qquad|centering|noindent|smallskip|medskip|bigskip)(?![a-zA-Z])|\\[,;: ]|\\\\(?:\[[^\]]*\])?|\\(?:hspace|vspace)\*?\s*\{[^}]*\})/;
const skipSpaces = (text: string, at: number, to: number): number => {
  for (let match = SPACE.exec(text.slice(at, to)); match; match = SPACE.exec(text.slice(at, to))) at += match[0].length;
  return at;
};

/** What a subfigure holds, when that is one picture with its caption and label and nothing else. */
function readInside(text: string, from: number, to: number): Pick<Part, "image" | "caption" | "label"> | null {
  let image: ImageCommand | null = null;
  let caption: Span | null = null;
  let label: Span | null = null;
  for (let at = skipSpaces(text, from, to); at < to; at = skipSpaces(text, at, to)) {
    const picture = readImage(text, at);
    const words = readText(text, "\\caption", at);
    const name = readText(text, "\\label", at);
    if (picture && !image) {
      image = picture;
      at = picture.to;
    } else if (words && !caption) {
      caption = { from: words.from, to: words.to };
      at = words.end;
    } else if (name && !label) {
      label = { from: name.from, to: name.to };
      at = name.end;
    } else return null;
  }
  return image && { image, caption, label };
}

function readPart(text: string, from: number, stop: number): Part | null {
  const env = /^\\begin\{(subfigure|minipage)\}/.exec(text.slice(from, from + 30));
  if (env) {
    let at = from + env[0].length;
    for (let option = readOptional(text, at); option; option = readOptional(text, at)) at = option.end;
    const width = group(text, at);
    const close = `\\end{${env[1]}}`;
    const end = text.indexOf(close, at);
    if (!width || end < 0 || end > stop) return null;
    const inside = readInside(text, width.end, end);
    return inside && { ...inside, from, to: end + close.length, width: { from: width.from, to: width.to } };
  }
  const float = /^\\(?:subfloat|subfigure)(?=\s*[[{])/.exec(text.slice(from, from + 20));
  if (float) {
    const words = readOptional(text, from + float[0].length);
    const body = group(text, words ? words.end : from + float[0].length);
    const inside = body && readInside(text, body.from, body.to);
    if (!body || !inside) return null;
    const start = words ? words.end - 1 - words.content.length : 0;
    // \subfloat keeps its label inside of the caption, where it may not be typed over.
    const caption = words && !/\\label/.test(words.content) ? { from: start, to: words.end - 1 } : inside.caption;
    return { ...inside, caption, from, to: body.end, width: null };
  }
  const image = readImage(text, from);
  return image && { image, from, to: image.to, width: null, caption: null, label: null };
}

/** The pictures side by side in a figure, or null when it holds fewer than two or more than pictures. */
export function readFigureGroup(text: string, from: number, to: number): Group | null {
  const first = /\\begin\{(?:subfigure|minipage)\}|\\subfloat(?![a-zA-Z])|\\subfigure(?=\s*[[{])|\\includegraphics/.exec(
    text.slice(from, to),
  );
  if (!first) return null;
  const parts: Part[] = [];
  const breaks: number[] = [];
  let at = from + first.index;
  for (let part = readPart(text, at, to); part; part = readPart(text, at, to)) {
    const between = text.slice(parts.at(-1)?.to ?? at, part.from);
    if (parts.length && /\\\\|\n[ \t]*(?:%[^\n]*)?\n/.test(between)) breaks.push(parts.length);
    parts.push(part);
    at = skipSpaces(text, part.to, to);
  }
  const last = parts.at(-1);
  const start = parts[0]?.from;
  // A picture behind them that could not be read would be left out of the row it belongs to.
  if (!last || start === undefined || parts.length < 2 || /\\includegraphics|\\begin\{/.test(text.slice(last.to, to))) return null;
  return { from: start, to: last.to, parts, breaks };
}

/** How a figure environment places what it holds, for its lines on the page. */
export function placeOf(text: string, env: Span & { name: string }): { align: Align; share: number | null } {
  if (ALIGN[env.name]) return { align: ALIGN[env.name] ?? "left", share: null };
  const holder = holderOf(text, env);
  // Any other environment, such as a minipage, can be aligned by a command as well.
  const inner = holder?.inner ?? { from: env.from + env.name.length + 8, to: env.to - env.name.length - 6 };
  const command = ALIGN_COMMAND.exec(outer(text, inner))?.[1];
  const inside = command ? (COMMANDS[command] ?? "left") : "left";
  if (holder?.kind !== "wrap") return { align: inside, share: null };
  const side = text.slice(holder.side?.from, holder.side?.to).trim();
  return {
    align: /^[lLiI]/.test(side) ? "wrap-left" : "wrap-right",
    share: holder.width && shareOf(text.slice(holder.width.from, holder.width.to)),
  };
}

/** The text of an environment without what stands in environments inside it; positions stay. */
const outer = (text: string, inner: Span): string => {
  const part = text.slice(inner.from, inner.to);
  return part.replace(/\\begin\{(subfigure|minipage|tabular|tikzpicture)\}[\s\S]*?\\end\{\1\}/g, (whole) => " ".repeat(whole.length));
};

function holderOf(text: string, env: Span & { name: string }): Figure["holder"] {
  const start = env.from + env.name.length + 8;
  const end = env.to - env.name.length - 6;
  const base = { from: env.from, to: env.to, name: env.name, width: null, side: null };
  if (ALIGN[env.name]) return { ...base, kind: "align", inner: { from: start, to: end } };
  if (FLOAT.test(env.name)) {
    const option = readOptional(text, start);
    return { ...base, kind: "float", inner: { from: option ? option.end : start, to: end } };
  }
  if (env.name !== "wrapfigure") return null;
  const lines = readOptional(text, start);
  const side = group(text, lines ? lines.end : start);
  const over = side && readOptional(text, side.end);
  const width = side && group(text, over ? over.end : side.end);
  if (!side || !width) return null;
  return {
    ...base,
    kind: "wrap",
    side: { from: side.from, to: side.to },
    width: { from: width.from, to: width.to },
    inner: { from: width.end, to: end },
  };
}

/** The picture whose command starts at a place. */
export function figureAt(text: string, document: VisualDocument, at: number): Figure | null {
  let image: ImageCommand | null = null;
  let part: Figure["part"] = null;
  for (const node of document.nodes) {
    if (node.kind === "image" && node.from === at) image = node;
    if (node.kind !== "pictures" || node.from > at || node.to < at) continue;
    const index = node.group.parts.findIndex((item) => item.image.from === at);
    if (index < 0) continue;
    part = { group: node.group, index };
    image = node.group.parts[index]?.image ?? null;
  }
  if (!image) return null;
  const env = document.environments
    .filter((item) => item.from < at && item.to > at)
    .sort((a, b) => a.to - a.from - (b.to - b.from))
    .find((item) => FLOAT.test(item.name) || item.name === "wrapfigure" || ALIGN[item.name]);
  const holder = env ? holderOf(text, env) : null;
  const own = imageShare(image.options);
  const start = text.lastIndexOf("\n", image.from - 1) + 1;
  const stop = text.indexOf("\n", image.to);
  const alone =
    !text.slice(start, image.from).trim() && !text.slice(image.to, stop < 0 ? text.length : stop).replace(/%.*/, "").trim();
  const base = { image, holder, part, alone };
  if (part) {
    const mine = part.group.parts[part.index];
    const width = mine?.width;
    return {
      ...base,
      share: width ? shareOf(text.slice(width.from, width.to)) : own,
      align: "center",
      caption: mine?.caption ?? null,
      label: mine?.label ?? null,
    };
  }
  if (!holder) return { ...base, share: own, align: "left", caption: null, label: null };
  const around = outer(text, holder.inner);
  const words = /\\caption(?![a-zA-Z])/.exec(around);
  const name = /\\label(?=\s*\{)/.exec(around);
  const caption = words && readText(text, "\\caption", holder.inner.from + words.index);
  const label = name && readText(text, "\\label", holder.inner.from + name.index);
  const place = placeOf(text, holder);
  return {
    ...base,
    share: place.share ?? own,
    align: holder.kind === "align" ? (ALIGN[holder.name] ?? "left") : place.align,
    caption: caption && { from: caption.from, to: caption.to },
    label: label && { from: label.from, to: label.to },
  };
}

/** \includegraphics with another width; a height would distort it and a scale would compete with it. */
function resized(image: ImageCommand, width: string): Change {
  const keeps = optionsOf(image.options).some((option) => /^keepaspectratio(?!\s*=\s*false)/.test(option));
  const rest = optionsOf(image.options).filter(
    (option) => !/^(width|scale)\s*=/.test(option) && (keeps || !/^(height|totalheight)\s*=/.test(option)),
  );
  return {
    from: image.from,
    to: image.to,
    insert: `\\includegraphics[${[`width=${width}`, ...rest].join(",")}]{${image.path}}`,
  };
}

const fills = (image: ImageCommand) => /\\(?:line|text|column)width/.test(valueOf(image.options, "width") ?? "");

export function setShare(text: string, figure: Figure, share: number): Change[] {
  const { image, holder, part } = figure;
  const own = /\\(line|column)width/.exec(valueOf(image.options, "width") ?? "")?.[1];
  const frame = part ? part.group.parts[part.index]?.width : holder?.kind === "wrap" ? holder.width : null;
  if (!frame) return [resized(image, widthText(share, own))];
  const unit = /\\(line|column)width/.exec(text.slice(frame.from, frame.to))?.[1];
  const change = { from: frame.from, to: frame.to, insert: widthText(share, unit) };
  // In a wrapped figure \textwidth is still the whole page; in a subfigure it is the part's own.
  const follows = part ? fills(image) : own === "line";
  return follows ? [change] : [change, resized(image, "\\linewidth")];
}

export const setPath = (figure: Figure, path: string): Change[] => {
  const { image } = figure;
  return [{ from: image.to - 1 - image.path.length, to: image.to - 1, insert: path }];
};

const indentOf = (text: string, at: number): string =>
  /^[ \t]*/.exec(text.slice(text.lastIndexOf("\n", at - 1) + 1, at))?.[0] ?? "";

/** Whether a picture can be placed this way without tearing apart what stands around it. */
export function canAlign(figure: Figure, align: Align): boolean {
  const { holder, part, alone } = figure;
  if (!align.startsWith("wrap")) return holder !== null || alone;
  return !part && (holder?.kind === "wrap" || holder?.name === "figure");
}

export function setAlign(text: string, figure: Figure, align: Align): Change[] {
  const { image, holder } = figure;
  if (align === figure.align && !figure.part) return [];
  const wraps = align.startsWith("wrap");
  if (!holder) {
    if (align === "left" || wraps) return [];
    const name = align === "center" ? "center" : "flushright";
    const indent = indentOf(text, image.from);
    return [
      { from: image.from, to: image.from, insert: `\\begin{${name}}\n${indent}  ` },
      { from: image.to, to: image.to, insert: `\n${indent}\\end{${name}}` },
    ];
  }
  const begin = { from: holder.from, to: holder.inner.from };
  const end = { from: holder.inner.to, to: holder.to };
  if (holder.kind === "align") {
    const name = { left: "flushleft", center: "center", right: "flushright" }[align as "left" | "center" | "right"];
    return name ? [{ ...begin, insert: `\\begin{${name}}` }, { ...end, insert: `\\end{${name}}` }] : [];
  }
  if (wraps && holder.side && holder.width) {
    const large = /^[A-Z]/.test(text.slice(holder.side.from, holder.side.to).trim());
    const side = align === "wrap-left" ? "l" : "r";
    return [{ ...holder.side, insert: large ? side.toUpperCase() : side }];
  }
  if (wraps) {
    // Text beside a picture needs room to run in.
    const share = Math.min(0.5, figure.share ?? 0.4);
    return [
      { ...begin, insert: `\\begin{wrapfigure}{${align === "wrap-left" ? "l" : "r"}}{${widthText(share)}}` },
      resized(image, "\\linewidth"),
      { ...end, insert: "\\end{wrapfigure}" },
    ];
  }
  const found = ALIGN_COMMAND.exec(outer(text, holder.inner));
  const command = { left: "\\raggedright", center: "\\centering", right: "\\raggedleft" }[align as "left" | "center" | "right"];
  const at = holder.inner.from + (found?.index ?? 0);
  const place = found
    ? { from: at, to: at + found[0].length, insert: command }
    : { from: at, to: at, insert: `\n${indentOf(text, holder.from)}  ${command}` };
  if (holder.kind !== "wrap") return [place];
  return [
    { ...begin, insert: "\\begin{figure}[htbp]" },
    place,
    resized(image, widthText(figure.share ?? 0.5)),
    { ...end, insert: "\\end{figure}" },
  ];
}

const nameOf = (path: string) => (path.split("/").pop() ?? path).replace(/\.[^.]+$/, "").replace(/[^\w-]+/g, "-");
/** A label nobody else in the text uses yet. */
function freeLabel(text: string, path: string): string {
  const base = `fig:${nameOf(path)}`;
  let label = base;
  for (let count = 2; text.includes(`{${label}}`); count++) label = `${base}-${count}`;
  return label;
}

/** Writes a caption; an empty one is put in where there was none. */
export function setCaption(text: string, figure: Figure, caption: string): Change[] {
  const { image, holder, part, label } = figure;
  if (figure.caption) return [{ ...figure.caption, insert: caption }];
  const indent = indentOf(text, image.from);
  const mine = part?.group.parts[part.index];
  if (part && !mine?.width) return [];
  if (!part && (!holder || holder.kind === "align")) {
    const whole = holder ?? image;
    const edge = indentOf(text, whole.from);
    const body = [
      "\\begin{figure}[htbp]",
      `  ${{ left: "\\raggedright", right: "\\raggedleft" }[figure.align as "left" | "right"] ?? "\\centering"}`,
      `  ${text.slice(image.from, image.to)}`,
      `  \\caption{${caption}}`,
      `  \\label{${freeLabel(text, image.path)}}`,
      "\\end{figure}",
    ];
    return [{ from: whole.from, to: whole.to, insert: body.join(`\n${edge}`) }];
  }
  const name = label ? "" : `\n${indent}\\label{${freeLabel(text, image.path)}}`;
  return [{ from: image.to, to: image.to, insert: `\n${indent}\\caption{${caption}}${name}` }];
}

const SHARES: Record<number, number> = { 1: 0.8, 2: 0.48, 3: 0.32, 4: 0.24 };
/** How many of a number of pictures go into one row. */
export const columnsFor = (count: number): number => (count <= 3 ? count : count === 4 ? 2 : 3);

const subfigure = (text: string, path: string, share: number, indent: string, caption = "") =>
  [
    `\\begin{subfigure}[b]{${widthText(share)}}`,
    "  \\centering",
    `  \\includegraphics[width=\\linewidth]{${path}}`,
    `  \\caption{${caption}}`,
    `  \\label{${freeLabel(text, path)}}`,
    "\\end{subfigure}",
  ].join(`\n${indent}`);

/** The parts of a group written anew in rows of `columns`, each as wide as the row allows. */
function arrange(text: string, parts: Array<{ source: string; width: Span | null; from: number }>, columns: number, indent: string): string {
  const share = SHARES[columns] ?? 0.24;
  return parts
    .map(({ source, width, from }, index) => {
      const sized = width
        ? `${source.slice(0, width.from - from)}${widthText(share)}${source.slice(width.to - from)}`
        : source;
      if (index === parts.length - 1) return sized;
      return `${sized}${(index + 1) % columns ? "\\hfill" : `\n\n${indent}\\medskip`}\n${indent}`;
    })
    .join("");
}

const partsOf = (text: string, group: Group) =>
  group.parts.map((part) => ({ source: text.slice(part.from, part.to), width: part.width, from: part.from }));

/** Whether another picture can stand beside this one. */
export const canJoin = (figure: Figure): boolean =>
  figure.part ? figure.part.group.parts.every((part) => part.width) : figure.holder?.kind === "float" && figure.alone;

/** Puts another picture beside this one, as subfigures (a), (b) … in one figure. */
export function addBeside(text: string, figure: Figure, path: string): Change[] {
  const { image, part } = figure;
  if (!canJoin(figure)) return [];
  if (!part) {
    const indent = indentOf(text, image.from);
    const first = subfigure(text, image.path, 0.48, indent);
    return [{ from: image.from, to: image.to, insert: `${first}\\hfill\n${indent}${subfigure(text + first, path, 0.48, indent)}` }];
  }
  const { group } = part;
  const indent = indentOf(text, group.from);
  const parts = partsOf(text, group);
  const added = subfigure(text, path, 0.48, indent);
  const from = added.indexOf("[b]{") + 4;
  parts.splice(part.index + 1, 0, { source: added, width: { from, to: added.indexOf("}", from) }, from: 0 });
  return [{ from: group.from, to: group.to, insert: arrange(text, parts, columnsFor(parts.length), indent) }];
}

export function setColumns(text: string, group: Group, columns: number): Change[] {
  return [{ from: group.from, to: group.to, insert: arrange(text, partsOf(text, group), columns, indentOf(text, group.from)) }];
}

/** Exchanges a part with the one before or behind it. */
export function movePart(text: string, group: Group, index: number, step: -1 | 1): Change[] {
  const one = group.parts[index];
  const other = group.parts[index + step];
  if (!one || !other) return [];
  return [
    { from: one.from, to: one.to, insert: text.slice(other.from, other.to) },
    { from: other.from, to: other.to, insert: text.slice(one.from, one.to) },
  ].sort((a, b) => a.from - b.from);
}

/** Takes a picture out, with the figure around it when it was the only one. */
export function removeFigure(text: string, figure: Figure): Change[] {
  const { part, image, holder } = figure;
  if (part) {
    const { parts } = part.group;
    const mine = parts[part.index];
    const next = parts[part.index + 1];
    const before = parts[part.index - 1];
    if (!mine) return [];
    // What separated it from its neighbour goes with it.
    if (next) return [{ from: mine.from, to: next.from, insert: "" }];
    return [{ from: before ? before.to : mine.from, to: mine.to, insert: "" }];
  }
  const { from, to } = holder ?? image;
  const line = !text.slice(text.lastIndexOf("\n", from - 1) + 1, from).trim() && text[to] === "\n";
  return [{ from, to: line ? to + 1 : to, insert: "" }];
}
