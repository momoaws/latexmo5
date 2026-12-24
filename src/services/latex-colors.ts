/**
 * The colours of the xcolor package: its names, colour models and mixtures such as red!50!black,
 * worked out the way xcolor does, so the preview shows what the PDF will show.
 */
const list = (text: string): Record<string, string> =>
  Object.fromEntries(text.split(" ").map((item) => item.split(":") as [string, string]));

/** The 19 names xcolor knows without any option. */
export const BASE_COLORS = list(
  "red:FF0000 green:00FF00 blue:0000FF cyan:00FFFF magenta:FF00FF yellow:FFFF00 black:000000 " +
    "white:FFFFFF gray:808080 darkgray:404040 lightgray:BFBFBF brown:BF8040 lime:BFFF00 " +
    "olive:808000 orange:FF8000 pink:FFBFBF purple:BF0040 teal:008080 violet:800080",
);
/** The names behind the package options, as in dvipsnam.def and svgnam.def. The first are CMYK
 * colours; the values here are what a PDF viewer makes of them. */
export const DVIPS_NAMES = list(
  "GreenYellow:D9EA57 Yellow:FFF200 Goldenrod:FDDE2A Dandelion:FAB42C Apricot:F9AD6F " +
    "Peach:F68548 Melon:F68D6D YellowOrange:F7980F Orange:F46E2B BurntOrange:F68512 " +
    "Bittersweet:BF3F15 RedOrange:F14B2E Mahogany:A7271F Maroon:AD2231 BrickRed:B5251C " +
    "Red:ED1C24 OrangeRed:EC0E58 RubineRed:EC047E WildStrawberry:ED1466 Salmon:F57B80 " +
    "CarnationPink:F35EB7 Magenta:EC008C VioletRed:F030A2 Rhodamine:EF2EA1 Mulberry:A82596 " +
    "RedViolet:9F1465 Fuchsia:88258C Lavender:F685C8 Thistle:DA68BB Orchid:AF5CB5 " +
    "DarkOrchid:9F3F8B Purple:95329D Plum:8D198F Violet:52399C RoyalPurple:5B349A " +
    "BlueViolet:433594 Periwinkle:786DBE CadetBlue:6E6A9C CornflowerBlue:5CB4E8 " +
    "MidnightBlue:07608F NavyBlue:266BBD RoyalBlue:176FC0 Blue:2E3192 Cerulean:14A3E6 " +
    "Cyan:00ADEF ProcessBlue:0AB0F0 SkyBlue:61CBDE Turquoise:26B8CF TealBlue:23B3B3 " +
    "Aquamarine:2EB9BD BlueGreen:26B7B8 Emerald:00A99F JungleGreen:03AA9C SeaGreen:4FC296 " +
    "Green:00A650 ForestGreen:159B52 PineGreen:10886E LimeGreen:80CC28 YellowGreen:8FD35B " +
    "SpringGreen:BDE14C OliveGreen:3B7D25 RawSienna:94340E Sepia:5F1609 Brown:741E0C Tan:D89267 " +
    "Gray:918F8F Black:231F20 White:FFFFFF",
);
export const SVG_NAMES = list(
  "AliceBlue:F0F8FF AntiqueWhite:FAEBD7 Aqua:00FFFF Aquamarine:7FFFD4 Azure:F0FFFF " +
    "Beige:F5F5DC Bisque:FFE4C4 Black:000000 BlanchedAlmond:FFEBCD Blue:0000FF " +
    "BlueViolet:8A2BE2 Brown:A52A2A BurlyWood:DEB887 CadetBlue:5F9EA0 Chartreuse:7FFF00 " +
    "Chocolate:D2691E Coral:FF7F50 CornflowerBlue:6495ED Cornsilk:FFF8DC Crimson:DC143C " +
    "Cyan:00FFFF DarkBlue:00008B DarkCyan:008B8B DarkGoldenrod:B8860B DarkGray:A9A9A9 " +
    "DarkGreen:006400 DarkGrey:A9A9A9 DarkKhaki:BDB76B DarkMagenta:8B008B DarkOliveGreen:556B2F " +
    "DarkOrange:FF8C00 DarkOrchid:9932CC DarkRed:8B0000 DarkSalmon:E9967A DarkSeaGreen:8FBC8F " +
    "DarkSlateBlue:483D8B DarkSlateGray:2F4F4F DarkSlateGrey:2F4F4F DarkTurquoise:00CED1 " +
    "DarkViolet:9400D3 DeepPink:FF1493 DeepSkyBlue:00BFFF DimGray:696969 DimGrey:696969 " +
    "DodgerBlue:1E90FF FireBrick:B22222 FloralWhite:FFFAF0 ForestGreen:228B22 Fuchsia:FF00FF " +
    "Gainsboro:DCDCDC GhostWhite:F8F8FF Gold:FFD700 Goldenrod:DAA520 Gray:808080 Green:008000 " +
    "GreenYellow:ADFF2F Grey:808080 Honeydew:F0FFF0 HotPink:FF69B4 IndianRed:CD5C5C " +
    "Indigo:4B0082 Ivory:FFFFF0 Khaki:F0E68C Lavender:E6E6FA LavenderBlush:FFF0F5 " +
    "LawnGreen:7CFC00 LemonChiffon:FFFACD LightBlue:ADD8E6 LightCoral:F08080 LightCyan:E0FFFF " +
    "LightGoldenrod:EEDD82 LightGoldenrodYellow:FAFAD2 LightGray:D3D3D3 LightGreen:90EE90 " +
    "LightGrey:D3D3D3 LightPink:FFB6C1 LightSalmon:FFA07A LightSeaGreen:20B2AA " +
    "LightSkyBlue:87CEFA LightSlateBlue:8470FF LightSlateGray:778899 LightSlateGrey:778899 " +
    "LightSteelBlue:B0C4DE LightYellow:FFFFE0 Lime:00FF00 LimeGreen:32CD32 Linen:FAF0E6 " +
    "Magenta:FF00FF Maroon:800000 MediumAquamarine:66CDAA MediumBlue:0000CD MediumOrchid:BA55D3 " +
    "MediumPurple:9370DB MediumSeaGreen:3CB371 MediumSlateBlue:7B68EE MediumSpringGreen:00FA9A " +
    "MediumTurquoise:48D1CC MediumVioletRed:C71585 MidnightBlue:191970 MintCream:F5FFFA " +
    "MistyRose:FFE4E1 Moccasin:FFE4B5 NavajoWhite:FFDEAD Navy:000080 NavyBlue:000080 " +
    "OldLace:FDF5E6 Olive:808000 OliveDrab:6B8E23 Orange:FFA500 OrangeRed:FF4500 Orchid:DA70D6 " +
    "PaleGoldenrod:EEE8AA PaleGreen:98FB98 PaleTurquoise:AFEEEE PaleVioletRed:DB7093 " +
    "PapayaWhip:FFEFD5 PeachPuff:FFDAB9 Peru:CD853F Pink:FFC0CB Plum:DDA0DD PowderBlue:B0E0E6 " +
    "Purple:800080 Red:FF0000 RosyBrown:BC8F8F RoyalBlue:4169E1 SaddleBrown:8B4513 " +
    "Salmon:FA8072 SandyBrown:F4A460 SeaGreen:2E8B57 Seashell:FFF5EE Sienna:A0522D " +
    "Silver:C0C0C0 SkyBlue:87CEEB SlateBlue:6A5ACD SlateGray:708090 SlateGrey:708090 " +
    "Snow:FFFAFA SpringGreen:00FF7F SteelBlue:4682B4 Tan:D2B48C Teal:008080 Thistle:D8BFD8 " +
    "Tomato:FF6347 Turquoise:40E0D0 Violet:EE82EE VioletRed:D02090 Wheat:F5DEB3 White:FFFFFF " +
    "WhiteSmoke:F5F5F5 Yellow:FFFF00 YellowGreen:9ACD32",
);

