import { WORKSPACE_STORAGE_KEY } from "@/lib/storage-keys";
import { PROVIDER_IDS, isProvider, type ProviderId } from "./ai";
import { IMAGE_REFERENCE, isImageDataUrl, isImageFile, splitFiles } from "./assets";
import {
  readImages,
  readLargeWorkspace,
  removeImages,
  removeLargeWorkspace,
  writeImages,
  writeLargeWorkspace,
} from "./asset-store";
import { clearLocalProjects } from "./local-projects";
import type { CloudLink } from "./cloud";
import type { Message } from "./gemini";

export { WORKSPACE_STORAGE_KEY };
/** Images are kept under their own key so typing never rewrites megabytes of image data. */
export const ASSETS_STORAGE_KEY = "latex-studio-assets";
/** Where the images are when they are not under their own key: "db" (IndexedDB) or "lost". */
export const ASSETS_PLACE_KEY = "latex-studio-assets-place";
/** Above this many characters images move to IndexedDB, so the text always has room to be saved. */
const LOCAL_IMAGES_LIMIT = 2_000_000;
/** Above this many characters the project itself moves there too; localStorage holds about 5 million. */
const LOCAL_TEXT_LIMIT = 3_500_000;
/** Stands in localStorage instead of a project that lies in IndexedDB. */
const ELSEWHERE = JSON.stringify({ elsewhere: true });
/** The visitor's own AI keys: kept in this browser only, never sent to the cloud database. */
export const GEMINI_STORAGE_KEY = "latex-studio-gemini";
export const CLOUD_LINK_STORAGE_KEY = "latex-studio-cloud-link";
export const LAYOUT_STORAGE_KEY = "latex-studio-layout";

