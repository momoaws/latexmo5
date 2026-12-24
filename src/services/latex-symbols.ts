import { symbolIndex } from "codemirror-lang-latex";

export type SymbolInfo = { command: string; glyph: string; pack?: string; words: string };

/** The palette's groups; everything that fits none of them is found under "Weitere". */
const GROUPS: Array<{ label: string; names: string }> = [
  {
    label: "Griechisch",
    names:
      "alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota kappa lambda mu nu xi pi varpi rho varrho sigma varsigma tau upsilon phi varphi chi psi omega Gamma Delta Theta Lambda Xi Pi Sigma Upsilon Phi Psi Omega",
  },
  {
    label: "Operatoren",
    names:
      "pm mp times div cdot ast star circ bullet diamond oplus ominus otimes oslash odot wedge vee cap cup sqcap sqcup setminus uplus amalg dagger ddagger sum prod coprod int iint iiint oint bigcup bigcap bigvee bigwedge bigoplus bigotimes bigodot boxtimes boxplus circledast circledcirc",
  },
  {
    label: "Relationen",
    names:
      "leq geq ll gg neq equiv sim simeq approx cong propto asymp doteq prec succ preceq succeq subset supset subseteq supseteq sqsubseteq sqsupseteq in ni notin mid parallel perp vdash dashv models lesssim gtrsim subsetneq supsetneq nsubseteq nsupseteq ncong nsim nleq ngeq nmid nparallel vDash nvdash lll ggg approxeq trianglelefteq trianglerighteq",
  },
  {
    label: "Pfeile",
    names:
      "leftarrow rightarrow leftrightarrow Leftarrow Rightarrow Leftrightarrow longleftarrow longrightarrow longleftrightarrow Longleftarrow Longrightarrow Longleftrightarrow mapsto longmapsto hookleftarrow hookrightarrow uparrow downarrow updownarrow Uparrow Downarrow Updownarrow nearrow searrow swarrow nwarrow leftharpoonup leftharpoondown rightharpoonup rightharpoondown rightleftharpoons twoheadrightarrow twoheadleftarrow rightarrowtail leftarrowtail rightrightarrows leftleftarrows rightsquigarrow leftrightsquigarrow circlearrowleft circlearrowright",
  },
  {
    label: "Weitere",
    names:
      "infty partial nabla forall exists nexists emptyset varnothing neg angle measuredangle triangle square blacksquare lozenge aleph hbar ell wp Re Im top bot flat sharp natural prime surd clubsuit diamondsuit heartsuit spadesuit complement therefore because langle rangle lfloor rfloor lceil rceil Vert ldots cdots vdots ddots digamma mho",
  },
];

/** Other words people look for, in German and English. */
const ALIASES: Record<string, string> = {
  infty: "infinity unendlich",
  neq: "not equal ungleich",
  leq: "less equal kleiner gleich",
  geq: "greater equal größer gleich",
  approx: "ungefähr",
  equiv: "identisch kongruent",
  sum: "summe",
  prod: "product produkt",
  int: "integral",
  partial: "ableitung derivative",
  nabla: "gradient",
  forall: "für alle",
  exists: "existiert",
  nexists: "existiert nicht",
  in: "element",
  notin: "not element kein element",
  emptyset: "leere menge empty set",
  subset: "teilmenge",
  subseteq: "teilmenge",
  cup: "union vereinigung",
  cap: "intersection schnitt durchschnitt",
  setminus: "ohne differenz",
  times: "mal kreuz multiply",
  cdot: "mal punkt dot",
  div: "geteilt divide",
  pm: "plus minus",
  rightarrow: "pfeil rechts to",
  leftarrow: "pfeil links",
  Rightarrow: "implies folgt daraus",
  Leftrightarrow: "iff genau dann wenn äquivalent",
  propto: "proportional",
  perp: "senkrecht orthogonal",
  parallel: "parallel",
  wedge: "and und",
  vee: "or oder",
  neg: "not nicht",
  angle: "winkel",
  therefore: "deshalb also",
  because: "weil",
  degree: "grad",
  hbar: "planck",
  ldots: "punkte dots",
  cdots: "punkte dots",
};

export const SYMBOL_GROUPS: Array<{ label: string; symbols: SymbolInfo[] }> = GROUPS.map(
  ({ label, names }) => ({
    label,
    symbols: names.split(" ").flatMap((name) => {
      const known = symbolIndex.get(`\\${name}`);
      if (!known) return [];
      return [
        {
          command: `\\${name}`,
          glyph: known.glyph,
          ...(known.package ? { pack: known.package } : {}),
          words: `${name} ${ALIASES[name] ?? ""} ${known.glyph}`.toLowerCase(),
        },
      ];
    }),
  }),
);

/** Symbols whose name, meaning or sign contains the words. */
export function findSymbols(query: string): SymbolInfo[] {
  const needle = query.trim().replace(/^\\/, "").toLowerCase();
  const all = SYMBOL_GROUPS.flatMap((group) => group.symbols);
  if (!needle) return all;
  const rank = (symbol: SymbolInfo) =>
    symbol.command.slice(1).toLowerCase().startsWith(needle) ? 0 : 1;
  return all.filter((symbol) => symbol.words.includes(needle)).sort((a, b) => rank(a) - rank(b));
}
