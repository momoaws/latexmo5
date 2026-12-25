// What German universities publish about the form of a thesis, as far as a program can check it.
// Every line comes from the linked page. What a page does not say is not claimed here; the check
// then only names what is usual. A new school needs a source and the day it was read.

export type TitleField =
  | "art"
  | "matrikel"
  | "pruefung"
  | "betreuung"
  | "datum"
  | "studiengang"
  | "institut"
  | "geburt"
  | "semester";

export type School = {
  id: string;
  name: string;
  /** Empty for the general check. */
  source: string;
  checked: string;
  /** Finds the school in a title page. All of them must match. */
  detect: RegExp[];
  title: {
    needs: TitleField[];
    /** Not demanded by the source, but on most title pages. */
    usual: TitleField[];
    never: TitleField[];
    noLogo?: true;
  };
  /** The source asks for a declaration; otherwise the check says that nearly everyone does. */
  declaration: boolean;
  declarationLast?: true;
  /** A section of its own the source asks for, even without any use of AI. */
  aids?: "ki-anhang" | "hilfsmittel";
  /** Summary in German and English. */
  abstracts?: true;
  /** Literal quotations need a page number. */
  quotePages?: true;
  /** What only the author can see to. */
  own: string[];
};

const READ = "25.12.2026";

export const SCHOOLS: School[] = [
  {
    id: "allgemein",
    name: "Andere Hochschule",
    source: "",
    checked: "",
    detect: [],
    title: {
      needs: ["art"],
      usual: ["matrikel", "pruefung", "datum", "studiengang"],
      never: [],
    },
    declaration: false,
    own: [
      "Vorgaben deines Prüfungsamts zu Titelblatt, Rand, Umfang und Wortlaut der Erklärung verglichen",
      "Titel stimmt genau mit der Anmeldung überein",
      "Geklärt, wie abgegeben wird: Portal oder Papier, größte Dateigröße, PDF/A",
      "Mit der Betreuung geklärt, wie KI-Werkzeuge anzugeben sind",
      "Erklärung unterschrieben",
    ],
  },
  {
    id: "tum",
    name: "TU München · Informatik",
    source: "https://www.cit.tum.de/cit/studium/studierende/abschlussarbeit-abschluss/informatik/",
    checked: READ,
    detect: [
      /Technische Universität München|Technical University of Munich|\bTUM\b/i,
      /Informati(k|cs)/i,
    ],
    title: {
      needs: ["art", "pruefung", "betreuung", "datum"],
      usual: [],
      never: ["matrikel", "geburt"],
    },
    declaration: false,
    own: [
      "Titel steht auf Seite 1 auf Deutsch und auf Englisch",
      "Kein Firmenname und kein Firmenlogo auf Deckblatt und Titelseite",
      "Bei der Betreuung nach einer eigenen Vorlage gefragt",
      "Im CIT-Portal hochgeladen und die endgültige Abgabe bestätigt",
    ],
  },
  {
    id: "lmu",
    name: "LMU München · Medieninformatik",
    source: "https://www.medien.ifi.lmu.de/studierende/abschlussarbeiten/richtlinien.xhtml",
    checked: READ,
    detect: [/Ludwig-Maximilians|\bLMU\b/i, /Medieninformatik|Media Informatics/i],
    title: { needs: [], usual: ["art", "betreuung", "datum"], never: [] },
    declaration: true,
    declarationLast: true,
    aids: "hilfsmittel",
    abstracts: true,
    quotePages: true,
    own: [
      "Die vorgeschriebene LaTeX-Vorlage des Lehrstuhls benutzt",
      "Hilfsmittelangabe und Selbständigkeitserklärung unterschrieben",
      "Ein Exemplar mit Klebebindung drucken lassen",
      "PDF, LaTeX-Quellen, Programmcode und erhobene Daten zusammengestellt",
    ],
  },
  {
    id: "rwth",
    name: "RWTH Aachen · Informatik",
    source: "https://sc.informatik.rwth-aachen.de/en/abschlussarbeiten/",
    checked: READ,
    detect: [/RWTH/i, /Informatik|Computer Science/i],
    title: { needs: [], usual: ["art", "pruefung", "datum"], never: [] },
    declaration: false,
    own: [
      "Zwei Prüfende stehen fest",
      "Das amtliche Formular der eidesstattlichen Versicherung benutzt und unterschrieben",
      "Bis 23:59 Uhr am Abgabetag in RWTHonline hochgeladen",
    ],
  },
  {
    id: "heidelberg",
    name: "Universität Heidelberg · Mathematik und Informatik",
    source:
      "https://backend.mathinf.uni-heidelberg.de/de/dokumente/handreichung-abschlussarbeit/download",
    checked: READ,
    detect: [/Heidelberg/i, /Mathemati|Informati/i],
    title: { needs: ["matrikel", "betreuung", "datum"], usual: ["art"], never: [], noLogo: true },
    declaration: true,
    own: [
      "Titelblatt mit dem Muster der Fakultät verglichen",
      "Arbeit als PDF an das Prüfungsamt geschickt",
      "Erklärung zusätzlich auf einem eigenen Blatt unterschrieben und innerhalb von 7 Tagen auf Papier abgegeben",
    ],
  },
  {
    id: "stuttgart",
    name: "Universität Stuttgart · Informatik",
    source:
      "https://www.f05.uni-stuttgart.de/informatik/dokumente/Formulare/Formvorgaben-Abschlussarbeiten.pdf",
    checked: READ,
    detect: [/Universität Stuttgart|University of Stuttgart/i],
    title: { needs: ["institut", "art"], usual: ["pruefung", "datum"], never: [] },
    declaration: true,
    declarationLast: true,
    aids: "ki-anhang",
    own: [
      "Wortlaut der Erklärung aus den Formvorgaben übernommen und unterschrieben",
      "Anschrift des Instituts steht auf dem Titelblatt",
      "Form der KI-Tabelle mit der Prüferin oder dem Prüfer abgestimmt",
      "Für gedruckte Exemplare: Cover des Fachbereichs und Klebebindung, keine Ringbindung",
    ],
  },
  {
    id: "kit",
    name: "KIT Karlsruhe · Physik",
    source: "https://www.physik.kit.edu/downloads/Studium-Allgemein/Musterdeckblatt-KIT-de.pdf",
    checked: READ,
    detect: [
      /Karlsruher Institut für Technologie|Karlsruhe Institute of Technology|\bKIT\b/i,
      /Physi(k|cs)/i,
    ],
    title: { needs: ["art", "institut", "pruefung", "betreuung", "datum"], usual: [], never: [] },
    declaration: true,
    own: [
      "Erst- und Zweitgutachten stehen auf dem Deckblatt",
      "Die Erklärung nennt die Satzung des KIT mit dem Datum ihrer gültigen Fassung",
      "Erklärung mit Ort und Datum unterschrieben",
    ],
  },
  {
    id: "koeln",
    name: "Universität zu Köln · Wirtschaft und Soziales",
    source:
      "https://www.bfit.uni-koeln.de/sites/fakultaet/dokumente/PA/formulare/Mustertitelblatt.pdf",
    checked: READ,
    detect: [/Universität zu Köln|University of Cologne/i],
    title: { needs: ["art", "pruefung", "studiengang", "datum"], usual: [], never: [] },
    declaration: true,
    own: [
      "Das amtliche Formular der eidesstattlichen Versicherung benutzt",
      "Gedruckte und elektronische Fassung stimmen überein",
    ],
  },
  {
    id: "dresden",
    name: "TU Dresden · Mathematik",
    source:
      "https://tu-dresden.de/mn/math/ressourcen/dateien/studium/pruefungsamt/formularcenter/ba_math/ba-deckblatt-und-erklaerung.pdf",
    checked: READ,
    detect: [/Technische Universität Dresden|TU Dresden/i, /Mathemati/i],
    title: { needs: ["art", "geburt", "datum"], usual: [], never: [] },
    declaration: true,
    own: [
      "Name der Betreuung steht auf dem Deckblatt",
      "Erklärung mit Ort und Datum unterschrieben",
    ],
  },
  {
    id: "hamburg",
    name: "Universität Hamburg · Sprache, Literatur, Medien",
    source:
      "https://www.slm.uni-hamburg.de/studium/studienbuero/formulare/vorlage-ba-titelblatt-u-eidesstattl-versicherung-slm-ii-2024.pdf",
    checked: READ,
    detect: [/Universität Hamburg/i, /Sprache|Literatur|Medien|Bachelor of Arts|B\.(?:\\,|~|\s)*A\./i],
    title: {
      needs: ["art", "studiengang", "datum"],
      usual: [],
      never: ["matrikel", "pruefung", "betreuung", "geburt"],
      noLogo: true,
    },
    declaration: true,
    own: [
      "Titel stimmt genau mit dem Zulassungsbescheid überein, auch in der Schriftart",
      "Wortlaut der Versicherung aus der Vorlage übernommen und unterschrieben",
      "KI-generierte Inhalte im Text markiert und dokumentiert",
    ],
  },
  {
    id: "freiburg",
    name: "Universität Freiburg · Mathematik",
    source: "https://www.math.uni-freiburg.de/static/pdf/pruefungsamt/Muster-Titelblatt.pdf",
    checked: READ,
    detect: [/Universität Freiburg|University of Freiburg/i, /Mathemati/i],
    title: { needs: ["art", "semester"], usual: [], never: [] },
    declaration: false,
    own: [
      "Geburtsort steht hinter dem Namen",
      "Wortlaut der Erklärung mit der Prüfungsordnung verglichen und unterschrieben",
    ],
  },
];

export const schoolOf = (id: string): School =>
  SCHOOLS.find((school) => school.id === id) ?? (SCHOOLS[0] as School);