export type SavedWorkspace = {
  files: Record<string, string>;
  active: string;
  title: string;
  messages: Message[];
  mode: string;
  /** The project's id in the list of local projects; null for a cloud project or a first one. */
  localId?: string | null;
};
export type SavedLayout = {
  dock: "bottom" | "right";
  swapped: boolean;
  sidebar: boolean;
  /** Text and preview side by side, or only one of them. */
  view: "split" | "editor" | "pdf";
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The large project as it is in IndexedDB, once it was read or written there. */
let large: unknown = null;

const isElsewhere = (): boolean => {
  try {
    return localStorage.getItem(WORKSPACE_STORAGE_KEY) === ELSEWHERE;
  } catch {
    return false;
  }
};

/**
 * Fetches a project that is too large for localStorage, so that loadWorkspace can return it at
 * once. Has to be done before the workspace is drawn. False when it could not be read.
 */
export async function prepareWorkspace(): Promise<boolean> {
  if (!isElsewhere() || large) return true;
  try {
    large = (await readLargeWorkspace()) ?? null;
  } catch {
    /* Reported by the caller. */
  }
  return large !== null;
}

/** Reads the saved project synchronously so the editor mounts with it. Never holds the API key. */
export function loadWorkspace(): Partial<SavedWorkspace> | null {
  try {
    const raw = localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = raw === ELSEWHERE ? large : JSON.parse(raw);
    if (!isRecord(parsed)) return null;
    const result: Partial<SavedWorkspace> = {};
    const savedFiles = parsed["files"];
    if (isRecord(savedFiles)) {
      const files: Record<string, string> = {};
      for (const [name, text] of Object.entries(savedFiles))
        if (typeof text === "string") files[name] = isImageFile(name) ? text : text.replace(/\r\n?/g, "\n");
      if (Object.keys(files).length > 0) {
        result.files = { ...files, ...loadAssets() };
        const active = parsed["active"];
        if (typeof active === "string" && files[active] !== undefined) result.active = active;
      }
    }
    const title = parsed["title"];
    if (typeof title === "string" && title.trim()) result.title = title;
    const mode = parsed["mode"];
    if (typeof mode === "string" && mode) result.mode = mode;
    if (typeof parsed["localId"] === "string") result.localId = parsed["localId"];
    const messages = parsed["messages"];
    if (Array.isArray(messages))
      result.messages = messages.filter(
        (m): m is Message =>
          isRecord(m) &&
          (m["role"] === "user" || m["role"] === "assistant") &&
          typeof m["content"] === "string",
      );
    return result;
  } catch {
    /* Storage can be unavailable in private Safari, or hold damaged data. */
    return null;
  }
}

function toImages(value: unknown): Record<string, string> {
  const images: Record<string, string> = {};
  if (isRecord(value))
    for (const [name, data] of Object.entries(value))
      if (isImageFile(name) && typeof data === "string" && (isImageDataUrl(data) || IMAGE_REFERENCE.test(data)))
        images[name] = data;
  return images;
}

function loadAssets(): Record<string, string> {
  try {
    return toImages(JSON.parse(localStorage.getItem(ASSETS_STORAGE_KEY) ?? "{}"));
  } catch {
    /* Damaged image data must not block the text project. */
    return {};
  }
}

/** Saves the text project (never the images, see saveAssets). False when the browser refused. */
export function saveWorkspace(workspace: SavedWorkspace): boolean {
  try {
    localStorage.setItem(
      WORKSPACE_STORAGE_KEY,
      JSON.stringify({ ...workspace, files: splitFiles(workspace.files).text }),
    );
    return true;
  } catch {
    /* Quota or private mode: the project stays usable in memory. */
    return false;
  }
}

/** Counts saves, so a slow write to the database never replaces a newer state. */
let saves = 0;
let textQueue: Promise<unknown> = Promise.resolve();

/**
 * Saves the text project: in localStorage, where the next visit reads it at once, or in IndexedDB
 * when it is too large for that. While typing only the newest state is written there. False when
 * the browser could keep it nowhere.
 */
export function storeWorkspace(workspace: SavedWorkspace): Promise<boolean> {
  const save = ++saves;
  const { text } = splitFiles(workspace.files);
  const size = Object.values(text).reduce((sum, content) => sum + content.length, 0);
  const moved = isElsewhere();
  if (size <= LOCAL_TEXT_LIMIT && saveWorkspace(workspace)) {
    large = null;
    if (moved)
      textQueue = textQueue.then(() =>
        save === saves ? removeLargeWorkspace().catch(() => undefined) : undefined,
      );
    return Promise.resolve(true);
  }
  const next = textQueue.then(async () => {
    if (save !== saves) return true; // a newer state is on its way
    const record = { ...workspace, files: text };
    try {
      await writeLargeWorkspace(record);
      if (save !== saves) return true;
      localStorage.setItem(WORKSPACE_STORAGE_KEY, ELSEWHERE);
      large = record;
      return true;
    } catch {
      return save !== saves || saveWorkspace(workspace);
    }
  });
  textQueue = next;
  return next;
}

/** Saves the uploaded images. False when they exceed what the browser can store. */
export function saveAssets(files: Record<string, string>): boolean {
  try {
    const { images } = splitFiles(files);
    if (Object.keys(images).length) localStorage.setItem(ASSETS_STORAGE_KEY, JSON.stringify(images));
    else localStorage.removeItem(ASSETS_STORAGE_KEY);
    return true;
  } catch {
    try {
      localStorage.removeItem(ASSETS_STORAGE_KEY); // never leave a stale, partial image set behind
    } catch {
      /* Nothing more to do without storage. */
    }
    return false;
  }
}

function setAssetsPlace(place: "db" | "lost" | null): void {
  try {
    if (place) localStorage.setItem(ASSETS_PLACE_KEY, place);
    else localStorage.removeItem(ASSETS_PLACE_KEY);
  } catch {
    /* Without storage there is nothing to find again. */
  }
}

let assetQueue: Promise<unknown> = Promise.resolve();

/**
 * Saves the uploaded images: small sets in localStorage, where the next visit reads them at once,
 * larger ones in IndexedDB. Calls are queued so an older set never overwrites a newer one.
 * False when the browser could keep them nowhere.
 */
export function storeAssets(files: Record<string, string>): Promise<boolean> {
  const { images } = splitFiles(files);
  const next = assetQueue.then(async () => {
    const size = Object.values(images).reduce((sum, data) => sum + data.length, 0);
    if (size <= LOCAL_IMAGES_LIMIT && saveAssets(images)) {
      const moved = assetsElsewhere();
      setAssetsPlace(null);
      if (moved) await removeImages().catch(() => undefined);
      return true;
    }
    try {
      await writeImages(images);
      setAssetsPlace("db");
      localStorage.removeItem(ASSETS_STORAGE_KEY);
      return true;
    } catch {
      const saved = saveAssets(images);
      setAssetsPlace(saved ? null : "lost");
      return saved;
    }
  });
  assetQueue = next;
  return next;
}

/** True when loadWorkspace could not return the project's images and loadStoredAssets has to. */
export function assetsElsewhere(): boolean {
  try {
    return localStorage.getItem(ASSETS_PLACE_KEY) !== null;
  } catch {
    return false;
  }
}

/** The images kept in IndexedDB, or null when they could not be saved or read. */
export async function loadStoredAssets(): Promise<Record<string, string> | null> {
  try {
    if (localStorage.getItem(ASSETS_PLACE_KEY) !== "db") return null;
    const stored = await readImages();
    return stored === undefined ? null : toImages(stored);
  } catch {
    return null;
  }
}

/**
 * Makes the next cloud sync take missing files from the cloud. Without this a project whose images
 * could not be read back would be saved without them, deleting them for everyone.
 */
export function distrustCloudLink(): void {
  const link = loadCloudLink();
  if (link) saveCloudLink({ ...link, syncedAt: new Date(0).toISOString() });
}

export function clearWorkspace(): void {
  saves++;
  large = null;
  textQueue = textQueue.then(() => removeLargeWorkspace().catch(() => undefined));
  try {
    localStorage.removeItem(ASSETS_STORAGE_KEY);
    localStorage.removeItem(WORKSPACE_STORAGE_KEY);
  } catch {
    /* Nothing to clear without storage. */
  }
}

/** Removes everything the app keeps in this browser: project, keys, settings and stored images. */
export async function clearBrowserData(): Promise<void> {
  saves++;
  large = null;
  await textQueue;
  await removeLargeWorkspace().catch(() => undefined);
  await removeImages().catch(() => undefined);
  await clearLocalProjects();
  try {
    for (const key of Object.keys(localStorage))
      if (key.startsWith("latex-studio")) localStorage.removeItem(key);
  } catch {
    /* Nothing to clear without storage. */
  }
}

export function loadLayout(): SavedLayout {
  const layout: SavedLayout = { dock: "bottom", swapped: false, sidebar: true, view: "split" };
  try {
    const raw = localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (!raw) return layout;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return layout;
    return {
      dock: parsed["dock"] === "right" ? "right" : "bottom",
      swapped: Boolean(parsed["swapped"]),
      sidebar: parsed["sidebar"] !== false,
      view: parsed["view"] === "editor" || parsed["view"] === "pdf" ? parsed["view"] : "split",
    };
  } catch {
    return layout;
  }
}

export function saveLayout(layout: SavedLayout): void {
  try {
    localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(layout));
  } catch {
    /* Layout stays usable without storage. */
  }
}

