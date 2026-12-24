import { useState } from "react";
import { Table } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { t } from "@/lib/i18n";

const ROWS = 8;
const COLUMNS = 8;

/** Chooses the size of a new table in a grid; arrow keys work like in the grid of a word processor. */
export function TableMenu(p: {
  disabled: boolean;
  onTable: (rows: number, columns: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [size, setSize] = useState({ rows: 3, columns: 3 });
  const pick = () => {
    setOpen(false);
    p.onTable(size.rows, size.columns);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          className="icon-button"
          aria-label={t("Tabelle")}
          title={t("Tabelle")}
          disabled={p.disabled}
        >
          <Table size={13} />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="editor-popover w-auto"
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <button
          type="button"
          className="table-size"
          aria-label={t("Tabelle mit {0} Zeilen und {1} Spalten einfügen", size.rows, size.columns)}
          onClick={pick}
          onKeyDown={(event) => {
            const step = {
              ArrowUp: [-1, 0],
              ArrowDown: [1, 0],
              ArrowLeft: [0, -1],
              ArrowRight: [0, 1],
            }[event.key];
            if (!step) return;
            event.preventDefault();
            setSize({
              rows: Math.min(ROWS, Math.max(1, size.rows + (step[0] ?? 0))),
              columns: Math.min(COLUMNS, Math.max(1, size.columns + (step[1] ?? 0))),
            });
          }}
        >
          {Array.from({ length: ROWS * COLUMNS }, (_, index) => {
            const row = Math.floor(index / COLUMNS) + 1;
            const column = (index % COLUMNS) + 1;
            return (
              <span
                key={index}
                className={row <= size.rows && column <= size.columns ? "on" : ""}
                onPointerEnter={() => setSize({ rows: row, columns: column })}
                onPointerDown={() => setSize({ rows: row, columns: column })}
              />
            );
          })}
        </button>
        <p>{t("{0} Zeilen × {1} Spalten", size.rows, size.columns)}</p>
      </PopoverContent>
    </Popover>
  );
}
