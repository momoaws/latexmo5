import type { Language } from "@/lib/i18n";

/**
 * The start page in each language, written separately instead of translated word by word. Claim only
 * what the app does today: no users, no "all data in the EU", no price promises.
 */
type Copy = {
  title: string;
  description: string;
  nav: { move: string; privacy: string; imprint: string; open: string };
  hero: { title: string; lead: string; open: string; resume: string; move: string; note: string };
  shot: string;
  cite: {
    title: string;
    text: string;
    sentence: string;
    found: string;
    missing: string;
    foundText: string;
    missingText: string;
  };
  change: {
    title: string;
    text: string;
    before: string[];
    after: string[];
    accept: string;
    line: string;
  };
  error: { title: string; text: string; code: string; message: string; raw: string };
  prism: { title: string; until: string; after: string; action: string };
  more: { title: string; items: Array<[string, string]> };
  data: { title: string; rows: Array<[string, string]>; link: string };
  end: { title: string };
};

export const COPY: Record<Language, Copy> = {
  de: {
    title: "LaTeX-Editor mit KI und Quellenprüfung | LaTeX AI Studio",
    description:
      "Abschlussarbeiten und Paper im Browser schreiben: Vorschau beim Tippen, KI-Änderungen zum Prüfen, neue Quellen werden in Crossref, arXiv und PubMed nachgeschlagen. Ohne Konto.",
    nav: { move: "Umzug", privacy: "Datenschutz", imprint: "Impressum", open: "Studio öffnen" },
    hero: {
      title: "Schreib in LaTeX.\nErfundene Quellen fallen auf.",
      lead: "Ein Editor für Abschlussarbeiten und Paper. Die Vorschau läuft beim Tippen mit, und jede Quelle, die die KI neu einbringt, wird in Crossref, arXiv und PubMed nachgeschlagen.",
      open: "Studio öffnen",
      resume: "Weiterschreiben",
      move: "Projekt mitbringen",
      note: "Ohne Konto und ohne Installation. Gespeichert wird in deinem Browser.",
    },
    shot: "Das Studio mit Dateien, LaTeX-Editor, Vorschau und KI-Assistent",
    cite: {
      title: "Eine Quelle zählt erst, wenn ein Register sie kennt",
      text: "Nennt die KI einen neuen Beleg, sucht das Studio ihn in drei Registern. In deine Literaturdatei kommt der Eintrag aus dem Register, nicht der Wortlaut der KI.",
      sentence: "Aufmerksamkeit ersetzt Rekurrenz",
      found: "bestätigt",
      missing: "nicht gefunden",
      foundText: "arXiv: „Attention Is All You Need“ (Ashish Vaswani, 2017)",
      missingText:
        "Crossref, arXiv und PubMed kennen diese Quelle nicht. Sie könnte erfunden sein.",
    },
    change: {
      title: "Jede Änderung der KI bleibt Zeile für Zeile prüfbar",
      text: "Du siehst alt und neu im Vergleich. Lass die KI direkt in den Text schreiben oder nur vorschlagen. In beiden Fällen nimmst du einzelne Stellen an oder zurück.",
      before: ["Die Ergebnisse sind sehr gut und zeigen,", "dass die Methode funktioniert."],
      after: ["Die Methode senkt den Fehler gegenüber", "der Baseline in allen drei Datensätzen."],
      accept: "Übernehmen",
      line: "Zeile 87",
    },
    error: {
      title: "LaTeX-Fehler in verständlichen Sätzen",
      text: "Beim echten PDF liest das Studio das Protokoll und schreibt die Erklärung direkt unter die betroffene Zeile. Ein Klick ins PDF springt zur passenden Stelle im Quelltext.",
      code: "Der Wert x_1 steigt mit der Zeit.",
      message: "Mathe-Zeichen außerhalb einer Formel: Hier fehlt ein $.",
      raw: "Missing $ inserted.",
    },
    prism: {
      title: "Dein Prism-Projekt geht hier weiter",
      until:
        "Prism ist abgeschaltet, OpenAI gibt Projekte noch bis zum 1. Januar 2027 heraus. Lade das Archiv hoch, dann öffnen sich Kapitel, Literatur und Bilder im Studio. Mit Overleaf geht es genauso.",
      after:
        "Lade dein Archiv aus Prism oder Overleaf hoch, dann öffnen sich Kapitel, Literatur und Bilder im Studio.",
      action: "So klappt der Umzug",
    },
    more: {
      title: "Von der ersten Gliederung bis zur Abgabe",
      items: [
        [
          "Vorlagen",
          "Bachelor-, Master- und Seminararbeit, Dissertation und Exposé. Dazu Vorträge, Poster und Lebensläufe, Paper für IEEE, ACM, Springer LNCS und Elsevier und inoffizielle Vorlagen nach den Vorgaben von elf Hochschulen. Eigene Projekte lassen sich als Vorlage speichern.",
        ],
        [
          "Gemeinsam schreiben",
          "Gleichzeitig im selben Dokument tippen, kommentieren und Änderungen vorschlagen. Dafür braucht ihr ein Konto.",
        ],
        [
          "Literatur",
          "Suche in Crossref, arXiv und PubMed, verknüpfte Sammlungen aus Zotero und Mendeley, Prüfung auf Dubletten und fehlende Angaben.",
        ],
        [
          "Bild zu LaTeX",
          "Ein Foto vom Whiteboard oder aus dem Heft wird zu einer Formel, Tabelle oder Zeichnung in LaTeX.",
        ],
        [
          "Abgabe",
          "Ein Check nach den Vorgaben von zehn Hochschulen findet fehlende Angaben, Platzhalter und Mängel im PDF. Export als ZIP, arXiv-Paket, Word oder Markdown.",
        ],
        ["Offline", "Nach dem ersten Besuch öffnet sich das Studio auch ohne Verbindung."],
      ],
    },
    data: {
      title: "Wo deine Arbeit liegt",
      rows: [
        [
          "Projekt",
          "In deinem Browser. Ohne Konto liegt es nirgendwo sonst, also sichere es ab und zu als ZIP.",
        ],
        ["Cloud", "Nur mit Konto. Die Datenbank steht in Irland."],
        [
          "KI",
          "Nur wenn du fragst. Mit deinem eigenen Schlüssel geht die Anfrage vom Browser direkt an dessen Anbieter.",
        ],
        [
          "Echtes PDF",
          "Ein externer LaTeX-Dienst setzt es und bekommt dafür deine Projektdateien. Wo er sie verarbeitet, ist nicht belegt. Deshalb fragt das Studio vor dem ersten Mal.",
        ],
      ],
      link: "Alle Empfänger im Einzelnen",
    },
    end: { title: "Fang mit deinem nächsten Absatz an." },
  },
  en: {
    title: "LaTeX editor with AI and source checking | LaTeX AI Studio",
    description:
      "Write theses and papers in the browser: a preview as you type, AI edits you review, and new sources looked up in Crossref, arXiv and PubMed. No account needed.",
    nav: {
      move: "Move a project",
      privacy: "Privacy",
      imprint: "Legal notice",
      open: "Open the studio",
    },
    hero: {
      title: "Write in LaTeX.\nMade-up sources get caught.",
      lead: "An editor for theses and papers. The preview keeps up as you type, and every new source the AI brings in is looked up in Crossref, arXiv and PubMed.",
      open: "Open the studio",
      resume: "Continue writing",
      move: "Bring a project",
      note: "No account, nothing to install. Your work is saved in your browser.",
    },
    shot: "The studio with files, LaTeX editor, preview and AI assistant",
    cite: {
      title: "A source counts once a register knows it",
      text: "When the AI cites something new, the studio looks for it in three registers. Your bibliography gets the register's own record, not the AI's wording.",
      sentence: "Attention replaces recurrence",
      found: "confirmed",
      missing: "not found",
      foundText: "arXiv: “Attention Is All You Need” (Ashish Vaswani, 2017)",
      missingText: "Crossref, arXiv and PubMed do not know this source. It may be made up.",
    },
    change: {
      title: "Every AI edit can be checked line by line",
      text: "You see old and new side by side. Let the AI write straight into your text or only suggest. Either way, you accept or undo single passages.",
      before: ["The results are very good and show", "that the method works."],
      after: ["The method lowers the error against", "the baseline on all three datasets."],
      accept: "Accept",
      line: "Line 87",
    },
    error: {
      title: "LaTeX errors in plain sentences",
      text: "For the real PDF, the studio reads the log and writes the explanation right under the line it concerns. Click in the PDF to jump to the matching place in the source.",
      code: "The value x_1 grows over time.",
      message: "Math symbol outside a formula: a $ is missing here.",
      raw: "Missing $ inserted.",
    },
    prism: {
      title: "Your Prism project continues here",
      until:
        "Prism has shut down, and OpenAI hands out projects until January 1, 2027. Upload the archive and your chapters, bibliography and images open in the studio. Overleaf works the same way.",
      after:
        "Upload your archive from Prism or Overleaf and your chapters, bibliography and images open in the studio.",
      action: "How moving works",
    },
    more: {
      title: "From the first outline to submission",
      items: [
        [
          "Templates",
          "Bachelor's, master's and seminar papers, dissertations and proposals. Also talks, posters and CVs, papers for IEEE, ACM, Springer LNCS and Elsevier, plus unofficial templates for eleven German universities. Thesis templates are in German. Any project can be saved as a template.",
        ],
        [
          "Writing together",
          "Type in the same document at the same time, comment and suggest changes. This needs an account.",
        ],
        [
          "Sources",
          "Search Crossref, arXiv and PubMed, link collections from Zotero and Mendeley, and check for duplicates and missing details.",
        ],
        [
          "Image to LaTeX",
          "A photo of a whiteboard or notebook becomes a formula, table or drawing in LaTeX.",
        ],
        [
          "Submission",
          "A check based on the rules of ten German universities finds missing details, placeholders and flaws in the PDF. Export as ZIP, arXiv package, Word or Markdown.",
        ],
        ["Offline", "After your first visit, the studio also opens without a connection."],
      ],
    },
    data: {
      title: "Where your work is kept",
      rows: [
        [
          "Project",
          "In your browser. Without an account it is stored nowhere else, so save a ZIP now and then.",
        ],
        ["Cloud", "Only with an account. The database is in Ireland."],
        [
          "AI",
          "Only when you ask. With your own key, the request goes from the browser straight to its provider.",
        ],
        [
          "Real PDF",
          "An outside LaTeX service typesets it and receives your project files. Where it processes them is not documented, so the studio asks before the first time.",
        ],
      ],
      link: "Every recipient in detail",
    },
    end: { title: "Start with your next paragraph." },
  },
};
