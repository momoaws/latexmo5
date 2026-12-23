import { t } from "@/lib/i18n";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { toast } from "sonner";
import { bibFiles, brokenEntry, mainBib } from "@/services/bib-edit";
import { parseBib } from "@/services/bibliography";
import {
  LibraryAuthError,
  MENDELEY_CHANNEL,
  SERVICE_LABEL,
  addLink,
  linkId,
  loadAccess,
  mendeleyAccount,
  mendeleyCollections,
  mendeleyItems,
  mendeleyLoginUrl,
  mendeleyPdfUrl,
  readLinks,
  readMendeleyReturn,
  removeLink,
  saveAccess,
  syncEntries,
  zoteroAccount,
  zoteroCollections,
  zoteroItems,
  zoteroPdfUrl,
  type LibraryAccess,
  type LibraryCollection,
  type LibraryItem,
  type LibraryLink,
  type LibraryService,
} from "@/services/library";

const EVERY = 5 * 60_000;
type Files = Record<string, string>;
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Keeps the bibliography in step with the linked Zotero and Mendeley collections: when a project
 * opens, every five minutes while the page is visible, and on request.
 */
export function useLibrarySync(p: {
  files: Files;
  /** The files as they are right now. */
  read: RefObject<() => Files>;
  /** False when the project could not be changed. */
  commit: (files: Files) => boolean;
  /** True while nothing may change on its own: read-only, connecting or suggesting. */
  paused: boolean;
}) {
  const [access, setAccess] = useState<LibraryAccess>(loadAccess);
  const accessRef = useRef(access);
  const changeAccess = useCallback((change: Partial<LibraryAccess>) => {
    accessRef.current = { ...accessRef.current, ...change };
    saveAccess(accessRef.current);
    setAccess(accessRef.current);
  }, []);
  const commit = useRef(p.commit);
  commit.current = p.commit;
  const { read: project, paused } = p;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [syncedAt, setSyncedAt] = useState<number | null>(null);
  const [gone, setGone] = useState<string[]>([]);
  const [items, setItems] = useState<Map<string, LibraryItem>>(new Map());
  const [collections, setCollections] = useState<LibraryCollection[]>([]);
  const running = useRef(false);
  const lastRun = useRef(0);
  // The last answer per collection: Zotero says "unchanged" instead of sending everything again.
  const cache = useRef(new Map<string, { items: LibraryItem[]; version: string }>());

  const bib = p.files[mainBib(p.files)] ?? "";
  const links = useMemo(() => readLinks(bib), [bib]);
  const mendeleyReady = Boolean(access.mendeleyToken) && access.mendeleyExpires > Date.now();

  /** Personal collections can only be read by their owner; co-authors just see the entries. */
  const isMine = useCallback(
    (link: LibraryLink) =>
      link.service === "zotero"
        ? Boolean(accessRef.current.zoteroKey) &&
          (!link.library.startsWith("users/") ||
            link.library === `users/${accessRef.current.zoteroUser}`)
        : link.library === accessRef.current.mendeleyUser,
    [],
  );

  const sync = useCallback(
    async (manual = false) => {
      if (running.current) return;
      const wanted = readLinks(project.current()[mainBib(project.current())] ?? "").filter(isMine);
      if (!wanted.length) return;
      running.current = true;
      lastRun.current = Date.now();
      setBusy(true);
      let problem = "";
      const read = new Map<string, LibraryItem[]>();
      for (const link of wanted) {
        const id = linkId(link);
        try {
          if (link.service === "zotero") {
            const known = cache.current.get(id);
            const answer = await zoteroItems(
              link,
              accessRef.current.zoteroKey,
              known?.version || undefined,
            );
            if (answer) cache.current.set(id, answer);
            read.set(id, answer?.items ?? known?.items ?? []);
          } else {
            if (accessRef.current.mendeleyExpires <= Date.now())
              throw new LibraryAuthError(
                t("Die Mendeley-Anmeldung ist abgelaufen. Bitte erneut anmelden."),
              );
            read.set(id, await mendeleyItems(link, accessRef.current.mendeleyToken));
          }
        } catch (e) {
          if (e instanceof LibraryAuthError && link.service === "mendeley")
            changeAccess({ mendeleyToken: "", mendeleyExpires: 0 });
          problem = `${link.name}: ${e instanceof Error ? e.message : t("Abgleich fehlgeschlagen.")}`;
        }
      }
      if (!manual && pausedRef.current) {
        setBusy(false);
        running.current = false;
        return;
      }
      // Another project may have been opened meanwhile: only its own collections count now.
      const files = project.current();
      const name = mainBib(files);
      const current = files[name] ?? "";
      const now = readLinks(current);
      const valid = now.filter((link) => read.has(linkId(link)));
      const broken = brokenEntry(current);
      if (broken)
        problem = t(
          "Der Eintrag „{0}“ in {1} ist nicht abgeschlossen (Klammer fehlt).",
          broken,
          name,
        );
      else if (valid.length) {
        const library = (link: LibraryLink) => `${link.service} ${link.library}`;
        const open = new Set(now.filter((link) => !read.has(linkId(link))).map(library));
        const found = valid.flatMap((link) => read.get(linkId(link)) ?? []);
        const others = bibFiles(files)
          .filter((file) => file !== name)
          .flatMap((file) => parseBib(files[file] ?? ""));
        const result = syncEntries(
          current,
          found,
          others,
          new Set(valid.map(library).filter((id) => !open.has(id))),
        );
        if (result.text !== current && !commit.current({ ...files, [name]: result.text })) {
          setBusy(false);
          running.current = false;
          return;
        }
        setItems(
          new Map(found.map((item) => [`${item.service} ${item.library} ${item.id}`, item])),
        );
        setGone(result.gone);
        setSyncedAt(Date.now());
        const changes = [
          result.added.length && count(result.added.length, t("neue Quelle"), t("neue Quellen")),
          result.updated.length && t("{0} aktualisiert", result.updated.length),
          result.linked.length &&
            t("{0} mit vorhandenen Einträgen verknüpft", result.linked.length),
        ].filter(Boolean);
        if (changes.length) toast.success(t("Literatur abgeglichen: {0}", changes.join(", ")));
        else if (manual && !problem) toast.success(t("Literatur ist auf dem neuesten Stand"));
      }
      setError(problem);
      setBusy(false);
      running.current = false;
    },
    [changeAccess, project, isMine],
  );

  const signature = links.map(linkId).join("|");
  useEffect(() => {
    if (!signature) {
      setError("");
      setGone([]);
      return;
    }
    if (paused) return;
    // Waits a moment, so ticking several collections leads to one run.
    const first = window.setTimeout(() => void sync(), 1200);
    const due = () => {
      if (document.visibilityState === "visible" && Date.now() - lastRun.current >= EVERY)
        void sync();
    };
    const timer = window.setInterval(due, 60_000);
    document.addEventListener("visibilitychange", due);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", due);
    };
  }, [signature, access.zoteroKey, access.mendeleyToken, sync, paused]);

  const loadCollections = useCallback(async (service: LibraryService) => {
    const { zoteroKey, mendeleyToken, mendeleyUser } = accessRef.current;
    setCollections(
      service === "zotero"
        ? await zoteroCollections(zoteroKey)
        : await mendeleyCollections(mendeleyUser, mendeleyToken),
    );
  }, []);

  const connectZotero = async (key: string) => {
    const account = await zoteroAccount(key);
    changeAccess({ zoteroKey: key, zoteroUser: account.userId });
    await loadCollections("zotero");
  };

  /** Must run right inside the click, or the browser blocks the window. */
  const connectMendeley = (client: string): Promise<void> => {
    const state = crypto.randomUUID();
    const popup = window.open(mendeleyLoginUrl(client, state), "mendeley", "width=620,height=760");
    if (!popup)
      return Promise.reject(new Error(t("Der Browser hat das Anmeldefenster blockiert.")));
    changeAccess({ mendeleyClient: client });
    return new Promise((resolve, reject) => {
      const channel = new BroadcastChannel(MENDELEY_CHANNEL);
      const stop = window.setTimeout(() => {
        channel.close();
        reject(new Error(t("Die Mendeley-Anmeldung wurde nicht abgeschlossen.")));
      }, 5 * 60_000);
      channel.onmessage = (event: MessageEvent<unknown>) => {
        const answer = readMendeleyReturn(String(event.data), state);
        if (!answer) return;
        window.clearTimeout(stop);
        channel.close();
        mendeleyAccount(answer.token)
          .then((user) => {
            changeAccess({
              mendeleyToken: answer.token,
              mendeleyExpires: answer.expires,
              mendeleyUser: user,
            });
            return loadCollections("mendeley");
          })
          .then(resolve, reject);
      };
    });
  };

  const disconnect = (service: LibraryService) => {
    changeAccess(
      service === "zotero"
        ? { zoteroKey: "", zoteroUser: "" }
        : { mendeleyToken: "", mendeleyExpires: 0, mendeleyUser: "" },
    );
    cache.current.clear();
    setCollections([]);
    setError("");
  };

  const toggle = (link: LibraryLink) => {
    const files = project.current();
    const name = mainBib(files);
    const text = files[name] ?? "";
    const linked = readLinks(text).some((item) => linkId(item) === linkId(link));
    commit.current({ ...files, [name]: linked ? removeLink(text, link) : addLink(text, link) });
  };

  const openPdf = async (item: LibraryItem) => {
    // Opened before the look-up, because browsers only allow new windows during the click.
    const tab = window.open("", "_blank");
    try {
      const { zoteroKey, mendeleyToken } = accessRef.current;
      const url =
        item.service === "zotero"
          ? await zoteroPdfUrl(item.library, String(item.pdf), zoteroKey)
          : await mendeleyPdfUrl(item.id, mendeleyToken);
      if (tab) {
        tab.opener = null;
        tab.location.href = url;
      }
    } catch (e) {
      tab?.close();
      toast.error(
        `${SERVICE_LABEL[item.service]}: ${e instanceof Error ? e.message : t("PDF nicht verfügbar.")}`,
        item.page
          ? {
              action: {
                label: t("Eintrag öffnen"),
                onClick: () => window.open(item.page, "_blank", "noopener"),
              },
            }
          : {},
      );
    }
  };

  return {
    access,
    mendeleyReady,
    links,
    isMine,
    items,
    collections,
    busy,
    error,
    syncedAt,
    gone,
    sync,
    toggle,
    loadCollections,
    connectZotero,
    connectMendeley,
    disconnect,
    openPdf,
  };
}
export type LibrarySync = ReturnType<typeof useLibrarySync>;
