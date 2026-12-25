import { describe, expect, it } from "vitest";
import { en } from "../lib/i18n-en";
import {
  IMAGE_TASKS,
  chatImageName,
  chatImageNames,
  hasCameraData,
  imageNote,
  imageWish,
  meansLastImages,
  planWithImages,
} from "../services/chat-image";
import { parseAssistant, type ProposedDiff } from "../services/gemini";

const file = "data:image/png;base64,AAAA";
const main =
  "\\documentclass{article}\n\\usepackage[utf8]{inputenc}\n\\begin{document}\n\\section{Aufbau}\nDer Versuch steht im Labor.\n\\section{Fazit}\nEnde.\n\\end{document}\n";
const files = { "main.tex": main };
const image = {
  images: [{ name: "aufbau.png", file }],
  wish: "insert" as const,
  target: "main.tex",
};
const figure = (path: string) =>
  `\\begin{figure}[htbp]\n\\includegraphics[width=0.8\\textwidth]{${path}}\n\\caption{Der Aufbau}\n\\label{fig:aufbau}\n\\end{figure}`;
const edit = (original: string, replacement: string): ProposedDiff => ({
  file: "main.tex",
  title: "",
  original,
  replacement,
  reason: "",
});

describe("images from the chat", () => {
  it("tells a plain request to add the image from everything else", () => {
    for (const text of [
      "füge das hinzu",
      "Füg das Bild ein",
      "bitte hinzufügen",
      "bau das Foto in die Einleitung ein",
      "add this image",
    ])
      expect(imageWish(text), text).toBe("insert");
    for (const text of [
      "füge das Bild unter der Tabelle ein",
      "füge das Bild ein und schreib einen Text dazu",
      "Was zeigt das Bild?",
      "Wie füge ich das Bild ein?",
    ])
      expect(imageWish(text), text).toBe("open");
  });

  it("tells when only the content is wanted as LaTeX", () => {
    for (const text of [
      "füge die Formel ein",
      "Mach daraus eine Tabelle",
      "schreib die formel als latex in die einleitung",
      "wandle das in LaTeX um und füge es ein",
    ])
      expect(imageWish(text), text).toBe("convert");
    expect(Object.values(IMAGE_TASKS).filter(({ label }) => !(label in en))).toEqual([]);
  });

  it("knows when the image sent before is meant", () => {
    expect(meansLastImages("ok, füge es ein")).toBe(true);
    expect(meansLastImages("füge das Bild hinzu")).toBe(true);
    expect(meansLastImages("Füge eine Einleitung hinzu")).toBe(false);
    expect(meansLastImages("danke")).toBe(false);
  });

  it("names the file and forbids copying the content", () => {
    const note = imageNote(["aufbau.png"], "insert");
    expect(note).toContain("]{aufbau.png}");
    expect(note).toContain("nicht als Text");
    expect(note).not.toContain("ausdrücklich den Inhalt als LaTeX");
    expect(imageNote(["aufbau.png"], "open")).toContain("ausdrücklich den Inhalt als LaTeX");
  });

  it("puts the figure where the answer says and the image into the project", () => {
    const line = "Der Versuch steht im Labor.";
    const plan = planWithImages(files, [edit(line, `${line}\n\n${figure("aufbau.png")}`)], image);
    expect(plan.files["aufbau.png"]).toBe(file);
    expect(plan.files["main.tex"]).toContain("\\usepackage{graphicx}");
    expect(plan.files["main.tex"]?.indexOf("includegraphics")).toBeLessThan(
      plan.files["main.tex"]?.indexOf("Fazit") ?? 0,
    );
    // The image itself is never listed as changed text.
    expect(plan.hunks.every((hunk) => hunk.file === "main.tex")).toBe(true);
  });

  it("corrects an invented path and leaves other figures alone", () => {
    const withOther = { ...files, "alt.png": file + "BBBB" };
    const plan = planWithImages(
      withOther,
      [edit("Ende.", `Ende.\n${figure("images/aufbau")}\n${figure("alt.png")}`)],
      image,
    );
    expect(plan.files["main.tex"]).toContain("{aufbau.png}");
    expect(plan.files["main.tex"]).toContain("{alt.png}");
    expect(plan.files["main.tex"]).not.toContain("images/");
  });

  it("keeps the figure when its place does not exist", () => {
    const plan = planWithImages(files, [edit("Gibt es nicht", figure("aufbau.png"))], image);
    expect(plan.failed).toEqual([]);
    expect(plan.files["main.tex"]).toContain("\\caption{Der Aufbau}");
  });

  it("adds the image even when the answer only talks about it or copies its text", () => {
    const plan = planWithImages(files, [], image);
    expect(plan.files["main.tex"]).toContain("\\includegraphics[width=0.8\\textwidth]{aufbau.png}");
    expect(plan.files["aufbau.png"]).toBe(file);
  });

  it("keeps the image out when its content was wanted as LaTeX", () => {
    const formula = edit("Ende.", "Ende.\n\\begin{equation}a=b\\end{equation}");
    const plan = planWithImages(files, [formula], { ...image, wish: "open" });
    expect(plan.used).toEqual([]);
    expect(plan.files["aufbau.png"]).toBeUndefined();
    expect(plan.files["main.tex"]).toContain("a=b");
  });

  it("uses one name for the same image and a new one for another", () => {
    const chat = { name: "Mein Bild.png", file, input: { mimeType: "image/jpeg", data: "" } };
    expect(chatImageName(chat, files)).toBe("Mein-Bild.png");
    expect(chatImageName(chat, { "Mein-Bild.png": file })).toBe("Mein-Bild.png");
    expect(chatImageName(chat, { "Mein-Bild.png": "data:image/png;base64,CC" })).toBe(
      "Mein-Bild-2.png",
    );
  });

  it("gives every image of a message its own figure", () => {
    const two = {
      images: [
        { name: "aufbau.png", file },
        { name: "messung.jpg", file: file + "BB" },
        { name: "skizze.png", file: file + "CC" },
      ],
      wish: "insert" as const,
      target: "main.tex",
    };
    const line = "Der Versuch steht im Labor.";
    const plan = planWithImages(
      files,
      // A right name without its ending, an invented one, and the third image left out.
      [
        edit(line, `${line}\n${figure("messung")}\n${figure("image1.png")}`),
        edit("Gibt es nicht", figure("aufbau.png")),
      ],
      two,
    );
    const text = plan.files["main.tex"] ?? "";
    expect(text.match(/\\includegraphics\[[^\]]*\]\{[^}]*\}/g)).toEqual([
      "\\includegraphics[width=0.8\\textwidth]{messung.jpg}",
      "\\includegraphics[width=0.8\\textwidth]{skizze.png}",
      "\\includegraphics[width=0.8\\textwidth]{aufbau.png}",
    ]);
    expect(plan.used).toEqual(["aufbau.png", "messung.jpg", "skizze.png"]);
    expect(plan.failed).toEqual([]);
    expect(plan.files["skizze.png"]).toBe(file + "CC");
  });

  it("only adds the images an open request really uses", () => {
    const plan = planWithImages(files, [edit("Ende.", `Ende.\n${figure("b.png")}`)], {
      images: [
        { name: "a.png", file },
        { name: "b.png", file: file + "BB" },
      ],
      wish: "open",
      target: "main.tex",
    });
    expect(plan.used).toEqual(["b.png"]);
    expect(plan.files["a.png"]).toBeUndefined();
  });

  it("keeps two images of the same name apart and names both to the model", () => {
    const chat = (data: string) => ({ name: "bild.png", file: data, input: { mimeType: "image/jpeg", data: "" } });
    const names = chatImageNames([chat(file), chat(file + "BB")], files);
    expect(names).toEqual(["bild.png", "bild-2.png"]);
    expect(imageNote(names, "insert")).toContain("Bild 1 ist „bild.png“, Bild 2 ist „bild-2.png“");
    expect(meansLastImages("füge die Bilder ein")).toBe(true);
  });

  it("takes an edit without title or reason, as image models write it", () => {
    const { diffs } = parseAssistant(
      'Eingefügt.\n```diff-json\n{"file":"main.tex","original":"Ende.","replacement":"Ende. Neu."}\n```',
    );
    expect(diffs).toEqual([
      { file: "main.tex", title: "", original: "Ende.", replacement: "Ende. Neu.", reason: "" },
    ]);
  });

  it("reads an edit with quotation marks inside its text and a stray bracket at the end", () => {
    const { diffs } = parseAssistant(
      '```diff-json\n{"file":"main.tex","original":"Ende.","replacement":"Ende.\\n\\\\caption{Tabelle mit „Gruppe", „n" und „Mittelwert" sowie „Kontrolle" (n = 24).}","reason":"Passt.")}\n```',
    );
    expect(diffs[0]?.replacement).toBe(
      "Ende.\n\\caption{Tabelle mit „Gruppe“, „n“ und „Mittelwert“ sowie „Kontrolle“ (n = 24).}",
    );
  });

  it("does not write into a heading when only its title was quoted", () => {
    const plan = planWithImages(files, [edit("Aufbau", "Aufbau\n\\[a=b\\]")], {
      ...image,
      wish: "convert",
    });
    expect(plan.files["main.tex"]).toContain("\\section{Aufbau}\n\\[a=b\\]\nDer Versuch");
    const renamed = planWithImages(files, [edit("Aufbau", "Ablauf")], { ...image, wish: "open" });
    expect(renamed.files["main.tex"]).toContain("\\section{Ablauf}");
  });

  it("notices camera data in a JPEG", () => {
    const exif = [
      0xff, 0xd8, 0xff, 0xe1, 0, 16, 0x45, 0x78, 0x69, 0x66, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    ];
    expect(hasCameraData(new Uint8Array(exif))).toBe(true);
    expect(
      hasCameraData(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 1, 0xff, 0xda, 0, 0, 0, 0])),
    ).toBe(false);
  });
});