/** How the assistant works with the project: what it reads and when its edits go in. */
export type AiPrefs = {
  autoContext: boolean;
  reviewFirst: boolean;
  /** Typeset after every change of the assistant and let it repair what LaTeX reports. */
  pdfCheck: boolean;
  /** Send fitting passages of the project's source PDFs along with a question. */
  sourcePdfs: boolean;
  /** Compare newly written citations with their sources without being asked; costs requests. */
  autoClaims: boolean;
};
const AI_PREFS_STORAGE_KEY = "latex-studio-ai-prefs";

/**
 * On a first visit the assistant's edits wait for a yes. Browsers that already hold a project keep
 * what they were used to.
 */
export function loadAiPrefs(): AiPrefs {
  let firstVisit = true;
  try {
    firstVisit =
      localStorage.getItem(AI_PREFS_STORAGE_KEY) === null &&
      localStorage.getItem(WORKSPACE_STORAGE_KEY) === null;
    const parsed: unknown = JSON.parse(localStorage.getItem(AI_PREFS_STORAGE_KEY) ?? "{}");
    if (isRecord(parsed))
      return {
        autoContext: parsed["autoContext"] !== false,
        reviewFirst: firstVisit || parsed["reviewFirst"] === true,
        pdfCheck: parsed["pdfCheck"] === true,
        sourcePdfs: parsed["sourcePdfs"] !== false,
        autoClaims: parsed["autoClaims"] === true,
      };
  } catch {
    /* The defaults work without storage. */
  }
  return {
    autoContext: true,
    reviewFirst: firstVisit,
    pdfCheck: false,
    sourcePdfs: true,
    autoClaims: false,
  };
}

