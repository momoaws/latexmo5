import { t } from "@/lib/i18n";
import { applyDiff, type ProposedDiff } from "./gemini";
import { preparePreamble } from "./inline-actions";
import { diffLines } from "./versions";

/** One changed place in a file, with the unchanged lines around it to find it again later. */
export type Hunk = {
  file: string;
  /** Line it starts at (from 1) in the file with every change of the answer in place. */
  line: number;
  lead: string[];
  before: string[];
  after: string[];
  tail: string[];
  /** The answer creates this file. */
  created?: boolean;
};
export type HunkState = "applied" | "open" | "stale";

const CONTEXT = 3;

/** What changed between two states of a project, place by place. */
export function hunksBetween(
  before: Record<string, string>,
  after: Record<string, string>,
): Hunk[] {
  return Object.keys(after).flatMap((file): Hunk[] => {
    const next = after[file] ?? "";
    const old = before[file];
    if (old === next) return [];
    if (old === undefined)
      return [
        { file, line: 1, lead: [], before: [], after: next.split("\n"), tail: [], created: true },
      ];
    const lines = diffLines(old, next);
    const hunks: Hunk[] = [];
    let line = 1;
    let index = 0;
    while (index < lines.length) {
      if (lines[index]?.type === "same") {
        index++;
        line++;
        continue;
      }
      let end = index;
      while (end < lines.length && lines[end]?.type !== "same") end++;
      const changed = lines.slice(index, end);
      const lead: string[] = [];
      for (let i = index - 1; i >= 0 && lines[i]?.type === "same" && lead.length < CONTEXT; i--)
        lead.unshift(lines[i]?.text ?? "");
      const tail: string[] = [];
      for (let i = end; i < lines.length && lines[i]?.type === "same" && tail.length < CONTEXT; i++)
        tail.push(lines[i]?.text ?? "");
      const added = changed.filter((l) => l.type === "add").map((l) => l.text);
      hunks.push({
        file,
        line,
        lead,
        before: changed.filter((l) => l.type === "del").map((l) => l.text),
        after: added,
        tail,
      });
      line += added.length;
      index = end;
    }
    return hunks;
  });
}

/** Line index where the block stands, closest to where it is expected; -1 when it is gone. */
function locate(lines: string[], block: string[], expected: number): number {
  let best = -1;
  for (let at = 0; at + block.length <= lines.length; at++) {
    if (best >= 0 && Math.abs(at - expected) >= Math.abs(best - expected)) continue;
    if (block.every((text, i) => lines[at + i] === text)) best = at;
  }
  return best;
}

function find(source: string, hunk: Hunk): { state: HunkState; at: number } {
  const lines = source.split("\n");
  const expected = hunk.line - 1 - hunk.lead.length;
  const options = (["applied", "open"] as const).flatMap((state) => {
    const middle = state === "applied" ? hunk.after : hunk.before;
    const block = [...hunk.lead, ...middle, ...hunk.tail];
    const at = block.length ? locate(lines, block, expected) : -1;
    return at < 0 ? [] : [{ state, at, size: block.length, distance: Math.abs(at - expected) }];
  });
  // With both readings possible, the closer one counts, then the one that explains more lines.
  options.sort((a, b) => a.distance - b.distance || b.size - a.size);
  const best = options[0];
  return best ? { state: best.state, at: best.at + hunk.lead.length } : { state: "stale", at: -1 };
}

/** Whether the change is in the file right now; read from the file, so undo and typing count. */
export function hunkState(files: Record<string, string>, hunk: Hunk): HunkState {
  const source = files[hunk.file];
  if (hunk.created) {
    if (source === undefined) return "open";
    return source === hunk.after.join("\n") ? "applied" : "stale";
  }
  return source === undefined ? "stale" : find(source, hunk).state;
}

/** Puts one change in or takes it out and leaves everything else in the file alone. */
export function setHunk(
  files: Record<string, string>,
  hunk: Hunk,
  applied: boolean,
): Record<string, string> {
  const state = hunkState(files, hunk);
  if (state === "stale")
    throw new Error(
      t("Die Stelle wurde inzwischen bearbeitet und lässt sich nicht mehr umschalten."),
    );
  if ((state === "applied") === applied) return files;
  if (hunk.created) {
    if (applied) return { ...files, [hunk.file]: hunk.after.join("\n") };
    return Object.fromEntries(Object.entries(files).filter(([name]) => name !== hunk.file));
  }
  const source = files[hunk.file] ?? "";
  const lines = source.split("\n");
  lines.splice(
    find(source, hunk).at,
    applied ? hunk.before.length : hunk.after.length,
    ...(applied ? hunk.after : hunk.before),
  );
  return { ...files, [hunk.file]: lines.join("\n") };
}

/** Works out what an answer changes. Edits that do not fit the files are handed back. */
export function planChanges(
  files: Record<string, string>,
  diffs: ProposedDiff[],
): { files: Record<string, string>; hunks: Hunk[]; failed: ProposedDiff[] } {
  let next = files;
  const failed: ProposedDiff[] = [];
  for (const diff of diffs) {
    try {
      next = applyDiff(next, diff);
      // New tables and drawings bring the packages they need, unless the project loads them already.
      if (/\.tex$/i.test(diff.file) && !/\\documentclass\b/.test(diff.replacement)) {
        const pre = preparePreamble(next, diff.replacement, [], diff.file);
        const main = next[pre.file];
        if (pre.insert && main !== undefined)
          next = { ...next, [pre.file]: main.slice(0, pre.at) + pre.insert + main.slice(pre.at) };
      }
    } catch {
      failed.push(diff);
    }
  }
  return { files: next, hunks: hunksBetween(files, next), failed };
}
