import { isImageFile } from "./assets";

/** The files that are open as tabs, and the one beside the file being worked on. */
export type OpenTabs = {
  tabs: string[];
  /** The file in the other half of the editor; null while there is only one half. */
  beside: string | null;
  /** The file being worked on (`active`) stands in the right half. */
  right: boolean;
};
export type Desk = OpenTabs & { active: string };

export const NO_TABS: OpenTabs = { tabs: [], beside: null, right: false };

const exists = (files: Record<string, string>, name: string): boolean =>
  files[name] !== undefined && !isImageFile(name);

/** What can really be shown: files may be renamed or deleted by others at any time. */
export function deskOf(open: OpenTabs, files: Record<string, string>, active: string): Desk {
  const beside = open.beside && open.beside !== active && exists(files, open.beside) ? open.beside : null;
  const tabs = open.tabs.filter((name) => exists(files, name));
  for (const name of [active, beside]) if (name && !tabs.includes(name)) tabs.push(name);
  return { tabs, beside, right: beside !== null && open.right, active };
}

/** Goes to a file: to the half that already shows it, otherwise into the half being worked in. */
export function openTab(desk: Desk, name: string): Desk {
  if (name === desk.active) return desk;
  if (name === desk.beside)
    return { ...desk, active: name, beside: desk.active, right: !desk.right };
  return { ...desk, tabs: desk.tabs.includes(name) ? desk.tabs : [...desk.tabs, name], active: name };
}

/** Opens a file in the other half and goes there. */
export function openBeside(desk: Desk, name: string): Desk {
  if (name === desk.active) return desk;
  const { active } = openTab({ ...desk, beside: null }, name);
  return {
    tabs: desk.tabs.includes(name) ? desk.tabs : [...desk.tabs, name],
    active,
    beside: desk.active,
    right: !desk.right,
  };
}

/** Leaves one half only; the file that stood in the other stays open as a tab. */
export function closeHalf(desk: Desk, name: string): Desk {
  if (!desk.beside) return desk;
  return { ...desk, active: name === desk.active ? desk.beside : desk.active, beside: null, right: false };
}

/** The last tab stays: there is always a file open. */
export function closeTab(desk: Desk, name: string): Desk {
  const at = desk.tabs.indexOf(name);
  if (at < 0 || desk.tabs.length < 2) return desk;
  const tabs = desk.tabs.filter((tab) => tab !== name);
  if (name === desk.active || name === desk.beside) {
    if (desk.beside) return { ...closeHalf(desk, name), tabs };
    return { ...desk, tabs, active: tabs[Math.min(at, tabs.length - 1)] ?? desk.active };
  }
  return { ...desk, tabs };
}

/** Closes every tab that is not on show. */
export function closeOtherTabs(desk: Desk): Desk {
  return { ...desk, tabs: desk.tabs.filter((tab) => tab === desk.active || tab === desk.beside) };
}

export function renameTab(open: OpenTabs, from: string, to: string): OpenTabs {
  return {
    ...open,
    tabs: open.tabs.map((name) => (name === from ? to : name)),
    beside: open.beside === from ? to : open.beside,
  };
}

/** The file most likely wanted beside the open one: the last tab, else the sources, else any text. */
export function partnerFile(desk: Desk, files: Record<string, string>): string | undefined {
  const others = Object.keys(files).filter((name) => name !== desk.active && exists(files, name));
  return (
    desk.tabs.filter((name) => name !== desk.active).pop() ??
    others.find((name) => name.endsWith(".bib")) ??
    others.find((name) => name.endsWith(".tex")) ??
    others[0]
  );
}

/** The file's name, with its folder where another open file has the same one. */
export function tabLabel(name: string, names: string[]): string {
  const last = (path: string) => path.split("/").pop() ?? path;
  return names.some((other) => other !== name && last(other) === last(name)) ? name : last(name);
}

const TABS_STORAGE_KEY = "latex-studio-tabs";
/** For so many projects the tabs are remembered. */
const REMEMBERED = 40;

function readAll(): Array<[string, OpenTabs]> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(TABS_STORAGE_KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((entry: unknown): Array<[string, OpenTabs]> => {
      if (!Array.isArray(entry) || typeof entry[0] !== "string") return [];
      const open = entry[1] as Partial<Record<keyof OpenTabs, unknown>> | null;
      if (!open || !Array.isArray(open.tabs)) return [];
      return [
        [
          entry[0],
          {
            tabs: open.tabs.filter((name): name is string => typeof name === "string"),
            beside: typeof open.beside === "string" ? open.beside : null,
            right: open.right === true,
          },
        ],
      ];
    });
  } catch {
    return [];
  }
}

export const loadTabs = (project: string): OpenTabs =>
  readAll().find(([id]) => id === project)?.[1] ?? NO_TABS;

export function saveTabs(project: string, { tabs, beside, right }: OpenTabs): void {
  try {
    const rest = readAll().filter(([id]) => id !== project);
    localStorage.setItem(
      TABS_STORAGE_KEY,
      JSON.stringify([[project, { tabs, beside, right }], ...rest].slice(0, REMEMBERED)),
    );
  } catch {
    /* The tabs stay usable without storage. */
  }
}
