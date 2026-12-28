import { AtSign } from "lucide-react";
import { t } from "@/lib/i18n";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Mention } from "@/services/mentions";
import { when } from "./CollabPanel";

/** Where this person was mentioned, in all projects. */
export function MentionsMenu(p: {
  list: Mention[];
  unread: Set<string>;
  title: (projectId: string) => string;
  onOpen: (mention: Mention) => void;
  onReadAll: () => void;
}) {
  if (!p.list.length) return null;
  const count = p.unread.size;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          className="privacy-button collab-button mentions-button"
          title={t("Erwähnungen")}
          aria-label={count ? t("Erwähnungen, neu: {0}", count) : t("Erwähnungen")}
        >
          <AtSign size={13} />
          {count > 0 && <span className="unread">{count}</span>}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="mentions-menu">
        {p.list.map((item) => (
          <DropdownMenuItem
            key={item.id}
            data-unread={p.unread.has(item.id)}
            onSelect={() => p.onOpen(item)}
          >
            <div>
              <p>
                <strong>{item.author}</strong> · {p.title(item.projectId)} · {when(item.createdAt)}
              </p>
              <p>{item.body}</p>
            </div>
          </DropdownMenuItem>
        ))}
        {count > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={p.onReadAll}>
              {t("Alle als gelesen markieren")}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
