import { useRef } from "react";
import { Image, SquareDashed, Upload } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { t } from "@/lib/i18n";
import { IMAGE_ACCEPT, isImageFile, isPrintOnlyFigure } from "@/services/assets";

/** Puts a picture of the project or of the computer into the text as a figure. */
export function FigureMenu(p: {
  files: Record<string, string>;
  disabled: boolean;
  onImage: (name: string) => void;
  onUpload: (files: File[]) => void;
  onFrame: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const images = Object.keys(p.files).filter(isImageFile);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            className="icon-button"
            aria-label={t("Abbildung")}
            title={t("Abbildung")}
            disabled={p.disabled}
          >
            <Image size={13} />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="figure-menu w-64">
          <DropdownMenuItem onSelect={() => input.current?.click()}>
            <Upload />
            {t("Bild vom Computer")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={p.onFrame}>
            <SquareDashed />
            {t("Leeres Abbildungsgerüst")}
          </DropdownMenuItem>
          {images.length > 0 && <DropdownMenuSeparator />}
          {images.map((name) => (
            <DropdownMenuItem key={name} title={name} onSelect={() => p.onImage(name)}>
              {isPrintOnlyFigure(name) ? <Image /> : <img src={p.files[name]} alt="" />}
              <span>{name}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <input
        ref={input}
        type="file"
        accept={IMAGE_ACCEPT}
        multiple
        className="hidden"
        aria-label={t("Bilddateien auswählen")}
        onChange={(event) => {
          const list = [...(event.target.files ?? [])];
          event.target.value = "";
          if (list.length) p.onUpload(list);
        }}
      />
    </>
  );
}
