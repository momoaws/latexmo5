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
  const main = files[findMainFile(files)] ?? "";
  const text = files[file] ?? "";
  // The opening of a long file is enough to recognise its language.
  const detected = useMemo(() => documentLanguage(main, text.slice(0, 20_000)), [main, text]);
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
    toast.success(`„${word}“ steht jetzt in deinem Wörterbuch`);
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
    ? "Rechtschreibung nicht verfügbar"
    : !language
      ? "Rechtschreibung aus"
      : count
        ? `${count} Schreibfehler · ${LABEL[language]}`
        : `Rechtschreibung · ${LABEL[language]}`;
  const options: Array<{ id: SpellChoice; label: string }> = [
    {
      id: "auto",
      label: `Automatisch (${detected === "other" ? "Sprache ohne Wörterbuch" : LABEL[detected]})`,
    },
    { id: "de", label: "Deutsch" },
    { id: "en", label: "Englisch" },
    { id: "off", label: "Aus" },
  ];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="spell-button" data-found={count > 0 && !failed} aria-label={`Rechtschreibprüfung: ${summary}`}>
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
          <ArrowDown />
          Nächster Fehler
          <span className="ml-auto text-muted-foreground">F7</span>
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
              <DropdownMenuSubTrigger>Eigenes Wörterbuch ({own.length})</DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="max-h-72 overflow-y-auto">
                <DropdownMenuLabel className="text-xs">Anklicken entfernt ein Wort</DropdownMenuLabel>
                {own.map((word) => (
                  <DropdownMenuItem
                    key={word}
                    aria-label={`${word} entfernen`}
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
        <p className="spell-note">
          Geprüft wird in deinem Browser. Dein Text wird dafür nicht verschickt.{" "}
          <a href="/lizenzen.txt" target="_blank" rel="noreferrer">
            Lizenzen der Wörterbücher
          </a>
        </p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