export type Palette = {
  /** Every name the document can use, as RRGGBB. */
  names: Map<string, string>;
  /** Names the document defines itself, in their order. */
  own: string[];
};

type Rgb = [number, number, number];

const parse = (hex: string): Rgb => [
  parseInt(hex.slice(0, 2), 16) / 255,
  parseInt(hex.slice(2, 4), 16) / 255,
  parseInt(hex.slice(4, 6), 16) / 255,
];
const format = (rgb: Rgb): string =>
  rgb
    .map((part) =>
      Math.round(Math.min(1, Math.max(0, part)) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")
    .toUpperCase();

function fromHue(hue: number, saturation: number, brightness: number): Rgb {
  const part = (offset: number) => {
    const k = (offset + hue * 6) % 6;
    return brightness - brightness * saturation * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return [part(5), part(3), part(1)];
}

/** A colour given by numbers, such as {rgb}{1,0,0} or {HTML}{FF6600}; null when it makes no sense. */
export function modelColor(model: string, value: string): string | null {
  const kind = model.trim();
  if (kind === "HTML")
    return /^[0-9a-f]{6}$/i.test(value.trim()) ? value.trim().toUpperCase() : null;
  const parts = value
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (parts.some((part) => !Number.isFinite(part))) return null;
  const [a = 0, b = 0, c = 0, d = 0] = parts;
  const count = (wanted: number) => parts.length === wanted;
  if (kind === "rgb" && count(3)) return format([a, b, c]);
  if (kind === "RGB" && count(3)) return format([a / 255, b / 255, c / 255]);
  if (kind === "gray" && count(1)) return format([a, a, a]);
  if (kind === "Gray" && count(1)) return format([a / 15, a / 15, a / 15]);
  if (kind === "cmy" && count(3)) return format([1 - a, 1 - b, 1 - c]);
  if (kind === "cmyk" && count(4)) return format([1 - a - d, 1 - b - d, 1 - c - d]);
  if (kind === "hsb" && count(3)) return format(fromHue(a, b, c));
  if (kind === "Hsb" && count(3)) return format(fromHue(a / 360, b, c));
  if (kind === "HSB" && count(3)) return format(fromHue(a / 240, b / 240, c / 240));
  return null;
}

/** A name or a mixture: "red", "red!20", "red!50!blue", "-red"; null for an unknown name. */
export function mixColor(expression: string, names: ReadonlyMap<string, string>): string | null {
  const [, minus = "", mix = ""] = /^\s*(-*)\s*(.*?)\s*$/.exec(expression) ?? [];
  const parts = mix.replace(/!!.*$/, "").split("!");
  const first = names.get(parts[0]?.trim() ?? "");
  if (!first) return null;
  let color = parse(first);
  for (let i = 1; i < parts.length; i += 2) {
    const share = Number(parts[i]) / 100;
    const other = parts[i + 1] === undefined ? "FFFFFF" : names.get(parts[i + 1]?.trim() ?? "");
    if (!Number.isFinite(share) || !other) return null;
    const second = parse(other);
    color = color.map((part, at) => part * share + (second[at] ?? 0) * (1 - share)) as Rgb;
  }
  return format(minus.length % 2 ? (color.map((part) => 1 - part) as Rgb) : color);
}

/** The option of xcolor that brings a name the document does not know, for the hint. */
export function optionFor(expression: string): string | null {
  for (const part of expression.split("!")) {
    const name = part.trim().replace(/^-+/, "");
    if (name in BASE_COLORS || /^[\d.]*$/.test(name)) continue;
    if (name in DVIPS_NAMES) return "dvipsnames";
    if (name in SVG_NAMES) return "svgnames";
  }
  return null;
}

const DEFINITION =
  /\\(definecolor|providecolor)\s*(?:\[[^\]]*\])?\s*\{([^{}]+)\}\s*\{([^{}]+)\}\s*\{([^{}]+)\}|\\colorlet\s*(?:\[[^\]]*\])?\s*\{([^{}]+)\}\s*(?:\[[^\]]*\]\s*)?\{([^{}]+)\}/g;

