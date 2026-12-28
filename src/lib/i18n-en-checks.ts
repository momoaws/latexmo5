/** The English texts of the check while typing: rules, remarks and the dictionary of the project. */
export const checks: Record<string, string> = {
  "Prüfregeln": "Check rules",
  "Prüfregeln des Projekts …": "Check rules of this project …",
  "Die Auswahl steht als Kommentar oben in der Hauptdatei und gilt für alle im Projekt.":
    "Your choice is kept as a comment at the top of the main file and applies to everyone in the project.",
  "Für eine einzelne Zeile genügt dahinter ein Kommentar wie {0}. Auch {1} aus ChkTeX wird verstanden.":
    "For a single line, a comment such as {0} at its end is enough. {1} from ChkTeX is understood as well.",
  "Alle Regeln einschalten": "Switch on all rules",
  "Diese Regel ist im Projekt jetzt aus": "This rule is now off in this project",
  "In dieser Zeile ignorieren": "Ignore in this line",
  "Im Projekt ausschalten": "Switch off in this project",
  "LaTeX-Fehler": "LaTeX mistakes",
  "Satz und Zeichen": "Typesetting and characters",
  "\\begin und \\end passen nicht zusammen": "\\begin and \\end do not match",
  "Geschweifte Klammer nicht geschlossen": "Brace not closed",
  "Fehlendes Paket": "Missing package",
  "Formelbefehl außerhalb einer Formel": "Math command outside a formula",
  "Sonderzeichen & # _ ^ im Text": "Special characters & # _ ^ in the text",
  "Prozentzeichen verschluckt den Rest der Zeile": "Percent sign swallows the rest of the line",
  "Label doppelt vergeben": "Label used twice",
  "Verweis ohne passendes Label": "Reference without a matching label",
  "\\label vor \\caption": "\\label before \\caption",
  "Abbildung oder Tabelle ohne \\label": "Figure or table without \\label",
  "Veraltete Befehle und Umgebungen": "Obsolete commands and environments",
  "Weitere Hinweise zum Aufbau": "Other remarks on the structure",
  "Gerade Anführungszeichen": "Straight quotation marks",
  "Mehrere Leerzeichen hintereinander": "Several spaces in a row",
  "Drei einzelne Punkte statt \\dots": "Three single dots instead of \\dots",
  "Bindestrich statt Gedankenstrich oder Bis-Strich": "Hyphen instead of a dash",
  "Nummer kann allein in die nächste Zeile rutschen": "Number can slip to the next line on its own",
  "Leerzeichen vor einem Satzzeichen": "Space before a punctuation mark",
  "Leerzeichen vor einer Fußnote": "Space before a footnote",
  "Befehl verschluckt das Leerzeichen danach": "Command swallows the space after it",
  "Funktionsnamen wie sin oder log in Formeln kursiv": "Function names such as sin or log in italics",
  "Buchstabe x als Malzeichen": "Letter x as a multiplication sign",
  "Abkürzungen wie z.B. ohne schmalen Abstand": "German abbreviations such as z.B. without a thin space",
  "Vor einem Satzzeichen steht kein Leerzeichen.": "There is no space before a punctuation mark.",
  "Leerzeichen entfernen": "Remove the space",
  "Ein Gedankenstrich ist länger als ein Bindestrich. LaTeX setzt ihn mit --.":
    "A dash is longer than a hyphen. LaTeX typesets it with --.",
  "Zwischen zwei Zahlen steht ein Bis-Strich. LaTeX setzt ihn mit --.":
    "A range between two numbers takes an en dash. LaTeX typesets it with --.",
  "Die Fußnotenziffer steht sonst mit Abstand vom Wort.":
    "The footnote mark would stand apart from its word.",
  "LaTeX verschluckt das Leerzeichen nach {0}.": "LaTeX swallows the space after {0}.",
  "Mit {} abschließen": "End it with {}",
  "Hier kann die Zeile mitten in der Abkürzung umbrechen.":
    "The line can break in the middle of the abbreviation here.",
  "In Abkürzungen steht nach dem ersten Punkt ein schmaler Abstand.":
    "German abbreviations take a thin space after the first dot.",
  "Schmalen Abstand setzen": "Insert a thin space",
  "Ohne \\ setzt LaTeX „{0}“ als Produkt einzelner Buchstaben.":
    "Without \\ LaTeX typesets “{0}” as a product of single letters.",
  "Das Malzeichen heißt \\times, ein x ist eine Variable.":
    "The multiplication sign is \\times, an x is a variable.",
  "Ins Wörterbuch des Projekts": "Add to the project dictionary",
  "Nur in mein Wörterbuch": "Add to my dictionary only",
  "„{0}“ steht jetzt im Wörterbuch des Projekts": "“{0}” is now in the project dictionary",
  "1 Wort steht jetzt im Wörterbuch des Projekts": "1 word is now in the project dictionary",
  "{0} Wörter stehen jetzt im Wörterbuch des Projekts": "{0} words are now in the project dictionary",
  "Wörterbuch des Projekts ({0})": "Project dictionary ({0})",
  "Eigene Wörter ins Projekt übernehmen": "Copy my words to the project",
};
