import { useId, useRef, useState } from "react";
import { t } from "@/lib/i18n";
import { matchPeople, mentionName, mentionParts, mentionQuery } from "@/services/mentions";
import { peerColor, peerInitials } from "@/services/presence";
import type { Person } from "@/services/project-people";

const MOST = 6;

/** A text field that offers the members of the project behind an @. */
export function MentionField(p: {
  value: string;
  onChange: (value: string) => void;
  /** Somebody was picked from the list; tells two people of the same name apart. */
  onPick: (person: Person) => void;
  people: Person[];
  label: string;
  placeholder: string;
  className: string;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const [open, setOpen] = useState<{ from: number; query: string } | null>(null);
  const [at, setAt] = useState(0);
  const found = open ? matchPeople(p.people, open.query).slice(0, MOST) : [];
  const shown = found.length > 0;
  const look = (box: HTMLTextAreaElement) => {
    const next =
      box.selectionStart === box.selectionEnd ? mentionQuery(box.value, box.selectionStart) : null;
    if (next?.query !== open?.query) setAt(0);
    setOpen(next);
  };
  const pick = (person: Person) => {
    const box = field.current;
    if (!box || !open) return;
    const name = `@${mentionName(person.name)} `;
    const rest = p.value.slice(box.selectionStart).replace(/^ /, "");
    p.onChange(p.value.slice(0, open.from) + name + rest);
    p.onPick(person);
    setOpen(null);
    const cursor = open.from + name.length;
    requestAnimationFrame(() => {
      box.focus();
      box.setSelectionRange(cursor, cursor);
    });
  };
  return (
    <div className="mention-field">
      <textarea
        ref={field}
        className={p.className}
        aria-label={p.label}
        placeholder={p.placeholder}
        value={p.value}
        autoFocus
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={shown}
        aria-controls={shown ? id : undefined}
        aria-activedescendant={shown ? `${id}-${at}` : undefined}
        onChange={(event) => {
          p.onChange(event.target.value);
          look(event.target);
        }}
        onClick={(event) => look(event.currentTarget)}
        onBlur={() => setOpen(null)}
        onKeyDown={(event) => {
          if (!shown || event.nativeEvent.isComposing) return;
          const person = found[at];
          if (event.key === "ArrowDown") setAt((at + 1) % found.length);
          else if (event.key === "ArrowUp") setAt((at + found.length - 1) % found.length);
          else if ((event.key === "Enter" || event.key === "Tab") && person) pick(person);
          else if (event.key === "Escape") setOpen(null);
          else return;
          event.preventDefault();
        }}
      />
      {shown && (
        <ul className="mention-list" id={id} role="listbox" aria-label={t("Mitglieder erwähnen")}>
          {found.map((person, index) => (
            <li
              key={person.id}
              id={`${id}-${index}`}
              role="option"
              aria-selected={index === at}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pick(person)}
            >
              <span
                className="peer-dot"
                style={{ backgroundColor: peerColor(person.id) }}
                aria-hidden="true"
              >
                {peerInitials(person.name)}
              </span>
              {person.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A comment with the people it mentions picked out. */
export function CommentText({ body, userId }: { body: string; userId: string }) {
  return (
    <>
      {mentionParts(body).map((part, index) =>
        part.userId ? (
          <span key={index} className={part.userId === userId ? "mention me" : "mention"}>
            {part.text}
          </span>
        ) : (
          part.text
        ),
      )}
    </>
  );
}