/** The colours of a document: xcolor's own, those of its options and those it defines. */
export function readPalette(source: string): Palette {
  const code = source.replace(/(^|[^\\])%.*$/gm, "$1");
  const options = [
    ...code.matchAll(/\\(?:usepackage|RequirePackage|documentclass)\s*\[([^\]]*)\]/g),
    ...code.matchAll(/\\PassOptionsToPackage\s*\{([^}]*)\}\s*\{xcolor\}/g),
  ]
    .map((match) => match[1] ?? "")
    .join(",");
  const names = new Map(Object.entries(BASE_COLORS));
  const add = (more: Record<string, string>) =>
    Object.entries(more).forEach(([name, hex]) => names.set(name, hex));
  if (/\bsvgnames\b/i.test(options)) add(SVG_NAMES);
  if (/\bdvipsnames\b/i.test(options)) add(DVIPS_NAMES);
  const own: string[] = [];
  for (const match of code.matchAll(DEFINITION)) {
    const name = (match[2] ?? match[5] ?? "").trim();
    if (match[1] === "providecolor" && names.has(name)) continue;
    const hex = match[2]
      ? match[3]?.trim() === "named"
        ? mixColor(match[4] ?? "", names)
        : modelColor(match[3] ?? "", match[4] ?? "")
      : mixColor(match[6] ?? "", names);
    if (!hex) continue;
    names.set(name, hex);
    if (!own.includes(name)) own.push(name);
  }
  return { names, own };
}

const COLOR_COMMAND =
  /\\(textcolor|colorbox|fcolorbox|color)(?![a-zA-Z])\s*(?:\[([^\]]*)\])?\s*\{([^{}]*)\}(?:\s*(?:\[([^\]]*)\])?\s*\{([^{}]*)\})?/g;

/** KaTeX knows CSS names only, and its green is another one; a formula gets the exact values. */
export function mathColors(expression: string, names: ReadonlyMap<string, string>): string {
  if (!expression.includes("color")) return expression;
  const value = (model: string | undefined, text: string) => {
    const hex = model ? modelColor(model, text) : mixColor(text, names);
    return hex ? `#${hex}` : "#000000";
  };
  return expression.replace(
    COLOR_COMMAND,
    (
      whole: string,
      command: string,
      model?: string,
      text = "",
      other?: string,
      second?: string,
    ) => {
      const head = `\\${command}{${value(model, text)}}`;
      if (command === "fcolorbox" && second !== undefined)
        return `${head}{${value(other ?? model, second)}}`;
      // Only a frame has two colours; what follows the others is their text.
      return head + whole.slice(whole.indexOf("}") + 1);
    },
  );
}
