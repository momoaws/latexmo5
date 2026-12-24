/** Numbers and units of the siunitx package for the preview, set the way the package does by default. */
const UNITS: Record<string, string> = {
  meter: "m", metre: "m", second: "s", gram: "g", kilogram: "kg", ampere: "A", kelvin: "K",
  mole: "mol", candela: "cd", hertz: "Hz", newton: "N", pascal: "Pa", joule: "J", watt: "W",
  coulomb: "C", volt: "V", farad: "F", ohm: "Ω", siemens: "S", weber: "Wb", tesla: "T", henry: "H",
  celsius: "°C", degreeCelsius: "°C", lumen: "lm", lux: "lx", becquerel: "Bq", gray: "Gy",
  sievert: "Sv", radian: "rad", steradian: "sr", minute: "min", hour: "h", day: "d", litre: "L",
  liter: "L", tonne: "t", hectare: "ha", electronvolt: "eV", dalton: "Da", bar: "bar",
  angstrom: "Å", decibel: "dB", bit: "bit", byte: "B", percent: "%", degree: "°", arcminute: "′",
  arcsecond: "″", neper: "Np", bel: "B", katal: "kat",
  m: "m", km: "km", dm: "dm", cm: "cm", mm: "mm", um: "µm", nm: "nm", pm: "pm",
  s: "s", ms: "ms", us: "µs", ns: "ns", ps: "ps", g: "g", kg: "kg", mg: "mg", ug: "µg",
  K: "K", A: "A", mA: "mA", uA: "µA", V: "V", mV: "mV", kV: "kV", W: "W", mW: "mW", kW: "kW",
  MW: "MW", N: "N", mN: "mN", kN: "kN", MN: "MN", Pa: "Pa", kPa: "kPa", MPa: "MPa", GPa: "GPa",
  J: "J", mJ: "mJ", kJ: "kJ", eV: "eV", meV: "meV", keV: "keV", MeV: "MeV", GeV: "GeV", TeV: "TeV",
  kWh: "kWh", Hz: "Hz", kHz: "kHz", MHz: "MHz", GHz: "GHz", l: "l", L: "L", ml: "ml", mL: "mL",
  ul: "µl", uL: "µL", mol: "mol", mmol: "mmol", umol: "µmol", F: "F", uF: "µF", nF: "nF", pF: "pF",
  H: "H", mH: "mH", T: "T", mT: "mT", C: "C", dB: "dB",
}; // prettier-ignore
const PREFIXES: Record<string, string> = {
  femto: "f", pico: "p", nano: "n", micro: "µ", milli: "m", centi: "c", deci: "d", deca: "da",
  hecto: "h", kilo: "k", mega: "M", giga: "G", tera: "T", peta: "P", kibi: "Ki", mebi: "Mi", gibi: "Gi",
}; // prettier-ignore

const THIN = "\u202f";
const escape = (text: string) =>
  text.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c,
  );

/** \meter\per\second\squared or m/s^2 as HTML. */
export function unitHtml(source: string): string {
  if (!source.includes("\\"))
    return escape(source.trim())
      .replace(/\^\{?(-?\d+)\}?/g, (_, power: string) => `<sup>${power.replace("-", "−")}</sup>`)
      .replace(/[.~]/g, THIN);
  const parts: Array<{ text: string; power: number }> = [];
  let prefix = "";
  let per = false;
  let next = 1;
  for (const [, name = "", argument, plain] of source.matchAll(
    /\\([a-zA-Z]+|%)(?:\s*\{([^{}]*)\})?|([^\\\s{}~.]+)/g,
  )) {
    const last = parts[parts.length - 1];
    if (name === "per") per = true;
    else if (name === "square") next = 2;
    else if (name === "cubic") next = 3;
    else if (name === "raiseto") next = Number(argument) || 1;
    else if (name === "squared" && last) last.power *= 2;
    else if (name === "cubed" && last) last.power *= 3;
    else if (name === "tothe" && last) last.power *= Number(argument) || 1;
    else if (PREFIXES[name]) prefix = PREFIXES[name] ?? "";
    else {
      const text = plain ?? (name === "%" ? "%" : (UNITS[name] ?? name));
      parts.push({ text: prefix + text, power: per ? -next : next });
      prefix = "";
      per = false;
      next = 1;
    }
  }
  return parts
    .map(({ text, power }) => {
      const raised = power === 1 ? "" : `<sup>${String(power).replace("-", "−")}</sup>`;
      return `${escape(text)}${raised}`;
    })
    .join(THIN);
}

const grouped = (digits: string): string =>
  digits.length < 5 ? digits : digits.replace(/\B(?=(\d{3})+$)/g, THIN);

/** 12345.6e-7 as HTML: digits in groups of three, the exponent as a power of ten. */
export function numberHtml(source: string): string {
  const text = source.replace(/\s+/g, "").replace(/\+-|\\pm/g, "±");
  const match = /^([+-]?)(\d*)(?:[.,](\d+))?((?:±[\d.,]+|\(\d+\))?)(?:[eEdD]([+-]?\d+))?$/.exec(
    text,
  );
  if (!match) return escape(text).replace(/-/g, "−");
  const [, sign = "", whole = "", fraction, uncertain = "", exponent] = match;
  const value = `${sign.replace("-", "−")}${grouped(whole || (fraction ? "0" : ""))}${fraction ? `.${fraction.length < 5 ? fraction : fraction.replace(/(\d{3})(?=\d)/g, `$1${THIN}`)}` : ""}${uncertain}`;
  if (exponent === undefined) return value;
  const power = `10<sup>${exponent.replace(/^\+/, "").replace("-", "−")}</sup>`;
  return whole || fraction
    ? `${uncertain.startsWith("±") ? `(${value})` : value}${THIN}×${THIN}${power}`
    : power;
}

/** A number with its unit; degrees, minutes and seconds stand right behind the number. */
export const quantityHtml = (value: string, unit: string): string => {
  const shown = unitHtml(unit);
  return `<span class="paper-quantity">${numberHtml(value)}${/^[°′″]$/.test(shown) ? "" : THIN}${shown}</span>`;
};

/** \ang{30;15;0} */
export const angleHtml = (source: string): string =>
  source
    .split(";")
    .map((part, index) => (part.trim() ? `${numberHtml(part)}${"°′″"[index] ?? ""}` : ""))
    .join("");
