import { t } from "@/lib/i18n";
import { usePromptHistory } from "@/hooks/use-prompt-history";
import { byFileName } from "@/services/project-files";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUp,
  ChevronDown,
  ChevronRight,
  FileCheck2,
  FileCode2,
  FileX2,
  ImagePlus,
  MessageSquare,
  Minus,
  Pencil,
  Plus,
  Sparkles,
  Square,
  X,
  ShieldAlert,
  Check,
  Undo2,
  FileText,
} from "lucide-react";
import { toast } from "sonner";
import "./science.css";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { missingCitations } from "@/services/citations";
import {
  applyDiff,
  isApplied,
  parseAssistant,
  imagesOf,
  type Message,
  type ProposedDiff,
} from "@/services/gemini";
import { MAX_CHAT_IMAGES, readChatImage, type ChatImage } from "@/services/chat-image";
import { dataUrlToBlob, isImageDataUrl } from "@/services/assets";
import { ChangeReview, CiteChecks } from "./ChangeReview";
import { bibFile, projectBib, type CiteCheck } from "@/services/cite-guard";
import type { CheckProgress } from "@/services/pdf-check";
import { checkCost, PdfCheckProgress, PdfCheckSteps } from "./PdfCheck";
import type { Hunk } from "@/services/changes";
import type { ContextPart } from "@/services/ai-context";
import type { Brief } from "@/services/prompt-brief";
export function DiffCard({
  diff,
  bib,
  files,
  onApply,
  onRevert,
  onCrossref,
  onRetry,
}: {
  diff: ProposedDiff;
  bib: string;
  files: Record<string, string>;
  onApply: (diff: ProposedDiff) => boolean;
  onRevert: (diff: ProposedDiff) => boolean;
  onCrossref: (query: string) => void;
  /** Asks the AI for the same change again; offered when this one does not fit the file. */
  onRetry?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [discarded, setDiscarded] = useState(false);
  // Read from the file itself, so edits the assistant put in on its own show as applied too.
  const applied = useMemo(() => isApplied(files, diff), [files, diff]);
  const decision = applied ? "kept" : discarded ? "discarded" : "pending";
  const problem = useMemo(() => {
    if (decision !== "pending") return "";
    try {
      applyDiff(files, diff);
      return "";
    } catch (error) {
      return error instanceof Error ? error.message : "";
    }
  }, [files, diff, decision]);
  const missing = missingCitations(diff.replacement, bib);
  return (
    <div className={`diff-card ${decision !== "pending" ? "diff-resolved" : ""}`}>
      <button className="diff-heading" onClick={() => setOpen(!open)}>
        <span className="diff-title">
          <Sparkles size={12} />{t("Vorgeschlagene Änderungen")}</span>
        {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
      </button>
      <div className="diff-file">
        <FileCode2 size={12} />
        <span>{diff.file}</span>
        <span className="diff-subtitle">{diff.title}</span>
        <span className="added">+{diff.replacement.split("\n").length}</span>
        <span className="removed">−{diff.original.split("\n").length}</span>
      </div>
      {open && (
        <>
          <p className="diff-reason">{diff.reason}</p>
          <pre className="diff-original">
            {diff.original
              .split("\n")
              .map((line) => `− ${line}`)
              .join("\n")}
          </pre>
          <pre className="diff-replacement">
            {diff.replacement
              .split("\n")
              .map((line) => `+ ${line}`)
              .join("\n")}
          </pre>
        </>
      )}
      {missing.length > 0 && (
        <button className="citation-alert" onClick={() => onCrossref(missing.join(" "))}>
          <ShieldAlert size={12} />{t("Quelle fehlt in .bib · In Crossref suchen")}</button>
      )}
      {problem && <p className="inline-warning">{t("Nicht eingesetzt.")} {problem}</p>}
      <div className="diff-actions">
        {decision === "pending" ? (
          <>
            {!problem ? (
              <button
                onClick={() => {
                  onApply(diff);
                }}
              >
                <Check size={12} />{t("Übernehmen")}</button>
            ) : (
              onRetry && (
                <button onClick={onRetry}>
                  <Sparkles size={12} />{t("Mit aktuellem Text neu anfragen")}</button>
              )
            )}
            <button onClick={() => setDiscarded(true)}>
              <Undo2 size={12} />{t("Verwerfen")}</button>
          </>
        ) : (
          <span>
            <Check size={12} />
            {decision === "kept" ? t("Änderung übernommen") : t("Vorschlag verworfen")}
          </span>
        )}
        {decision === "kept" && (
          <button
            onClick={() => {
              if (onRevert(diff)) setDiscarded(true);
            }}
          >
            <Undo2 size={12} />{t("Rückgängig")}</button>
        )}
      </div>
    </div>
  );
}
/** Every word of a new answer draws the chat again; the messages above it are read only once. */
const parsedMessages = new WeakMap<Message, ReturnType<typeof parseAssistant>>();
function parsedMessage(message: Message) {
  let parsed = parsedMessages.get(message);
  if (!parsed) parsedMessages.set(message, (parsed = parseAssistant(message.content)));
  return parsed;
}
export function ChatPane(p: {
  files: Record<string, string>;
  context: string[];
  onContext: (name: string) => void;
  messages: Message[];
  example: ProposedDiff | null;
  mode: string;
  onMode: (mode: string) => void;
  busy: boolean;
  onSend: (text: string, images: ChatImage[]) => void;
  /** What the app adds to a message so that the AI understands it fully. */
  onBrief: (text: string, withImage: boolean) => Brief;
  onStop: () => void;
  /** `place` says which edit of which message it is. */
  onApply: (d: ProposedDiff, place?: { message: number; edit: number }) => boolean;
  onRevert: (d: ProposedDiff) => boolean;
  onCrossref: (query: string) => void;
  onCollapse: () => void;
  apiReady: boolean;
  /** The app offers a free AI that needs no key. */
  freeOffer: boolean;
  /** Set while the app's free AI answers. */
  free: { limit: number; left: number | null } | null;
  onSettings: () => void;
  selection: string;
  /** Sections the assistant picks by itself; null while the visitor picks files. */
  auto: { parts: ContextPart[]; omitted: number; bibEntries: number } | null;
  onAuto: (on: boolean) => void;
  reviewFirst: boolean;
  onReviewFirst: (on: boolean) => void;
  /** Every change is checked with real LaTeX and repaired until the PDF is right. */
  pdfCheck: boolean;
  onPdfCheck: (on: boolean) => void;
  /** The check running right now. */
  check: CheckProgress | null;
  onSetHunks: (hunks: Hunk[], applied: boolean) => void;
  onJump: (file: string, line: number) => void;
  /** Opens a source PDF at a page. */
  onSource: (file: string, page: number) => void;
  /** The sources of the newest answer are being looked up. */
  checking: boolean;
  onAddSource: (check: CiteCheck) => void;
  onRemoveCite: (key: string) => void;
}) {
  const [input, setInput] = useState("");
  const recall = usePromptHistory(input, setInput, () =>
    p.messages.filter((m) => m.role === "user" && !m.app).map((m) => m.content),
  );
  const [showParts, setShowParts] = useState(false);
  const [images, setImages] = useState<ChatImage[]>([]);
  const [showBrief, setShowBrief] = useState(false);
  // Follows the typing without holding it up.
  const typed = useDeferredValue(input);
  const brief = typed.trim().length > 2 ? p.onBrief(typed, images.length > 0) : null;
  const bib = projectBib(p.files);
  const autoFiles = new Set(p.auto?.parts.map((part) => part.file));
  const [uploadError, setUploadError] = useState("");
  const composer = useRef<HTMLTextAreaElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  /** False once the visitor scrolled up to read; a growing answer must not pull the view back. */
  const atEnd = useRef(true);
  const count = useRef(p.messages.length);
  useEffect(() => {
    if (p.selection) setInput(t("Bitte prüfe diese Auswahl:\n{0}", p.selection));
  }, [p.selection]);
  useEffect(() => {
    // A question just asked is always shown, and so is the chat of a project just opened.
    if (p.messages.length !== count.current) atEnd.current = true;
    count.current = p.messages.length;
    if (scroll.current && atEnd.current) scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [p.messages, p.check]);
  const submit = (text = input) => {
    if (!text.trim() || p.busy || p.check) return;
    if (!p.apiReady) {
      p.onSettings();
      return;
    }
    p.onSend(text, images);
    setInput("");
    setImages([]);
    setUploadError("");
  };
  const attach = async (list: File[]) => {
    const read = await Promise.allSettled(list.map(readChatImage));
    const added = read.flatMap((item) => (item.status === "fulfilled" ? [item.value] : []));
    const refused = read.find((item) => item.status === "rejected")?.reason as unknown;
    const all = [
      ...images,
      // Chosen twice, a picture still goes out once.
      ...added.filter(
        (item, index) =>
          !images.some((other) => other.file === item.file) &&
          added.findIndex((other) => other.file === item.file) === index,
      ),
    ];
    setImages(all.slice(0, MAX_CHAT_IMAGES));
    setUploadError(
      refused
        ? refused instanceof Error
          ? refused.message
          : t("Das Bild konnte nicht gelesen werden.")
        : all.length > MAX_CHAT_IMAGES
          ? t("Pro Nachricht gehen höchstens {0} Bilder mit.", MAX_CHAT_IMAGES)
          : "",
    );
  };
  /**
   * Puts an earlier question back into the field with its images. The conversation below it stays,
   * because its answers hold the changes made to the document and the way to undo them.
   */
  const editAgain = async (message: Message) => {
    const names = imagesOf(message);
    const read = await Promise.allSettled(
      names.map(async (name) => {
        const url = p.files[name];
        if (!isImageDataUrl(url)) throw new Error(name);
        const blob = dataUrlToBlob(url);
        const file = new File([blob], name.split("/").pop() ?? name, { type: blob.type });
        return readChatImage(file);
      }),
    );
    const found = read.flatMap((item) => (item.status === "fulfilled" ? [item.value] : []));
    const field = composer.current;
    const draft = field?.value ?? "";
    setInput(message.content);
    setImages(found);
    setUploadError(
      found.length < names.length
        ? t("Ein Bild dieser Frage liegt nicht mehr im Projekt. Bitte hänge es neu an.")
        : "",
    );
    if ((draft.trim() && draft !== message.content) || images.length)
      toast(t("Dein Entwurf wurde ersetzt."), {
        // Below it would cover the field and the button to send.
        position: "top-center",
        action: {
          label: t("Zurückholen"),
          onClick: () => {
            setInput(draft);
            setImages(images);
            setUploadError("");
          },
        },
      });
    requestAnimationFrame(() => {
      if (!field) return;
      field.focus();
      field.setSelectionRange(field.value.length, field.value.length);
      field.scrollTop = field.scrollHeight;
    });
  };
  return (
    <section className="chat-pane" aria-label={t("KI-Assistent")}>
      <div className="chat-header">
        <div>
          <span className="ai-mark">
            <Sparkles size={13} />
          </span>
          <strong>{t("Wissenschaftlicher Assistent")}</strong>
          <span className="beta-label">{t("KI")}</span>
        </div>
        <button className="icon-button" aria-label={t("KI-Chat einklappen")} onClick={p.onCollapse}>
          <Minus size={15} />
        </button>
      </div>
      <div
        className="chat-scroll"
        ref={scroll}
        onScroll={({ currentTarget: box }) => {
          atEnd.current = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
        }}
      >
        {p.messages.length === 0 ? (
          <div className="welcome-message">
            <div className="assistant-label">
              <Sparkles size={13} />{t("LaTeX AI")}<span>{t("Bereit zum gemeinsamen Denken")}</span>
            </div>
            <p>{t("Gute Forschung beginnt mit guten Fragen.")}</p>
            <p className="welcome-secondary">{t("Ich unterstütze dich bei Argumentation, Methodik und LaTeX — vom ersten Gedanken bis zum fertigen Paper.")}</p>
            {!p.apiReady && (
              <div className="ai-start">
                <p>
                  {p.freeOffer
                    ? t("Du kannst die KI jeden Tag ein paar Mal kostenlos benutzen, ohne eigenen Schlüssel.")
                    : t("Die KI läuft mit deinem eigenen Zugang. Einen kostenlosen hast du in drei Schritten.")}
                </p>
                <button className="primary-button" onClick={p.onSettings}>{t("KI kostenlos einrichten")}</button>
              </div>
            )}
            {p.example && (
              <DiffCard
                diff={p.example}
                bib={bib}
                files={p.files}
                onApply={p.onApply}
                onRevert={p.onRevert}
                onCrossref={p.onCrossref}
              />
            )}
            <div className="starter-chips">
              <button onClick={() => submit(t("Prüfe meine Argumentation in der Einleitung."))}>
                <MessageSquare size={12} />{t("Argumentation prüfen")}</button>
              <button
                onClick={() =>
                  submit(t("Prüfe alle Zitationen im Kontext und benenne fehlende Quellen."))
                }
              >
                <ShieldAlert size={12} />{t("Quellen hinterfragen")}</button>
            </div>
          </div>
        ) : (
          p.messages.map((m, index) => {
            const parsed = parsedMessage(m);
            return (
              <div key={index} className={`chat-message ${m.role}`}>
                <div className="message-label">
                  {m.role === "assistant" ? (
                    <>
                      <Sparkles size={12} />{t("LaTeX AI")}</>
                  ) : (
                    t("Du")
                  )}
                  {m.role === "user" && !m.app && (
                    <button
                      className="context-more message-edit"
                      title={t("Holt die Frage ins Eingabefeld zurück. Der bisherige Verlauf bleibt.")}
                      onClick={() => void editAgain(m)}
                    >
                      <Pencil size={10} />
                      {t("Bearbeiten und neu senden")}
                    </button>
                  )}
                </div>
                {imagesOf(m).map((name) => (
                  <div className="message-image" key={name}>
                    {isImageDataUrl(p.files[name]) ? (
                      <img src={p.files[name]} alt={name} />
                    ) : (
                      <ImagePlus size={12} />
                    )}
                    <span>{name}</span>
                  </div>
                ))}
                {m.passages && m.passages.length > 0 && (
                  <div className="message-passages">
                    <span>{t("Aus deinen Quellen-PDFs:")}</span>
                    {m.passages
                      .filter((item) => p.files[item.file] !== undefined)
                      .map((item) => (
                        <button
                          key={`${item.file}-${item.page}`}
                          className="context-more"
                          title={t("Seite öffnen")}
                          onClick={() => p.onSource(item.file, item.page)}
                        >
                          <FileText size={10} />
                          {item.file.split("/").pop()}, {t("S. {0}", item.page)}
                        </button>
                      ))}
                  </div>
                )}
                <div className="message-text">
                  {parsed.text ||
                    (p.busy && index === p.messages.length - 1
                      ? t("Denkt …")
                      : parsed.diffs.length
                        ? t("Hier sind die Änderungen.")
                        : t("Keine Antwort."))}
                  {p.busy && index === p.messages.length - 1 && <span className="stream-cursor" />}
                </div>
                {m.pdfCheck && <PdfCheckSteps steps={m.pdfCheck.steps} />}
                {m.changes && m.changes.length > 0 && (
                  <ChangeReview
                    hunks={m.changes}
                    files={p.files}
                    onSet={p.onSetHunks}
                    onJump={p.onJump}
                  />
                )}
                {parsed.diffs.map((d, i) => m.changes && !m.failed?.includes(i) ? null : (
                  <DiffCard
                    key={`${index}-${i}`}
                    diff={d}
                    bib={bib}
                    files={p.files}
                    onApply={(diff) => p.onApply(diff, { message: index, edit: i })}
                    onRevert={p.onRevert}
                    onCrossref={p.onCrossref}
                    onRetry={() =>
                      submit(
                        t(
                          "Deine Änderung „{0}“ an {1} passte nicht zum aktuellen Text. Bitte setze sie noch einmal um, auf Grundlage der Datei, wie sie jetzt ist.",
                          d.title || d.reason || d.file,
                          d.file,
                        ),
                      )
                    }
                  />
                ))}
                {parsed.incomplete && !(p.busy && index === p.messages.length - 1) && (
                  <p className="inline-warning">{t("Die Antwort wurde zu lang und bricht mitten in einer Änderung ab. Bitte um einen kleineren Schritt.")}</p>
                )}
                {(m.checks || (p.checking && index === p.messages.length - 1)) && (
                  <CiteChecks
                    checks={m.checks ?? []}
                    busy={p.checking && index === p.messages.length - 1}
                    files={p.files}
                    onAdd={p.onAddSource}
                    onRemove={p.onRemoveCite}
                    onSearch={p.onCrossref}
                  />
                )}
                {!p.busy && parsed.suggestions.length > 0 && (
                  <div className="followup-chips">
                    {parsed.suggestions.map((s) => (
                      <button key={s} onClick={() => submit(s)}>
                        {s}
                        <ArrowUp size={11} />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
        {p.check && <PdfCheckProgress check={p.check} onStop={p.onStop} />}
      </div>
      <div className="chat-composer-area">
        {p.free && (
          <p className="free-left" role="status">
            {t("Kostenlose KI: noch {0} von {1} Anfragen heute.", p.free.left ?? p.free.limit, p.free.limit)}{" "}
            <button className="text-button" onClick={p.onSettings}>{t("Eigenen Schlüssel eintragen")}</button>
          </p>
        )}
        <div className="context-row">
          <span>{t("Kontext")}</span>
          <button
            className={p.auto ? "context-pill active" : "context-pill"}
            aria-pressed={Boolean(p.auto)}
            title={t("Die KI liest passende Abschnitte, Labels, Gliederung und Literatur von selbst mit")}
            onClick={() => p.onAuto(!p.auto)}
          >
            <Sparkles size={10} />{t("Automatisch")}</button>
          {Object.keys(p.files)
            .filter((f) => /\.(tex|bib)$/.test(f))
            .sort(byFileName)
            .map((name) => (
              <button
                key={name}
                className={
                  p.context.includes(name)
                    ? "context-pill active"
                    : autoFiles.has(name) || (p.auto && name.endsWith(".bib"))
                      ? "context-pill included"
                      : "context-pill"
                }
                onClick={() => p.onContext(name)}
                aria-pressed={p.context.includes(name)}
                title={p.auto ? t("Anklicken, damit diese Datei Vorrang hat") : undefined}
              >
                <FileCode2 size={10} />
                {name.split("/").pop()}
                {p.context.includes(name) ? <Check size={10} /> : <Plus size={10} />}
              </button>
            ))}
          {p.auto && (
            <button className="context-more" aria-expanded={showParts} onClick={() => setShowParts(!showParts)}>
              {p.auto.omitted
                ? t("{0} Ausschnitte, {1} Abschnitte nur als Gliederung", p.auto.parts.length, p.auto.omitted)
                : t("Ganzes Projekt")}
              {showParts ? <ChevronDown size={10} /> : <ChevronRight size={10} />}
            </button>
          )}
        </div>
        {p.auto && showParts && (
          <ul className="context-parts">
            {p.auto.parts.map((part) => (
              <li key={`${part.file}:${part.from}`}>
                <button onClick={() => p.onJump(part.file, part.from)}>
                  {part.file}
                  {part.whole ? "" : t(" · Zeilen {0}–{1}", part.from, part.to)}
                  {!part.whole && part.title ? ` · ${part.title}` : ""}
                </button>
              </li>
            ))}
            {p.auto.bibEntries > 0 && (
              <li>
                {bibFile(p.files)} · {p.auto.bibEntries === 1 ? t("1 Quelle") : t("{0} Quellen", p.auto.bibEntries)}
              </li>
            )}
          </ul>
        )}
        {brief && (
          <div className="prompt-brief">
            <button
              className="context-more"
              aria-expanded={showBrief}
              title={t("Die App ergänzt deine Nachricht um diese Hinweise, ohne eine weitere KI-Anfrage. Deine Worte haben Vorrang.")}
              onClick={() => setShowBrief(!showBrief)}
            >
              <Sparkles size={10} />
              {t("Verstanden als: {0}", t(brief.label))}
              {brief.place && ` · ${brief.place}`}
              {showBrief ? <ChevronDown size={10} /> : <ChevronRight size={10} />}
            </button>
            {showBrief && (
              <ul className="context-parts">
                {brief.lines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        <div className="chat-composer">
          {images.length > 0 && (
            <div className="image-attachments">
              {images.map((image) => (
                <div className="image-attachment" key={image.file}>
                  <img src={image.file} alt="" />
                  <span>{image.name}</span>
                  <button
                    aria-label={t("Bild {0} entfernen", image.name)}
                    onClick={() => setImages(images.filter((other) => other !== image))}
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
          <textarea
            ref={composer}
            aria-label={t("Nachricht an KI")}
            placeholder={
              p.messages.some((m) => m.role === "user" && !m.app)
                ? t("Frage stellen … (↑ holt frühere Fragen zurück)")
                : t("Frage stellen oder eine Idee weiterdenken …")
            }
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              recall(e);
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
          />
          <div className="composer-tools">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="mode-button">
                  <span className="mode-dot" />
                  {t(p.mode)}
                  <ChevronDown size={11} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                {["Co-Autor", "Gutachter (Streng)", "LaTeX / TikZ"].map((mode) => (
                  <DropdownMenuItem key={mode} onSelect={() => p.onMode(mode)}>
                    {t(mode)}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <button
              className="mode-button"
              aria-pressed={p.reviewFirst}
              title={t("Umschalten, ob Änderungen sofort ins Dokument gehen")}
              onClick={() => p.onReviewFirst(!p.reviewFirst)}
            >
              {p.reviewFirst ? <ShieldAlert size={11} /> : <Check size={11} />}
              {p.reviewFirst ? t("Erst prüfen") : t("Direkt einsetzen")}
            </button>
            <button
              className="mode-button"
              aria-pressed={p.pdfCheck}
              title={t("Nach jeder Änderung das echte PDF erstellen und Fehler korrigieren. {0}", checkCost())}
              onClick={() => p.onPdfCheck(!p.pdfCheck)}
            >
              {p.pdfCheck ? <FileCheck2 size={11} /> : <FileX2 size={11} />}
              {p.pdfCheck ? t("PDF-Prüfung an") : t("PDF-Prüfung aus")}
            </button>
            <span className="status-spacer" />
            <button
              className="icon-button"
              aria-label={t("Bilder für KI auswählen")}
              title={t("Bis zu {0} Bilder anhängen: ins Dokument einfügen, in LaTeX umwandeln oder dazu fragen", MAX_CHAT_IMAGES)}
              disabled={images.length >= MAX_CHAT_IMAGES}
              onClick={() => imageInput.current?.click()}
            >
              <ImagePlus size={16} />
            </button>
            {p.busy || p.check ? (
              <button className="send-button" aria-label={t("Stopp")} onClick={p.onStop}>
                <Square size={13} />
              </button>
            ) : (
              <button
                className="send-button"
                aria-label={t("Nachricht senden")}
                onClick={() => submit()}
                disabled={!input.trim()}
              >
                <ArrowUp size={17} />
              </button>
            )}
          </div>
        </div>
        <div className="chat-disclaimer">
          {uploadError || (p.reviewFirst
              ? t("Änderungen warten im Chat, bis du sie übernimmst.")
              : t("Änderungen setzt die KI direkt ein. Jede einzelne lässt sich im Chat zurücknehmen."))}
          {!uploadError && p.pdfCheck && t(" Danach prüft LaTeX das PDF. {0}", checkCost())}
        </div>
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          multiple
          className="hidden"
          ref={imageInput}
          onChange={(e) => {
            const list = Array.from(e.target.files ?? []);
            e.target.value = "";
            if (list.length) void attach(list);
          }}
        />
      </div>
    </section>
  );
}
