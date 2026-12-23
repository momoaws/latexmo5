import { useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  FileCode2,
  LoaderCircle,
  Search,
  ShieldAlert,
  ShieldCheck,
  Undo2,
} from "lucide-react";
import { hunkState, type Hunk } from "@/services/changes";
import { projectBib, type CiteCheck } from "@/services/cite-guard";
import { bibKeys } from "@/services/citations";

/** Every line an answer changes, by file, with a switch for each place. */
export function ChangeReview({
  hunks,
  files,
  onSet,
  onJump,
}: {
  hunks: Hunk[];
  files: Record<string, string>;
  onSet: (hunks: Hunk[], applied: boolean) => void;
  onJump: (file: string, line: number) => void;
}) {
  const [closed, setClosed] = useState<string[]>([]);
  const states = hunks.map((hunk) => hunkState(files, hunk));
  const names = [...new Set(hunks.map((hunk) => hunk.file))];
  const open = hunks.filter((_, i) => states[i] === "open");
  const applied = hunks.filter((_, i) => states[i] === "applied");
  const count = (list: Hunk[], side: "after" | "before") =>
    list.reduce((sum, hunk) => sum + hunk[side].length, 0);
  return (
    <div className="change-review" aria-label="Änderungen der KI">
      <div className="change-summary">
        <strong>
          {hunks.length === 1 ? "1 Änderung" : `${hunks.length} Änderungen`} in{" "}
          {names.length === 1 ? "1 Datei" : `${names.length} Dateien`}
        </strong>
        <span className="added">+{count(hunks, "after")}</span>
        <span className="removed">−{count(hunks, "before")}</span>
        <span className="status-spacer" />
        {open.length > 0 && (
          <button onClick={() => onSet(open, true)}>
            <Check size={12} />
            {applied.length ? "Rest übernehmen" : "Alle übernehmen"}
          </button>
        )}
        {applied.length > 0 && (
          <button onClick={() => onSet(applied, false)}>
            <Undo2 size={12} />
            {open.length ? "Rest zurücknehmen" : "Alle zurücknehmen"}
          </button>
        )}
      </div>
      {names.map((name) => {
        const shut = closed.includes(name);
        const own = hunks.filter((hunk) => hunk.file === name);
        return (
          <div key={name} className="change-file">
            <button
              className="change-file-name"
              aria-expanded={!shut}
              onClick={() => setClosed(shut ? closed.filter((n) => n !== name) : [...closed, name])}
            >
              {shut ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
              <FileCode2 size={12} />
              <span>{name}</span>
              {own[0]?.created && <em>neu</em>}
              <span className="added">+{count(own, "after")}</span>
              <span className="removed">−{count(own, "before")}</span>
            </button>
            {!shut &&
              hunks.map((hunk, index) => {
                if (hunk.file !== name) return null;
                const state = states[index];
                return (
                  <div key={index} className={`change-hunk ${state}`}>
                    <pre>
                      {hunk.lead.slice(-1).map((text, i) => (
                        <span key={`l${i}`}>{`  ${text}`}</span>
                      ))}
                      {hunk.before.map((text, i) => (
                        <span key={`b${i}`} className="line-removed">{`− ${text}`}</span>
                      ))}
                      {hunk.after.map((text, i) => (
                        <span key={`a${i}`} className="line-added">{`+ ${text}`}</span>
                      ))}
                      {hunk.tail.slice(0, 1).map((text, i) => (
                        <span key={`t${i}`}>{`  ${text}`}</span>
                      ))}
                    </pre>
                    <div className="change-actions">
                      <button onClick={() => onJump(hunk.file, hunk.line)}>
                        Zeile {hunk.line}
                      </button>
                      <span className="status-spacer" />
                      {state === "stale" ? (
                        <span>Inzwischen bearbeitet</span>
                      ) : state === "applied" ? (
                        <>
                          <span className="added">
                            <Check size={11} />
                            Übernommen
                          </span>
                          <button onClick={() => onSet([hunk], false)}>
                            <Undo2 size={11} />
                            Zurücknehmen
                          </button>
                        </>
                      ) : (
                        <button className="strong" onClick={() => onSet([hunk], true)}>
                          <Check size={11} />
                          Übernehmen
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
          </div>
        );
      })}
    </div>
  );
}

/** What the registers say about the sources an answer brought in. */
export function CiteChecks({
  checks,
  busy,
  files,
  onAdd,
  onRemove,
  onSearch,
}: {
  checks: CiteCheck[];
  busy: boolean;
  files: Record<string, string>;
  onAdd: (check: CiteCheck) => void;
  onRemove: (key: string) => void;
  onSearch: (query: string) => void;
}) {
  if (busy)
    return (
      <div className="cite-checks">
        <p>
          <LoaderCircle className="animate-spin" size={12} />
          Neue Quellen werden in Crossref, arXiv und PubMed nachgeschlagen …
        </p>
      </div>
    );
  if (!checks.length) return null;
  const known = bibKeys(projectBib(files));
  return (
    <div className="cite-checks" aria-label="Quellenprüfung">
      {checks.map((check) => {
        const good = check.status === "bestätigt";
        return (
          <div key={check.key} className={good ? "cite-check good" : "cite-check bad"}>
            {good ? <ShieldCheck size={13} /> : <ShieldAlert size={13} />}
            <div>
              <strong>{check.key}</strong> · {check.status}
              <p>{check.detail}</p>
              <div className="change-actions">
                {check.record && (!good || !known.has(check.key)) && (
                  <button className="strong" onClick={() => onAdd(check)}>
                    <Check size={11} />
                    {good ? "In .bib übernehmen" : "Gefundene Quelle übernehmen"}
                  </button>
                )}
                {good && known.has(check.key) && <span className="added">In der .bib-Datei</span>}
                {!good && (
                  <>
                    <button onClick={() => onSearch(check.key.replace(/[_:-]+/g, " "))}>
                      <Search size={11} />
                      Quelle suchen
                    </button>
                    <button onClick={() => onRemove(check.key)}>
                      <Undo2 size={11} />
                      Beleg entfernen
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
