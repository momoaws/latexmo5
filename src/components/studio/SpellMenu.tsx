import { t, useLanguage } from "@/lib/i18n";
import { useSettled } from "@/hooks/use-settled";
import { useEffect, useMemo, useRef, useState } from "react";
import type { EditorView } from "@codemirror/view";
import { ArrowDown, BookA, Check, ChevronDown, X } from "lucide-react";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { findMainFile } from "@/services/migrate";
import {
  loadOwnWords,
  loadSpellChoice,
  saveOwnWords,
  saveSpellChoice,
  type SpellChoice,
} from "@/services/spell";
import { documentLanguage, type SpellLanguage } from "@/services/spell-text";
import { nextMisspelling, setSpellConfig } from "./spell-marks";

const LABEL: Record<SpellLanguage, string> = { de: "Deutsch", en: "Englisch" };

/** The spelling check of the open file: its language, the visitor's own words and the count. */
export function useSpellCheck(
  view: EditorView | null,
  file: string,
  files: Record<string, string>,
  readOnly: boolean,
) {
  const [choice, setChoice] = useState<SpellChoice>(loadSpellChoice);
  const [own, setOwn] = useState(loadOwnWords);
  const [count, setCount] = useState(0);
  const [failed, setFailed] = useState(false);
  const active = file.endsWith(".tex") && !readOnly;
  const name = findMainFile(files);
  const main = useSettled(files[name] ?? "", 400, name);
  // The opening of a long file is enough to recognise its language.
  const text = (files[file] ?? "").slice(0, 20_000);
  const spoken = useLanguage();
  const detected = useMemo(() => documentLanguage(main, text, spoken), [main, text, spoken]);
  const language = choice === "auto" ? (detected === "other" ? null : detected) : choice === "off" ? null : choice;

  useEffect(() => {
    if (!view || !active) return;
    setFailed(false);
    view.dispatch({
      effects: setSpellConfig.of(language ? { language, mixed: choice === "auto", own } : null),
    });
  }, [view, active, language, choice, own]);

  const learn = useRef<(word: string) => void>(() => undefined);
  learn.current = (word) => {
    const next = [...new Set([...loadOwnWords(), word])].sort((a, b) => a.localeCompare(b, "de"));
    saveOwnWords(next);
    setOwn(next);
    toast.success(t("„{0}“ steht jetzt in deinem Wörterbuch", word));
  };
  const handlers = useMemo(
    () => ({
      onCount: setCount,
      onLearn: (word: string) => learn.current(word),
      onFail: () => setFailed(true),
    }),
    [],
  );

  return {
    active,
    handlers,
    choice,
    choose: (next: SpellChoice) => {
      setChoice(next);
      saveSpellChoice(next);
    },
    detected,
    language,
    count,
    failed,
    own,
    forget: (word: string) => {
      const next = loadOwnWords().filter((item) => item !== word);
      saveOwnWords(next);
      setOwn(next);
    },
  };
}

export function SpellMenu({
  spell,
  view,
}: {
  spell: ReturnType<typeof useSpellCheck>;
  view: EditorView | null;
}) {
  const { choice, language, count, failed, detected, own } = spell;
  const goNext = useRef(false);
  const summary = failed
    ? t("Rechtschreibung nicht verfügbar")
    : !language
      ? t("Rechtschreibung aus")
      : count
        ? `${count === 1 ? t("1 Schreibfehler") : t("{0} Schreibfehler", count)} · ${t(LABEL[language])}`
        : `${t("Rechtschreibung")} · ${t(LABEL[language])}`;
  const options: Array<{ id: SpellChoice; label: string }> = [
    {
      id: "auto",
      label: t("Automatisch ({0})", detected === "other" ? t("Sprache ohne Wörterbuch") : t(LABEL[detected])),
    },
    { id: "de", label: t("Deutsch") },
    { id: "en", label: t("Englisch") },
    { id: "off", label: t("Aus") },
  ];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="spell-button" data-found={count > 0 && !failed} aria-label={t("Rechtschreibprüfung: {0}", summary)}>
          <BookA size={11} />
          {summary}
          <ChevronDown size={9} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-64"
        onCloseAutoFocus={(event) => {
          // The menu would take the focus back from the word it just showed.
          if (!goNext.current) return;
          goNext.current = false;
          event.preventDefault();
          if (view) nextMisspelling(view);
        }}
      >
        <DropdownMenuItem disabled={!count} onSelect={() => (goNext.current = true)}>
          <ArrowDown />{t("Nächster Fehler")}<span className="ml-auto text-muted-foreground">F7</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {options.map((option) => (
          <DropdownMenuItem
            key={option.id}
            role="menuitemradio"
            aria-checked={choice === option.id}
            onSelect={() => spell.choose(option.id)}
          >
            <Check className={choice === option.id ? "" : "opacity-0"} />
            {option.label}
          </DropdownMenuItem>
        ))}
        {own.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>{t("Eigenes Wörterbuch ({0})", own.length)}</DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="max-h-72 overflow-y-auto">
                <DropdownMenuLabel className="text-xs">{t("Anklicken entfernt ein Wort")}</DropdownMenuLabel>
                {own.map((word) => (
                  <DropdownMenuItem
                    key={word}
                    aria-label={t("{0} entfernen", word)}
                    onSelect={(event) => {
                      event.preventDefault();
                      spell.forget(word);
                    }}
                  >
                    <X />
                    {word}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          </>
        )}
        <DropdownMenuSeparator />
        <p className="spell-note">{t("Geprüft wird in deinem Browser. Dein Text wird dafür nicht verschickt.")}{" "}<a href="/lizenzen.txt" target="_blank" rel="noreferrer">{t("Lizenzen der Wörterbücher")}</a>
        </p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