export function saveAiPrefs(prefs: AiPrefs): void {
  try {
    localStorage.setItem(AI_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    /* The choice still holds for this visit. */
  }
}

export type AiConfig = {
  /** The provider in use; it answers only once the visitor has put in a key for it. */
  provider: ProviderId;
  keys: Partial<Record<ProviderId, string>>;
  models: Partial<Record<ProviderId, string>>;
};

const strings = (value: unknown): Partial<Record<ProviderId, string>> => {
  const result: Partial<Record<ProviderId, string>> = {};
  if (isRecord(value))
    for (const [id, text] of Object.entries(value))
      if (isProvider(id) && typeof text === "string" && text) result[id] = text;
  return result;
};

/** The visitor's own keys and chosen models per provider, kept in this browser only. */
export function loadAiConfig(): AiConfig {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(GEMINI_STORAGE_KEY) ?? "{}");
    if (isRecord(parsed)) {
      // Saved before other providers existed: one Gemini key and model.
      if (typeof parsed["apiKey"] === "string" && typeof parsed["model"] === "string")
        return {
          provider: "gemini",
          keys: { gemini: parsed["apiKey"] },
          models: { gemini: parsed["model"] },
        };
      const provider = parsed["provider"];
      const keys = strings(parsed["keys"]);
      const models = strings(parsed["models"]);
      if (isProvider(provider)) return { provider, keys, models };
      // Saved while a key-less AI existed: fall back to a provider that already has a key.
      return { provider: PROVIDER_IDS.find((id) => keys[id]) ?? "groq", keys, models };
    }
  } catch {
    /* Without storage the key is simply asked for again. */
  }
  return { provider: "groq", keys: {}, models: {} };
}

export function saveAiConfig(config: AiConfig): void {
  try {
    if (Object.keys(config.keys).length) localStorage.setItem(GEMINI_STORAGE_KEY, JSON.stringify(config));
    else localStorage.removeItem(GEMINI_STORAGE_KEY);
  } catch {
    /* The key still works for this visit. */
  }
}

export function loadCloudLink(): CloudLink | null {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(CLOUD_LINK_STORAGE_KEY) ?? "null");
    if (
      isRecord(parsed) &&
      typeof parsed["userId"] === "string" &&
      typeof parsed["projectId"] === "string" &&
      typeof parsed["syncedAt"] === "string"
    )
      return {
        userId: parsed["userId"],
        projectId: parsed["projectId"],
        syncedAt: parsed["syncedAt"],
        dirty: parsed["dirty"] === true,
        ...(Array.isArray(parsed["dirtyParts"])
          ? { dirtyParts: parsed["dirtyParts"].filter((part): part is string => typeof part === "string") }
          : {}),
      };
  } catch {
    /* No link: the project is treated as local. */
  }
  return null;
}

export function saveCloudLink(link: CloudLink | null): void {
  try {
    if (link) localStorage.setItem(CLOUD_LINK_STORAGE_KEY, JSON.stringify(link));
    else localStorage.removeItem(CLOUD_LINK_STORAGE_KEY);
  } catch {
    /* Sync still works for this visit. */
  }
}
