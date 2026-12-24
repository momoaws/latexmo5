/**
 * The interface in English. Each key is the German text at the place where it is used; values keep
 * the placeholders {0}, {1} … Texts that read the same in both languages are listed as well, so
 * that src/test/i18n.test.ts can tell them from forgotten ones.
 */
export const en: Record<string, string> = {
  Design: "Theme",
  Anmelden: "Sign in",
  Konto: "Account",
  "Meine Projekte": "My projects",
  "Alle Projekte anzeigen": "Show all projects",
  "Aus Vorlage": "From template",
  "Projekte durchsuchen": "Search projects",
  "Mit dir geteilt": "Shared with you",
  "In der Cloud": "In the cloud",
  "In diesem Browser": "In this browser",
  "Zuletzt geöffnet": "Last opened",
  "Kein Projekt mit diesem Namen.": "No project with this name.",
  "Cloud-Projekte werden geladen …": "Loading cloud projects …",
  "Projekt teilen": "Share project",
  "Profil bearbeiten": "Edit profile",
  Abmelden: "Sign out",
  "Das Passwort muss mindestens 8 Zeichen lang sein.":
    "The password must be at least 8 characters long.",
  "Für diese E-Mail-Adresse gibt es bereits ein Konto. Bitte melde dich an.":
    "There is already an account for this email address. Please sign in.",
  "Keine Verbindung zum Server. Bitte Internetverbindung prüfen.":
    "Can't reach the server. Please check your internet connection.",
  "Schau in dein Postfach.": "Check your inbox.",
  "Falls es ein Konto für": "If there is an account for",
  "gibt, haben wir einen Link zum Zurücksetzen des Passworts geschickt.":
    ", we have sent a link to reset the password.",
  "Zur Anmeldung": "Back to sign in",
  "Fast geschafft – bitte bestätige deine E-Mail.": "Almost done. Please confirm your email.",
  "Wir haben einen Bestätigungslink an": "We have sent a confirmation link to",
  "geschickt. Öffne ihn, danach bist du angemeldet.": ". Open it and you are signed in.",
  Registrieren: "Create account",
  "E-Mail": "Email",
  "name@beispiel.de": "name@example.com",
  "Gib deine E-Mail-Adresse ein. Wir schicken dir einen Link, mit dem du ein neues Passwort festlegst.":
    "Enter your email address. We'll send you a link to set a new password.",
  Passwort: "Password",
  "Mindestens 8 Zeichen": "At least 8 characters",
  "Dein Passwort": "Your password",
  "Konto erstellen": "Create account",
  "Link zum Zurücksetzen senden": "Send reset link",
  "Zurück zur Anmeldung": "Back to sign in",
  "Passwort vergessen?": "Forgot your password?",
  "Ohne Konto bleibt alles wie bisher: Dein Projekt wird lokal in diesem Browser gespeichert.":
    "Without an account nothing changes: your project is saved locally in this browser.",
  "Neuer Projektname": "New project name",
  "Namen speichern": "Save name",
  "Umbenennen abbrechen": "Cancel renaming",
  "„{0}“ verlassen? Für die anderen bleibt es erhalten.":
    "Leave “{0}”? It stays available to the others.",
  "„{0}“ endgültig löschen?": "Delete “{0}” permanently?",
  Abbrechen: "Cancel",
  Verlassen: "Leave",
  Löschen: "Delete",
  "Geöffnet · ": "Open · ",
  "Mit dir geteilt · ": "Shared with you · ",
  "{0} umbenennen": "Rename {0}",
  "{0} verlassen": "Leave {0}",
  "{0} löschen": "Delete {0}",
  "Noch keine Projekte in der Cloud.": "No projects in the cloud yet.",
  "Neues Projekt": "New project",
  "{0} lädt dich ein, am LaTeX-Projekt „{1}“ mitzuarbeiten.\n\nÖffne {2} und melde dich mit der Adresse {3} an oder registriere dich damit. Das Projekt findest du danach unter „Meine Projekte“.":
    "{0} invites you to work on the LaTeX project “{1}”.\n\nOpen {2} and sign in or create an account with the address {3}. You will then find the project under “My projects”.",
  "Einladungen konnten nicht geladen werden.": "Couldn't load the invitations.",
  "Zum Teilen brauchst du ein Konto. Danach lädst du andere per E-Mail-Adresse ein und ihr arbeitet am selben Projekt.":
    "You need an account to share. Then you can invite others by email address and work on the same project together.",
  "Anmelden oder registrieren": "Sign in or create an account",
  "Dieses Projekt liegt bisher nur in diesem Browser. Speichere es zuerst in der Cloud, dann kannst du andere dazu einladen.":
    "This project only exists in this browser so far. Save it to the cloud first, then you can invite others.",
  "„{0}“ in der Cloud speichern": "Save “{0}” to the cloud",
  Jemand: "Someone",
  "Eingeladen. Die E-Mail an {0} ist unterwegs.": "Invited. The email to {0} is on its way.",
  "Eingeladen. Schicke der Person jetzt die Einladung.":
    "Invited. Now send the invitation to this person.",
  "Einladen fehlgeschlagen.": "Couldn't send the invitation.",
  "E-Mail-Adresse der Person": "The person's email address",
  "Zugriff der Person": "The person's access",
  Einladen: "Invite",
  "Du bist zu diesem Projekt eingeladen. Nur die Person, der es gehört, kann weitere einladen.":
    "You were invited to this project. Only its owner can invite more people.",
  "MIT ZUGRIFF": "PEOPLE WITH ACCESS",
  "Wird geladen …": "Loading …",
  "Noch niemand eingeladen.": "Nobody invited yet.",
  "Zugriff von {0}": "Access for {0}",
  "Zugriff ändern fehlgeschlagen.": "Couldn't change the access.",
  "Einladung für {0} kopieren": "Copy invitation for {0}",
  "Einladungstext kopieren": "Copy invitation text",
  "Einladung kopiert": "Invitation copied",
  "Kopieren nicht möglich. Bitte per E-Mail senden.": "Couldn't copy. Please send it by email.",
  "Einladung an {0} per E-Mail senden": "Send invitation to {0} by email",
  "Im Mailprogramm öffnen": "Open in your mail app",
  "Einladung zum Projekt „{0}“": "Invitation to the project “{0}”",
  "{0} entfernen": "Remove {0}",
  "Zugriff entfernen": "Remove access",
  "Entfernen fehlgeschlagen.": "Couldn't remove this person.",
  "Eingeladene melden sich mit genau dieser E-Mail-Adresse an oder registrieren sich damit. Danach finden sie das Projekt unter „Meine Projekte“. Wer kommentieren darf, kann auch Änderungen vorschlagen, über die du entscheidest.":
    "People you invite sign in or create an account with exactly this email address. They then find the project under “My projects”. Anyone who may comment can also suggest changes, which you decide on.",
  "Profilbild wählen": "Choose a profile picture",
  Entfernen: "Remove",
  "Profilbild auswählen": "Select a profile picture",
  "Dieses Bild konnte nicht gelesen werden.": "This image couldn't be read.",
  Anzeigename: "Display name",
  "Wie sollen wir dich nennen?": "What should we call you?",
  "Profil speichern": "Save profile",
  "Mit einem Konto liegen deine Projekte in der Cloud und auf jedem Gerät bereit.":
    "With an account your projects are in the cloud and ready on every device.",
  "Lokales Projekt in die Cloud?": "Move your local project to the cloud?",
  "Du bist angemeldet. Was soll mit dem Projekt passieren, das gerade in diesem Browser geöffnet ist?":
    "You are signed in. What should happen to the project that is open in this browser?",
  "Wechsle zwischen deinen Cloud-Projekten, lege neue an oder räume auf.":
    "Switch between your cloud projects, create new ones or tidy up.",
  "Dein Name und Bild erscheinen oben rechts in der Kopfzeile.":
    "Your name and picture appear at the top right.",
  "Lade andere ein und arbeitet gemeinsam an diesem Projekt.":
    "Invite others and work on this project together.",
  "ODER EIN CLOUD-PROJEKT ÖFFNEN": "OR OPEN A CLOUD PROJECT",
  "Das lokale Projekt bleibt in diesem Browser und steht danach unter „Meine Projekte“.":
    "The local project stays in this browser and is then listed under “My projects”.",
  "Später – vorerst nur lokal weiterarbeiten": "Later, keep working locally for now",
  "Prüfung momentan nicht möglich.": "Can't check right now.",
  "{0} ungenutzte Einträge entfernt": "{0} unused entries removed",
  "Der Eintrag „{0}“ in {1} ist nicht abgeschlossen (Klammer fehlt). Danach kann die Literaturdatei geprüft werden.":
    "The entry “{0}” in {1} is not closed (missing brace). Fix that and the bibliography can be checked.",
  "Die Literaturdatei enthält noch keine Einträge.": "The bibliography has no entries yet.",
  "Literaturdatei · {0} Einträge": "Bibliography · entries: {0}",
  "{0} mit fehlenden Pflichtangaben": "{0} missing required fields",
  "{0} doppelt": "{0} duplicated",
  "{0} ungenutzt": "{0} unused",
  "{0} zurückgezogen": "{0} retracted",
  "{0} fraglich": "{0} doubtful",
  "Gibt es jede Quelle, und gilt sie noch?": "Does every source exist, and is it still valid?",
  "Prüft bei Crossref, OpenAlex und arXiv, ob Kennung und Titel zusammenpassen, ob eine Studie zurückgezogen wurde und welche Angaben fehlen. Dazu werden Titel, Erstautor und Kennungen an diese Dienste gesendet.":
    "Checks with Crossref, OpenAlex and arXiv whether identifier and title match, whether a study was retracted and which details are missing. Titles, first authors and identifiers are sent to these services.",
  "Prüfe {0} von {1} …": "Checking {0} of {1} …",
  "Alle Quellen prüfen": "Check all sources",
  Quelle: "source",
  Quellen: "sources",
  "Bei {0} {1} ließ sich nicht prüfen, ob sie zurückgezogen wurde (keine passende DOI).":
    "For {0} {1} we couldn't check whether they were retracted (no matching DOI).",
  "Fehlende Angaben aus Crossref ergänzen ({0})": "Add missing details from Crossref ({0})",
  "Angaben in {0} Einträgen ergänzt": "Details added to {0} entries",
  Zitierstil: "Citation style",
  "Das Dokument nutzt „{0}“{1}.": "The document uses “{0}”{1}.",
  "Das Dokument legt mehrere Stile fest.": "The document sets more than one style.",
  "Das Dokument legt keinen Zitierstil fest.": "The document doesn't set a citation style.",
  "Zitierstil prüfen": "Check citation style",
  "Dokument auf {0} umstellen": "Switch document to {0}",
  "Titel, Seiten und DOIs richtig schreiben ({0})": "Fix titles, pages and DOIs ({0})",
  "Schreibweise in {0} Einträgen vereinheitlicht": "Formatting of {0} entries made consistent",
  "Dieselbe Quelle steht {0}-mal in der Literaturdatei.":
    "The same source appears {0} times in the bibliography.",
  Zusammenführen: "Merge",
  "Zu „{0}“ zusammengeführt, Zitate angepasst": "Merged into “{0}”, citations updated",
  "Verschiedene Quellen teilen sich diesen Schlüssel. Bitte einen davon umbenennen.":
    "Different sources share this key. Please rename one of them.",
  "Nie zitiert": "Never cited",
  "Eintrag entfernen": "Remove entry",
  "Alle {0} entfernen": "Remove all {0}",
  "Es gibt eine Korrektur": "There is a correction",
  "Die Zeitschrift hat Bedenken veröffentlicht":
    "The journal has published an expression of concern",
  "Studie wurde {0}": "Study was {0}",
  Mitteilung: "Notice",
  Bestätigt: "Confirmed",
  "Kennung passt nicht zum Titel": "Identifier doesn't match the title",
  "Nicht gefunden": "Not found",
  "Nicht prüfbar": "Couldn't be checked",
  "Crossref kennt: {0}": "Crossref lists: {0}",
  "Eine bestätigte Quelle existiert – ob sie deine Aussage belegt, musst du selbst prüfen. Rücknahmen stammen aus Crossref, Retraction Watch und OpenAlex.":
    "A confirmed source exists. Whether it supports your statement is for you to check. Retractions come from Crossref, Retraction Watch and OpenAlex.",
  "1 Änderung": "1 change",
  "{0} Änderungen": "{0} changes",
  "1 Datei": "1 file",
  "{0} Dateien": "{0} files",
  "{0} in {1}": "{0} in {1}",
  "Rest übernehmen": "Accept the rest",
  "Alle übernehmen": "Accept all",
  "Rest zurücknehmen": "Undo the rest",
  "Alle zurücknehmen": "Undo all",
  neu: "new",
  "Zeile {0}": "Line {0}",
  "Inzwischen bearbeitet": "Edited since",
  Übernommen: "Applied",
  Zurücknehmen: "Undo",
  Übernehmen: "Accept",
  "Änderungen der KI": "AI changes",
  "Neue Quellen werden in Crossref, arXiv und PubMed nachgeschlagen …":
    "Looking up new sources in Crossref, arXiv and PubMed …",
  "In .bib übernehmen": "Add to .bib",
  "Gefundene Quelle übernehmen": "Use the source found",
  "In der .bib-Datei": "In the .bib file",
  "Quelle suchen": "Find source",
  "Beleg entfernen": "Remove citation",
  Quellenprüfung: "Source check",
  "Vorgeschlagene Änderungen": "Suggested changes",
  "Quelle fehlt in .bib · In Crossref suchen": "Source missing from .bib · Search Crossref",
  Verwerfen: "Discard",
  "Änderung übernommen": "Change applied",
  "Vorschlag verworfen": "Suggestion discarded",
  Rückgängig: "Undo",
  "Bitte prüfe diese Auswahl:\n{0}": "Please review this selection:\n{0}",
  "Wissenschaftlicher Assistent": "Research assistant",
  "KI-Chat einklappen": "Collapse AI chat",
  "LaTeX AI": "LaTeX AI",
  "Bereit zum gemeinsamen Denken": "Ready to think along",
  "Gute Forschung beginnt mit guten Fragen.": "Good research starts with good questions.",
  "Ich unterstütze dich bei Argumentation, Methodik und LaTeX — vom ersten Gedanken bis zum fertigen Paper.":
    "I help you with argument, method and LaTeX, from the first idea to the finished paper.",
  "Die KI läuft mit deinem eigenen Zugang. Einen kostenlosen hast du in drei Schritten.":
    "The AI runs on your own access. You can get a free one in three steps.",
  "KI kostenlos einrichten": "Set up AI for free",
  "Argumentation prüfen": "Check the argument",
  "Prüfe meine Argumentation in der Einleitung.": "Check the argument in my introduction.",
  "Quellen hinterfragen": "Question the sources",
  "Prüfe alle Zitationen im Kontext und benenne fehlende Quellen.":
    "Check all citations in context and name missing sources.",
  Du: "You",
  "Denkt …": "Thinking …",
  "Hier sind die Änderungen.": "Here are the changes.",
  "Keine Antwort.": "No answer.",
  "Die Antwort wurde zu lang und bricht mitten in einer Änderung ab. Bitte um einen kleineren Schritt.":
    "The answer got too long and breaks off in the middle of a change. Please ask for a smaller step.",
  Kontext: "Context",
  Automatisch: "Automatic",
  "Die KI liest passende Abschnitte, Labels, Gliederung und Literatur von selbst mit":
    "The AI picks up matching sections, labels, the outline and the bibliography by itself",
  "Anklicken, damit diese Datei Vorrang hat": "Click to give this file priority",
  "{0} Ausschnitte, {1} Abschnitte nur als Gliederung":
    "{0} excerpts, {1} sections as outline only",
  "Ganzes Projekt": "Whole project",
  " · Zeilen {0}–{1}": " · Lines {0}–{1}",
  "1 Quelle": "1 source",
  "{0} Quellen": "{0} sources",
  "Bild entfernen": "Remove image",
  "Nachricht an KI": "Message to the AI",
  "Frage stellen oder eine Idee weiterdenken …": "Ask a question or develop an idea …",
  "Erst prüfen": "Review first",
  "Direkt einsetzen": "Apply directly",
  "Umschalten, ob Änderungen sofort ins Dokument gehen":
    "Switch whether changes go into the document right away",
  "Bild für KI auswählen": "Select an image for the AI",
  "Bild anhängen: ins Dokument einfügen, in LaTeX umwandeln oder dazu fragen":
    "Attach an image: add it to the document, turn it into LaTeX or ask about it",
  Stopp: "Stop",
  "Nachricht senden": "Send message",
  "Änderungen warten im Chat, bis du sie übernimmst.":
    "Changes wait in the chat until you accept them.",
  "Änderungen setzt die KI direkt ein. Jede einzelne lässt sich im Chat zurücknehmen.":
    "The AI applies changes directly. Each one can be undone in the chat.",
  "Bitte ein Bild unter 25 MB auswählen.": "Please choose an image under 25 MB.",
  "Bild einfügen": "Add image",
  "Bild in LaTeX übertragen": "Turn image into LaTeX",
  "{0} liegt jetzt bei deinen Dateien": "{0} is now among your files",
  "KI-Assistent": "AI assistant",
  "Stell im Editor oben von „Bearbeiten“ auf „Vorschlagen“ um, um selbst Änderungen vorzuschlagen.":
    "To suggest changes yourself, switch from “Edit” to “Suggest” at the top of the editor.",
  "Was du im Editor änderst, wird erst mit „einreichen“ für die anderen sichtbar. Wer bearbeiten darf, entscheidet darüber.":
    "What you change in the editor only becomes visible to the others once you submit it. Whoever may edit decides on it.",
  "Alle {0} annehmen": "Accept all {0}",
  "Keine offenen Vorschläge.": "No open suggestions.",
  " · Zeile {0}": " · Line {0}",
  "Zur Stelle springen": "Go to this place",
  "Diese Stelle wurde inzwischen geändert. Der Vorschlag lässt sich nicht mehr automatisch übernehmen.":
    "This passage has changed since. The suggestion can no longer be applied automatically.",
  Annehmen: "Accept",
  Ablehnen: "Reject",
  Zurückziehen: "Withdraw",
  "{0} · Zeile {1}": "{0} · Line {1}",
  Kommentar: "Comment",
  "Kommentar schreiben …": "Write a comment …",
  Kommentieren: "Comment",
  "Text im Editor markieren und „Kommentieren“ wählen. Der Kommentar bleibt an seiner Stelle, auch wenn darüber Zeilen dazukommen.":
    "Select text in the editor and choose “Comment”. The comment keeps its place even when lines are added above it.",
  "Du kannst Kommentare lesen, aber keine schreiben.": "You can read comments but not write any.",
  "Erledigte ausblenden": "Hide resolved",
  "Erledigte einblenden ({0})": "Show resolved ({0})",
  "Noch keine offenen Kommentare.": "No open comments yet.",
  "{0} · Zeile {1}{2}": "{0} · Line {1}{2}",
  "Kommentar löschen": "Delete comment",
  "Die KI hat das in deinen Vorschlag eingearbeitet:": "The AI worked this into your suggestion:",
  "Die KI hat das in den Text eingearbeitet:": "The AI worked this into the text:",
  "Passt, erledigt": "Looks good, resolve",
  Antwort: "Reply",
  "Antworten …": "Reply …",
  Antworten: "Reply",
  "Wird umgesetzt …": "Working on it …",
  "Kommentar umsetzen": "Apply comment",
  "Die KI arbeitet die Anmerkung in den Text ein. Dafür gehen der Kommentar und die Datei an deinen KI-Anbieter.":
    "The AI works the comment into the text. For this, the comment and the file go to your AI provider.",
  "Wieder öffnen": "Reopen",
  Erledigt: "Resolve",
  "Versionen konnten nicht geladen werden.": "Couldn't load the versions.",
  "Das hat nicht geklappt.": "That didn't work.",
  "← Alle Versionen": "← All versions",
  "Automatisch gesichert": "Saved automatically",
  Rot: "Red",
  ": stand damals dort, fehlt heute ·": ": was there then, is missing today ·",
  Grün: "Green",
  ": heute neu": ": new today",
  "Diese Version entspricht dem aktuellen Stand.": "This version matches the current state.",
  "Diese Version wiederherstellen": "Restore this version",
  "Version wiederhergestellt. Der vorherige Stand wurde gesichert.":
    "Version restored. The previous state was saved.",
  "Vorher wird der aktuelle Stand automatisch gesichert. Bilder bleiben unverändert.":
    "The current state is saved automatically first. Images stay as they are.",
  "Name der Version": "Version name",
  "Name, z. B. „Vor Einreichung“": "Name, e.g. “Before submission”",
  "Version sichern": "Save version",
  "Version gesichert": "Version saved",
  "Während du schreibst, entsteht automatisch höchstens alle 10 Minuten ein Stand. Die letzten 50 automatischen Stände bleiben, benannte Versionen immer.":
    "While you write, a version is saved automatically, at most every 10 minutes. The last 50 automatic versions are kept, named ones always.",
  "Noch keine Versionen.": "No versions yet.",
  Versionsverlauf: "Version history",
  Kommentare: "Comments",
  "Frühere Stände ansehen, vergleichen und zurückholen.":
    "View, compare and restore earlier versions.",
  "Einzeln annehmen oder ablehnen.": "Accept or reject one by one.",
  "Am Text diskutieren – sichtbar für alle im Projekt.":
    "Discuss the text, visible to everyone in the project.",
  Text: "text",
  Überschrift: "Heading",
  Aufzählung: "List",
  "Beschreibung der Tabelle": "Description of the table",
  "Bild in LaTeX umwandeln": "Turn an image into LaTeX",
  "Seitenleiste öffnen": "Open sidebar",
  "Noch nicht kompiliert": "Not compiled yet",
  "Markierte Stelle kommentieren": "Comment on the selection",
  "Auswahl an KI": "Send selection to AI",
  "KI-Aktion": "AI action",
  "KI-Aktionen am Text (⌘K · Strg+K)": "AI actions on the text (⌘K · Ctrl+K)",
  "KI rechts andocken": "Dock AI on the right",
  "KI unten andocken": "Dock AI at the bottom",
  "KI-Dock wechseln": "Move the AI dock",
  "Editor und Vorschau tauschen": "Swap editor and preview",
  Werkzeuge: "Tools",
  "Overleaf / Prism ZIP importieren": "Import Overleaf / Prism ZIP",
  "Zitations-Firewall": "Citation firewall",
  "Konferenz-Konverter": "Conference converter",
  "Vorlagen für Hochschule und Verlag": "University and publisher templates",
  "Exportieren: PDF, Abgabe, arXiv, Word": "Export: PDF, submission, arXiv, Word",
  "Kommentar umschalten (⌘/ · Strg+/)": "Toggle comment (⌘/ · Ctrl+/)",
  "In Vorschau zeigen": "Show in preview",
  "Cursor-Position in der Vorschau zeigen": "Show the cursor position in the preview",
  Formatierung: "Formatting",
  "LaTeX-Quelltext": "LaTeX source",
  "{0} Zeilen": "{0} lines",
  "{0} Wörter": "{0} words",
  "LaTeX-Editor": "LaTeX editor",
  "Paket nicht möglich.": "Couldn't build the package.",
  Format: "Format",
  "{0} im Paket.": "{0} in the package.",
  " und {0} weitere": " and {0} more",
  " Nicht benutzt und deshalb weggelassen: {0}{1}.": " Left out because unused: {0}{1}.",
  "Grundlage ist die Browser-Vorschau. Seitenlayout und eigene LaTeX-Makros werden nicht übernommen, bitte das Ergebnis durchsehen.":
    "This is based on the browser preview. Page layout and your own LaTeX macros are not carried over, so please check the result.",
  "{0} herunterladen": "Download {0}",
  "Kostenlos starten mit {0}, in drei Schritten": "Start for free with {0}, in three steps",
  "Schlüsselseite von {0} öffnen": "Open the key page at {0}",
  "und mit Google, GitHub oder E-Mail anmelden. Zahlungsdaten brauchst du dafür nicht.":
    "and sign in with Google, GitHub or email. You don't need payment details.",
  "Auf „Create API Key“ klicken, einen Namen vergeben und den Schlüssel kopieren. Er beginnt mit":
    "Click “Create API Key”, give it a name and copy the key. It starts with",
  "und wird nur einmal angezeigt.": "and is shown only once.",
  "Hier unten einfügen. Ein passendes Modell wählt die App dann selbst aus.":
    "Paste it below. The app then picks a suitable model by itself.",
  "Gut zu wissen:": "Good to know:",
  "Kostenlos sind zurzeit 100 Anfragen am Tag möglich, bei langen Texten etwa eine pro Minute. Danach musst du warten; es entstehen keine Kosten, solange du bei {0} keinen bezahlten Tarif buchst. {1} trainiert laut Vertrag nicht mit deinen Texten, verarbeitet sie aber in den USA. Das Angebot gilt ab 18 Jahren und richtet sich laut Vertrag nicht an Verbraucher. Unterliegt deine Arbeit einem Sperrvermerk, kläre die Nutzung vorher mit deiner Betreuung.":
    "Free access currently allows 100 requests a day, with long texts about one a minute. After that you have to wait; nothing is charged as long as you don't book a paid plan at {0}. According to its terms, {1} does not train on your texts, but processes them in the US. The offer is for people aged 18 or over and, according to its terms, not for consumers. If your thesis is under a confidentiality agreement, check with your supervisor first.",
  "{0} von 3 Literaturdiensten haben nicht geantwortet.":
    "{0} of 3 literature services did not respond.",
  "Das Minutenlimit deines KI-Zugangs ist erreicht. Es geht in {0} Sekunden von selbst weiter.":
    "Your AI access has reached its limit per minute. It continues by itself in {0} seconds.",
  "Eine Einschränkung oder Verneinung könnte fehlen: {0}. Bitte prüfe, ob die Aussage noch stimmt.":
    "A qualification or negation may be missing: {0}. Please check that the statement still holds.",
  "KI-Anfrage fehlgeschlagen.": "The AI request failed.",
  "Beschreibe zuerst, was entstehen soll.": "Describe what you want to create first.",
  "Markiere zuerst eine Stelle.": "Select a passage first.",
  " Zusätzlicher Wunsch: {0}": " Additional wish: {0}",
  "Markiere zuerst die Aussage, die einen Beleg braucht.":
    "First select the statement that needs a source.",
  "Die Stelle wurde inzwischen bearbeitet. Bitte neu markieren.":
    "This passage has been edited since. Please select it again.",
  "Beleg {0} eingefügt": "Citation {0} inserted",
  "Anweisung an die KI": "Instruction to the AI",
  "Was soll mit der Stelle passieren?": "What should happen to this passage?",
  "Beschreibe, was hier entstehen soll …": "Describe what should go here …",
  Ausführen: "Run",
  "Mehr …": "More …",
  "Alle KI-Aktionen (⌘K · Strg+K)": "All AI actions (⌘K · Ctrl+K)",
  "Schreibt …": "Writing …",
  "Die KI hat Belege ergänzt, die nicht in deiner .bib-Datei stehen: {0}. Bitte prüfen oder vor dem Übernehmen neu versuchen.":
    "The AI added citations that are not in your .bib file: {0}. Please check them or try again before accepting.",
  Natürlicher: "More natural",
  "Bitte höchstens {0} Zeichen auf einmal markieren, etwa zwei bis drei Absätze.":
    "Please select at most {0} characters at a time, about two or three paragraphs.",
  "Nicht übernommen, weil sich mehr als der Stil geändert hat.":
    "Not accepted because more than the style changed.",
  "Fehlt: {0}.": "Missing: {0}.",
  "Neu: {0}.": "New: {0}.",
  "Belege, Zahlen oder Formeln stehen jetzt in anderer Reihenfolge. Bitte prüfe, ob sie noch zur richtigen Aussage gehören.":
    "Citations, numbers or formulas are now in a different order. Please check that they still belong to the right statement.",
  "Belege, Zahlen, Formeln und LaTeX-Befehle sind unverändert. Lies trotzdem nach, ob die Aussage noch stimmt.":
    "Citations, numbers, formulas and LaTeX commands are unchanged. Still read it through to make sure the meaning is right.",
  Ersetzen: "Replace",
  Einfügen: "Insert",
  "Neu versuchen": "Try again",
  Suchbegriffe: "Search terms",
  "Suchbegriffe werden gewählt …": "Choosing search terms …",
  Suchen: "Search",
  "Sucht in Crossref, arXiv und PubMed …": "Searching Crossref, arXiv and PubMed …",
  "Keine Treffer. Versuche andere Suchbegriffe.": "No results. Try other search terms.",
  "Treffer sind echte Einträge. Ob sie die Aussage stützen, musst du prüfen.":
    "Results are real entries. Whether they support the statement is for you to check.",
  Schließen: "Close",
  "KI-Aktionen am Text": "AI actions on the text",
  "Verbindung fehlgeschlagen.": "Connection failed.",
  "{0} frei zugängliche PDFs gefunden.": "{0} open access PDFs found.",
  "Keine frei zugänglichen PDFs gefunden.": "No open access PDFs found.",
  "OpenAlex ist gerade nicht erreichbar.": "OpenAlex can't be reached right now.",
  "SAMMLUNGEN ABGLEICHEN": "SYNC COLLECTIONS",
  Literaturverwaltung: "Reference manager",
  "Sammlungen auswählen": "Choose collections",
  "{0} trennen": "Disconnect {0}",
  "Zotero-Schlüssel": "Zotero key",
  "Zotero-Schlüssel (Lesezugriff)": "Zotero key (read access)",
  "Mit Zotero verbinden": "Connect to Zotero",
  "Den Schlüssel erstellst du unter": "Create the key at",
  "zotero.org → Schlüssel": "zotero.org → Keys",
  ". Lesezugriff genügt, für PDFs auch auf Dateien. Er bleibt in diesem Browser.":
    ". Read access is enough; for PDFs, include files. It stays in this browser.",
  "Mendeley-App-ID": "Mendeley app ID",
  "Bei Mendeley anmelden": "Sign in to Mendeley",
  "Die App-ID gibt es kostenlos unter": "You get the app ID for free at",
  ", mit der Weiterleitung": ", with the redirect",
  ". Eine Anmeldung gilt eine Stunde.": ". A sign-in is valid for one hour.",
  "Abgleich läuft …": "Syncing …",
  "Jetzt abgleichen": "Sync now",
  "Zuletzt um {0} abgeglichen, danach alle 5 Minuten. ":
    "Last synced at {0}, then every 5 minutes. ",
  "{0}Die Auswahl steht als Kommentar in der .bib-Datei und gilt für dieses Projekt; Mitarbeitende sehen den Namen der Sammlung.":
    "{0}Your choice is stored as a comment in the .bib file and applies to this project; collaborators see the name of the collection.",
  "Nicht über dein Konto abgeglichen: {0}.": "Not synced through your account: {0}.",
  "Nicht mehr in der Sammlung, hier aber noch vorhanden: {0}.":
    "No longer in the collection, but still here: {0}.",
  ".bib-Datei einlesen": "Read a .bib file",
  "Literaturdatei auswählen": "Choose a bibliography file",
  ", {0} waren schon da": ", {0} were already there",
  "{0} Einträge übernommen{1}.": "{0} entries added{1}.",
  "In dieser Datei stehen keine Literatureinträge.": "This file contains no bibliography entries.",
  "QUELLEN IM PROJEKT · {0}": "SOURCES IN THE PROJECT · {0}",
  "Freie PDFs suchen (sendet die DOIs an OpenAlex)":
    "Find open access PDFs (sends the DOIs to OpenAlex)",
  "nicht zitiert": "not cited",
  "PDF in {0}": "PDF in {0}",
  DOI: "DOI",
  "Verbinden …": "Connecting …",
  "Nur lesen": "Read only",
  "Eigene Änderungen verwerfen": "Discard my changes",
  "{0} einreichen": "Submit {0}",
  "Deine Änderungen den anderen vorschlagen": "Suggest your changes to the others",
  Vorschlagen: "Suggest",
  Bearbeiten: "Edit",
  Bearbeitungsmodus: "Editing mode",
  "Bearbeiten ändert den Text sofort. Vorschlagen sammelt deine Änderungen, über die dann entschieden wird.":
    "Edit changes the text right away. Suggest collects your changes for someone to decide on.",
  "Echtes PDF erstellen": "Create the real PDF",
  "Für ein originalgetreues PDF wird dein Projekt mit echtem LaTeX übersetzt. Dazu gehen bei jedem Kompilieren des PDFs alle Projektdateien (Text, Literatur, Bilder) an den externen Dienst":
    "For a faithful PDF your project is typeset with real LaTeX. Every time the PDF is compiled, all project files (text, bibliography, images) go to the external service",
  "Er verarbeitet die Daten in der EU.": "It processes the data in the EU.",
  "Der Dienst gehört nicht zu dieser App; wo er die Daten verarbeitet und wie lange er sie aufbewahrt, ist nicht geprüft.":
    "The service is not part of this app. Where it processes the data and how long it keeps them has not been verified.",
  ", der das PDF zurückschickt. {0}": ", which sends the PDF back. {0}",
  "Vertrauliche Arbeiten, etwa mit Sperrvermerk, bitte nicht damit übersetzen.":
    "Please don't typeset confidential work with it, such as a thesis under a confidentiality agreement.",
  "Chatverlauf, Konto und KI-Schlüssel werden nicht übertragen.":
    "Chat history, account and AI key are not transferred.",
  "Wohin gehen meine Daten?": "Where does my data go?",
  "Lieber Browser-Vorschau drucken": "Print the browser preview instead",
  "Einverstanden, PDF erstellen": "Agree and create PDF",
  "Das PDF ließ sich nicht anzeigen.": "The PDF couldn't be displayed.",
  "PDF wird geladen …": "Loading PDF …",
  "PDF-Seite {0}": "PDF page {0}",
  Entwurf: "Draft",
  "Schnelle Browser-Vorschau, aktualisiert sich beim Tippen":
    "Fast browser preview, updates as you type",
  "Das echte, von LaTeX gesetzte PDF": "The real PDF, typeset by LaTeX",
  "Art der Vorschau": "Kind of preview",
  "LaTeX läuft …": "LaTeX is running …",
  Kompilieren: "Compile",
  "Kompilieren (⌘S · Strg+S)": "Compile (⌘S · Ctrl+S)",
  "Protokoll: {0} Fehler, {1} Warnungen": "Log: {0} errors, {1} warnings",
  "Seite {0}": "Page {0}",
  "von {0}": "of {0}",
  Verkleinern: "Zoom out",
  "Zoom auf 100 %": "Zoom to 100%",
  Vergrößern: "Zoom in",
  Anpassen: "Fit",
  Zoom: "Zoom",
  "PDF wird erstellt …": "Creating PDF …",
  "PDF herunterladen": "Download PDF",
  "Echtes PDF erstellen und herunterladen (über den externen Dienst {0})":
    "Create and download the real PDF (through the external service {0})",
  Protokoll: "Log",
  "{0} Fehler · {1} Warnungen": "{0} errors · {1} warnings",
  "Protokoll schließen": "Close log",
  " Unten steht das letzte gelungene PDF.": " The last successful PDF is shown below.",
  "Von KI beheben lassen": "Let the AI fix it",
  "Vollständiges LaTeX-Protokoll": "Full LaTeX log",
  "Noch kein PDF erstellt.": "No PDF created yet.",
  "Keine Fehler oder Warnungen gefunden.": "No errors or warnings found.",
  "Externer Dienst: Bei jedem Kompilieren gehen alle Projektdateien an":
    "External service: every time you compile, all project files go to",
  "Mehr dazu": "Learn more",
  "Zustimmung zurückziehen": "Withdraw consent",
  "LaTeX setzt dein PDF. Das kann bis zu einer Minute dauern.":
    "LaTeX is typesetting your PDF. This can take up to a minute.",
  "Noch kein PDF.": "No PDF yet.",
  "PDF erstellen": "Create PDF",
  "Vorschau neu laden": "Reload preview",
  "Layout prüfen": "Check layout",
  "Vorherige Seite": "Previous page",
  "Nächste Seite": "Next page",
  "Noch kein PDF": "No PDF yet",
  "PDF aktuell": "PDF is up to date",
  "Text seit diesem PDF geändert": "Text changed since this PDF",
  "Änderungen noch nicht kompiliert": "Changes not compiled yet",
  "Vorschau aktuell": "Preview is up to date",
  " · Klick springt zur Quellzeile": " · Click to jump to the source line",
  "Echtes PDF{0}": "Real PDF{0}",
  "Browser-Vorschau · A4 · Klick springt zur Quellzeile":
    "Browser preview · A4 · Click to jump to the source line",
  Dokumentvorschau: "Document preview",
  "KI arbeitet … stoppen": "AI is working … stop",
  "Ordner {0}": "Folder {0}",
  "Suche fehlgeschlagen.": "Search failed.",
  "AI Studio": "AI Studio",
  Einstellungen: "Settings",
  "Seitenleiste schließen": "Close sidebar",
  Projektname: "Project name",
  Teilen: "Share",
  "PERSÖNLICHER ARBEITSBEREICH": "PERSONAL WORKSPACE",
  "In allen Dateien suchen": "Search all files",
  "In allen Dateien suchen (⌘⇧F · Strg+Umschalt+F)": "Search all files (⌘⇧F · Ctrl+Shift+F)",
  "Bild hochladen": "Upload image",
  "{0} ansehen": "View {0}",
  "Vorheriges Bild": "Previous image",
  "Nächstes Bild": "Next image",
  "{0} von {1}": "{0} of {1}",
  "Einpassen": "Fit to window",
  "Originalgröße": "Original size",
  "{0} × {1} Pixel": "{0} × {1} pixels",
  "Der Browser kann EPS nicht anzeigen. Im echten PDF erscheint die Abbildung.": "The browser can't show EPS. The figure appears in the real PDF.",
  "Bild hochladen (PNG, JPG, SVG, WebP, BMP, GIF)": "Upload image (PNG, JPG, SVG, WebP, BMP, GIF)",
  "Bilddateien auswählen": "Choose image files",
  "Neue Datei": "New file",
  "Text oder Dateiname …": "Text or file name …",
  "{0} in Editor einfügen": "Insert {0} into the editor",
  "In Editor einfügen": "Insert into the editor",
  "PNG · JPG · SVG · WebP": "PNG · JPG · SVG · WebP",
  Datei: "file",
  Dateien: "Files",
  ", die ersten {0} werden gezeigt": ", showing the first {0}",
  "{0} Treffer in {1} {2}{3}": "{0} results in {1} {2}{3}",
  "Kein Treffer im Text.": "No matches in the text.",
  "AKTUELLES GESPRÄCH": "CURRENT CONVERSATION",
  "Platz für gute Gedanken.": "Room for good ideas.",
  "Deine Fragen erscheinen hier.": "Your questions appear here.",
  LITERATURSUCHE: "LITERATURE SEARCH",
  "Quelle der Literatursuche": "Literature search source",
  "Literatur suchen": "Search literature",
  "Titel, Autor oder DOI …": "Title, author or DOI …",
  "{0} durchsuchen": "Search {0}",
  "Suchbegriffe werden an {0} gesendet.": "Search terms are sent to {0}.",
  arXiv: "arXiv",
  PubMed: "PubMed",
  "In .bib & zitieren": "Add to .bib & cite",
  "Fundierte Forschung.": "Well-founded research.",
  "Finde Literatur und übernimm echte Quellen in dein Paper.":
    "Find literature and bring real sources into your paper.",
  DOKUMENTSTRUKTUR: "DOCUMENT STRUCTURE",
  "Cloud-Projekt": "Cloud project",
  "Lokales Projekt": "Local project",
  Datenschutz: "Privacy",
  Projektdateien: "Project files",
  "Bitte ein Bild als PNG, JPG oder WebP wählen.": "Please choose a PNG, JPG or WebP image.",
  "Das Bild konnte nicht gelesen werden.": "The image couldn't be read.",
  "Foto oder Screenshot einer Formel, eines Diagramms oder einer Tabelle. Das Bild geht dafür an {0}.":
    "Photo or screenshot of a formula, diagram or table. The image is sent to {0} for this.",
  "Gewähltes Bild": "Selected image",
  "Bild wählen, hierher ziehen oder einfügen": "Choose an image, drag it here or paste it",
  "Bild für LaTeX wählen": "Choose an image for LaTeX",
  "Was zeigt das Bild?": "What does the image show?",
  "Hinweis zum Bild": "Note on the image",
  "Hinweis (optional), z. B. „x ist ein Vektor“": "Note (optional), e.g. “x is a vector”",
  "Erzeugter LaTeX-Code": "Generated LaTeX code",
  "TikZ-Grafiken zeichnet erst das echte PDF.": "TikZ graphics are only drawn in the real PDF.",
  "Liest das Bild …": "Reading the image …",
  "Neu umwandeln": "Convert again",
  Umwandeln: "Convert",
  "Am Cursor einfügen": "Insert at cursor",
  "Keine unterstützten Modelle gefunden. Eigene Modell-ID eingeben.":
    "No supported models found. Enter your own model ID.",
  "Trag den API-Schlüssel deines KI-Anbieters ein. Er bleibt in diesem Browser, und du behältst die Kontrolle über den Kontext.":
    "Enter the API key of your AI provider. It stays in this browser, and you stay in control of the context.",
  "Als PDF, für die Abgabe, für arXiv, für Word oder als vollständige Sicherung.":
    "As a PDF, for submission, for arXiv, for Word or as a complete backup.",
  "Füge deinem wissenschaftlichen Projekt eine Quelldatei hinzu.":
    "Add a source file to your research project.",
  "Prüft Zitate im Text und jeden Eintrag der Literaturdatei.":
    "Checks citations in the text and every entry in the bibliography.",
  "Lass eine neue Präambel vorschlagen und prüfe die Änderungen, bevor du sie übernimmst.":
    "Have a new preamble suggested and review the changes before you accept them.",
  "Eine Vorlage öffnet sich als neues Projekt. Hochschulvorlagen folgen veröffentlichten Vorgaben, sind aber nicht offiziell. Bitte mit deiner Betreuung abgleichen.":
    "A template opens as a new project. University templates follow published rules but are not official. Please check with your supervisor.",
  "Statische Prüfung des Quelltexts und der Browser-Vorschau. Keine vollständige TeX-Diagnose.":
    "Static check of the source and the browser preview. Not a complete TeX diagnosis.",
  "KI-Anbieter": "AI provider",
  "{0} {1} Die Modelle sind schnellste zuerst sortiert.":
    "{0} {1} Models are sorted fastest first.",
  "Eigenen Schlüssel bei {0} erstellen": "Create your own key at {0}",
  "Noch kein Zugang? Kostenlos starten mit {0}": "No access yet? Start for free with {0}",
  "{0} API-Schlüssel": "{0} API key",
  "Eigenen API-Schlüssel eingeben": "Enter your own API key",
  Modell: "Model",
  "Modelle laden": "Load models",
  "Verfügbare Modelle abrufen": "Fetch available models",
  "Zuerst Modelle laden": "Load models first",
  "Eigene Modell-ID (optional)": "Your own model ID (optional)",
  "Eigene Modell-ID": "Your own model ID",
  "Modell-ID aus deinem {0}-Konto": "Model ID from your {0} account",
  "Eigener Schlüssel · nur in diesem Browser": "Your own key · only in this browser",
  "Der Schlüssel wird nur lokal in diesem Browser gespeichert und nie in die Cloud übertragen – auch nicht, wenn du angemeldet bist. „Verbindung entfernen“ löscht ihn. Beim Senden gehen deine Nachricht, markierter Text, angehängte Bilder und der Kontext an {0}. Im automatischen Kontext sind das passende Abschnitte aus allen .tex-Dateien, die Gliederung und die Literaturliste; unter dem Chat steht, was mitgeht, und du kannst dort auf eigene Auswahl umstellen.":
    "The key is stored only locally in this browser and never sent to the cloud, even when you are signed in. “Remove connection” deletes it. When you send a message, your message, selected text, attached images and the context go to {0}. In automatic context these are matching sections from all .tex files, the outline and the list of references; below the chat you see what is included, and you can switch to your own selection there.",
  "Eine Verarbeitung in der EU wird nicht zugesichert.":
    "Processing within the EU is not guaranteed.",
  "Was mit deinen Daten passiert, je Anbieter": "What happens to your data, by provider",
  "Ich möchte den automatisch oder von mir gewählten Kontext bei KI-Anfragen an {0} senden.":
    "I want to send the context chosen automatically or by me to {0} with AI requests.",
  "Verbindung entfernen": "Remove connection",
  "Verbindung nutzen": "Use connection",
  "Geöffnetes Projekt zurücksetzen": "Reset the open project",
  "Löscht den lokalen Stand in diesem Browser und stellt das Beispielprojekt wieder her. Projekte in deiner Cloud bleiben erhalten.":
    "Deletes the local state in this browser and restores the sample project. Projects in your cloud are kept.",
  "Ja, alles zurücksetzen": "Yes, reset everything",
  "Projekt zurücksetzen": "Reset project",
  "Dein Projekt gehört dir": "Your project belongs to you",
  "Ohne Anmeldung liegt dein Paper nur lokal in diesem Browser, mit Konto zusätzlich in deiner Cloud. Der ZIP-Export sichert es unabhängig davon. Einladungen für gemeinsame Cloud-Projekte verwaltest du über „Teilen“.":
    "Without signing in, your paper is stored only locally in this browser; with an account it is also in your cloud. The ZIP export backs it up independently. Manage invitations to shared cloud projects under “Share”.",
  "Vorschau drucken / als PDF speichern": "Print preview / save as PDF",
  Dateiname: "File name",
  "Neuer Dateiname": "New file name",
  "kapitel/diskussion.tex": "chapters/discussion.tex",
  "Datei erstellen": "Create file",
  "{0} in .bib": "{0} in .bib",
  "{0} fehlend": "{0} missing",
  "Halluzination / Fehlt in .bib": "Hallucination / missing from .bib",
  "Crossref suchen": "Search Crossref",
  "DOI nicht live geprüft": "DOI not checked live",
  "In .bib vorhanden · {0}": "Found in .bib · {0}",
  "DOI live prüfen": "Check DOI live",
  "DOI nicht gefunden": "DOI not found",
  "Crossref nicht erreichbar": "Crossref can't be reached",
  "Keine Zitationen im Projekt gefunden.": "No citations found in the project.",
  "Art der Vorlage": "Kind of template",
  "Grundlage:": "Based on:",
  "{0} als neues Projekt öffnen": "Open {0} as a new project",
  "Vorlage auswählen": "Choose a template",
  "Die Vorlage ersetzt, was gerade geöffnet ist. Ein Cloud-Projekt bleibt in deiner Cloud erhalten; ein nur lokal gespeichertes Projekt bitte vorher als ZIP exportieren.":
    "The template replaces what is open right now. A cloud project is kept in your cloud; please export a project that is only stored locally as a ZIP first.",
  "Technik & Informatik": "Engineering & computer science",
  "Maschinelles Lernen": "Machine learning",
  "Psychologie & Sozialforschung": "Psychology & social research",
  Informatik: "Computer science",
  "Die KI erstellt einen überprüfbaren Vorschlag. Benötigte Klassen und Pakete müssen in deiner TeX-Umgebung verfügbar sein.":
    "The AI creates a suggestion you can review. The classes and packages it needs must be available in your TeX environment.",
  "Änderung vorschlagen": "Suggest change",
  "Keine statischen Layout-Probleme gefunden.": "No static layout problems found.",
  "Die Browser-Vorschau unterstützt Titel, Abschnitte, einfache Formeln und Zitate. Tabellen, TikZ, Bilder, komplexe Pakete und echte Seitenumbrüche benötigen einen vollständigen TeX-Compiler.":
    "The browser preview supports titles, sections, simple formulas and citations. Tables, TikZ, images, complex packages and real page breaks need a full TeX compiler.",
  "Mit KI prüfen": "Check with AI",
  "Projekt importiert": "Project imported",
  "Der Browser konnte das Projekt nicht lokal speichern. Bitte als ZIP exportieren.":
    "The browser couldn't save the project locally. Please export it as a ZIP.",
  "Die Bilder sind zu groß für den lokalen Speicher und gehen beim Neuladen verloren. Bitte als ZIP exportieren.":
    "The images are too large for local storage and will be lost on reload. Please export the project as a ZIP.",
  "Die Bilder dieses Projekts waren nicht mehr im Browser gespeichert.":
    "This project's images were no longer stored in the browser.",
  "Das Studio ist in einem zweiten Tab geöffnet. Lokal bleibt nur der Stand, der zuletzt bearbeitet wurde. Bitte nur in einem Tab schreiben.":
    "The studio is open in a second tab. Only the version edited last is kept locally. Please write in one tab only.",
  "Browser-Vorschau aktualisiert": "Browser preview updated",
  "Du kannst dieses Projekt nur lesen.": "You can only read this project.",
  "Das Projekt wird gerade verbunden. Bitte gleich noch einmal versuchen.":
    "The project is still connecting. Please try again in a moment.",
  "Dateien und Bilder lassen sich nicht vorschlagen, nur Änderungen am Text.":
    "Files and images can't be suggested, only changes to the text.",
  "{0}: Nur PNG, JPG, SVG, WebP, PDF oder EPS werden unterstützt.":
    "{0}: only PNG, JPG, SVG, WebP, PDF or EPS are supported.",
  "Bild konnte nicht gelesen werden.": "The image couldn't be read.",
  "Abbildung mit {0} eingefügt": "Figure with {0} inserted",
  "{0} gelöscht": "{0} deleted",
  "Änderung konnte nicht übernommen werden.": "The change couldn't be applied.",
  "Änderung zurückgenommen": "Change undone",
  "Änderung konnte nicht zurückgenommen werden.": "The change couldn't be undone.",
  "1 Änderung eingesetzt": "1 change applied",
  "{0} Änderungen eingesetzt": "{0} changes applied",
  "{0}{1} von {2} Vorschlägen passten nicht zur Datei und stehen noch im Chat.":
    "{0}{1} of {2} suggestions did not match the file and are still in the chat.",
  "Eine neue Quelle ist nicht bestätigt.": "One new source is not confirmed.",
  "{0} neue Quellen sind nicht bestätigt.": "{0} new sources are not confirmed.",
  "Eine Stelle wurde inzwischen bearbeitet und blieb unverändert.":
    "One passage was edited in the meantime and was left unchanged.",
  "LaTeX-Code eingefügt": "LaTeX code inserted",
  "Antwort gestoppt": "Answer stopped",
  "Export fehlgeschlagen. Bitte erneut versuchen.": "Export failed. Please try again.",
  "Import fehlgeschlagen.": "Import failed.",
  "Quelle {0} eingefügt": "Source {0} inserted",
  "Die Dateien wurden inzwischen geändert.": "The files have changed in the meantime.",
  "Die Änderung der KI passte nicht zum Text. Bitte versuche es noch einmal.":
    "The AI's change did not match the text. Please try again.",
  "Die KI hat keine Änderung vorgeschlagen.": "The AI did not suggest a change.",
  "{0} von {1} Änderungen passten nicht und wurden ausgelassen.":
    "{0} of {1} changes did not match and were left out.",
  "Diese Stelle wurde inzwischen geändert. Der Vorschlag passt nicht mehr.":
    "This passage has changed since. The suggestion no longer fits.",
  "Darüber hat schon jemand anderes entschieden.": "Someone else has already decided on this.",
  "Die Stelle wurde gerade geändert. Vorgeschlagen war: {0}":
    "The passage was just changed. The suggestion was: {0}",
  "Änderung vorgeschlagen": "Change suggested",
  "{0} Änderungen vorgeschlagen": "{0} changes suggested",
  "Diese Stelle steht nicht im PDF.": "This passage is not in the PDF.",
  "Quelle {0} steht jetzt in der .bib-Datei": "Source {0} is now in the .bib file",
  "Beleg {0} entfernt": "Citation {0} removed",
  "Zustimmung zurückgezogen. Vor dem nächsten PDF fragt die App wieder.":
    "Consent withdrawn. The app will ask again before the next PDF.",
  "Diese Stelle hat LaTeX selbst erzeugt, etwa ein Verzeichnis.":
    "LaTeX generated this part itself, such as a table of contents.",
  "KI-Assistent öffnen": "Open AI assistant",
  "Zur Startseite": "Go to the start page",
  "Projekt wechseln": "Switch project",
  "Offline · lokal gespeichert": "Offline · saved locally",
  "Speichert…": "Saving…",
  "In Cloud gespeichert": "Saved in the cloud",
  "Cloud nicht erreichbar · lokal gespeichert": "Cloud not reachable · saved locally",
  "Lokal gespeichert": "Saved locally",
  "{0} ist gerade hier{1}": "{0} is here right now{1}",
  "Gerade im Projekt: {0}": "In the project right now: {0}",
  "API-Schlüssel": "API key",
  Exportieren: "Export",
  Arbeitsbereich: "Workspace",
  "Zum Beispiel .tex, .bib, .sty, .cls oder .csv; ohne Endung wird es eine .tex-Datei. Ordner mit / anlegen.": "For example .tex, .bib, .sty, .cls or .csv; without an ending it becomes a .tex file. Use / to create folders.",
  "{0} ist größer als {1} MB. Bitte verkleinern.": "{0} is larger than {1} MB. Please make it smaller.",
  "Konvertiere die Präambel von {0} für {1}. Gib eine überprüfbare diff-json-Änderung zurück. Erhalte den Inhalt und alle Zitationen.": "Convert the preamble of {0} for {1}. Return a reviewable diff-json change. Keep the content and all citations.",
  "Bitte nur Buchstaben, Ziffern, Leerzeichen, Punkt, _ und - verwenden. Ordner mit / trennen.": "Please use only letters, digits, spaces, dots, _ and -. Separate folders with /.",
  "Ein Ordner kann nicht so heißen wie eine Datei.": "A folder cannot have the same name as a file.",
  "Die Endung {0} muss bleiben.": "The ending {0} has to stay.",
  "Die letzte .tex-Datei lässt sich nicht löschen.": "The last .tex file can't be deleted.",
  "Zu {0} gibt es offene Vorschläge. Bitte zuerst darüber entscheiden.": "There are open suggestions for {0}. Please decide on them first.",
  "Die Kommentare blieben beim alten Dateinamen.": "The comments stayed with the old file name.",
  "Kommentare mitnehmen": "Moving the comments",
  "{0} heißt jetzt {1}": "{0} is now called {1}",
  "{0} heißt jetzt {1}. Ein Verweis wurde angepasst.": "{0} is now called {1}. One reference was updated.",
  "{0} heißt jetzt {1}. {2} Verweise wurden angepasst.": "{0} is now called {1}. {2} references were updated.",
  "Kopie {0} angelegt": "Created the copy {0}",
  "Herunterladen fehlgeschlagen.": "Download failed.",
  "Bilder bitte hochladen.": "Please upload images instead.",
  "Bitte einen anderen Dateinamen verwenden.": "Please use another file name.",
  "Dateien hochladen": "Upload files",
  "Dateien hochladen (LaTeX, Literatur, Daten, Bilder)": "Upload files (LaTeX, bibliography, data, images)",
  "Dateien für das offene Projekt auswählen": "Choose files for the open project",
  "Dateiaktionen": "File actions",
  "Umbenennen oder verschieben": "Rename or move",
  "Herunterladen": "Download",
  "Datei löschen": "Delete file",
  "Sie wird noch verwendet in: {0}. Der Verweis dort bleibt stehen und führt dann ins Leere.": "It is still used in: {0}. The reference there stays and will lead nowhere.",
  "Neuer Name für {0}": "New name for {0}",
  "Mit / in einen Ordner verschieben, zum Beispiel kapitel/{0}": "Use / to move it into a folder, for example chapters/{0}",
  "Bild {0} speichern": "Saving the image {0}",
  "Bild {0} laden": "Loading the image {0}",
  "Bilder löschen": "Deleting the images",
  "bis du sie löschst. Von automatisch gesicherten Versionen bleiben die letzten 50 je Projekt. Bilder über 2 MB bleiben im Dateispeicher der Cloud, bis das ganze Projekt gelöscht wird.": "until you delete them. The latest 50 automatically saved versions of each project are kept. Images over 2 MB stay in the cloud's file storage until the whole project is deleted.",
  "Diese Datei existiert bereits.": "This file already exists.",
  "Trag einen API-Schlüssel ein, um einen Formatvorschlag zu erstellen.":
    "Enter an API key to create a format suggestion.",
  "Vorlage „{0}“ geöffnet": "Template “{0}” opened",
  "Projekt zurückgesetzt": "Project reset",
  "Prüfe diese möglichen Layout-Probleme und schlage konkrete Reparaturen vor:\n{0}":
    "Check these possible layout problems and suggest specific fixes:\n{0}",
  "Projekt importieren": "Import project",
  "Welches Projekt möchtest du öffnen?": "Which project do you want to open?",
  "Der Export enthält {0} Projekte. Für ein weiteres lädst du dieselbe Datei später noch einmal hoch.":
    "The export contains {0} projects. To get another one, upload the same file again later.",
  "Vorschlag von {0}": "Suggestion by {0}",
  "Gleichzeitig geändert: {0}. Deine Fassung wurde behalten.":
    "Changed at the same time: {0}. Your version was kept.",
  "Speichern in der Cloud fehlgeschlagen. Bitte erneut versuchen.":
    "Saving to the cloud failed. Please try again.",
  "Speichern in der Cloud fehlgeschlagen.": "Saving to the cloud failed.",
  "Cloud-Projekte konnten nicht geladen werden.": "Couldn't load the cloud projects.",
  "Dieses Projekt existiert nicht mehr.": "This project no longer exists.",
  "Projekt konnte nicht geöffnet werden.": "Couldn't open the project.",
  "Projekt konnte nicht angelegt werden.": "Couldn't create the project.",
  "Du darfst dieses Projekt nicht umbenennen.": "You are not allowed to rename this project.",
  "Umbenennen fehlgeschlagen.": "Couldn't rename the project.",
  "Projekt verlassen": "You left the project",
  "Projekt gelöscht": "Project deleted",
  "Löschen fehlgeschlagen.": "Couldn't delete the project.",
  "Profil gespeichert": "Profile saved",
  "Profil konnte nicht gespeichert werden.": "Couldn't save the profile.",
  "Abgemeldet. Das geöffnete Projekt bleibt lokal in diesem Browser.":
    "Signed out. The open project stays in this browser.",
  "Abmelden fehlgeschlagen.": "Couldn't sign out.",
  "Kommentare konnten nicht geladen werden.": "Couldn't load the comments.",
  "Vorschläge konnten nicht geladen werden.": "Couldn't load the suggestions.",
  "Vorschlagen fehlgeschlagen.": "Couldn't send the suggestion.",
  "Vorschlag konnte nicht bearbeitet werden.": "Couldn't process the suggestion.",
  "Vorschlag konnte nicht zurückgezogen werden.": "Couldn't withdraw the suggestion.",
  "Kommentieren fehlgeschlagen.": "Couldn't add the comment.",
  "Kommentar konnte nicht geändert werden.": "Couldn't change the comment.",
  "Kommentar konnte nicht gelöscht werden.": "Couldn't delete the comment.",
  "Die Mendeley-Anmeldung ist abgelaufen. Bitte erneut anmelden.":
    "The Mendeley sign-in has expired. Please sign in again.",
  "Abgleich fehlgeschlagen.": "Sync failed.",
  "Der Eintrag „{0}“ in {1} ist nicht abgeschlossen (Klammer fehlt).":
    "The entry “{0}” in {1} is not closed (missing brace).",
  "{0} mit vorhandenen Einträgen verknüpft": "{0} linked to existing entries",
  "Literatur abgeglichen: {0}": "Bibliography synced: {0}",
  "Literatur ist auf dem neuesten Stand": "The bibliography is up to date",
  "Der Browser hat das Anmeldefenster blockiert.": "The browser blocked the sign-in window.",
  "Die Mendeley-Anmeldung wurde nicht abgeschlossen.": "The Mendeley sign-in was not completed.",
  "PDF nicht verfügbar.": "PDF not available.",
  "Eintrag öffnen": "Open entry",
  "Du kannst dieses Projekt jetzt nur noch lesen.": "You can only read this project now.",
  "Du kannst in diesem Projekt jetzt kommentieren und Änderungen vorschlagen.":
    "You can now comment and suggest changes in this project.",
  "Du kannst dieses Projekt jetzt bearbeiten.": "You can now edit this project.",
  "LaTeX hat trotz Fehlern ein PDF erstellt. Es kann unvollständig sein.":
    "LaTeX created a PDF despite errors. It may be incomplete.",
  "LaTeX hat das PDF ohne Fehler erstellt.": "LaTeX created the PDF without errors.",
  "PDF erstellt, aber LaTeX hat Fehler gemeldet": "PDF created, but LaTeX reported errors",
  "Das PDF konnte nicht erstellt werden.": "The PDF couldn't be created.",
  "Das Projekt oder sein PDF ist für den LaTeX-Dienst zu groß.":
    "The project or its PDF is too large for the LaTeX service.",
  "Zu viele PDFs in kurzer Zeit. Bitte warte eine Minute.":
    "Too many PDFs in a short time. Please wait a minute.",
  "Der LaTeX-Dienst ist gerade ausgelastet. Bitte versuche es gleich noch einmal.":
    "The LaTeX service is busy right now. Please try again in a moment.",
  "Das Übersetzen hat zu lange gedauert und wurde abgebrochen. Oft steckt eine Endlosschleife dahinter.":
    "Typesetting took too long and was stopped. Often an endless loop is the reason.",
  "LaTeX hat Fehler gemeldet": "LaTeX reported errors",
  "Das PDF konnte nicht erstellt werden": "The PDF couldn't be created",
  "arXiv ist gerade nicht erreichbar. Bitte erneut versuchen.":
    "arXiv can't be reached right now. Please try again.",
  "Seite nicht gefunden": "Page not found",
  "Diese Seite gibt es nicht oder sie wurde verschoben.": "This page doesn't exist or has moved.",
  "Diese Seite konnte nicht geladen werden": "This page couldn't be loaded",
  "Bei uns ist etwas schiefgelaufen. Versuche es erneut oder gehe zurück zur Startseite.":
    "Something went wrong on our side. Try again or go back to the start page.",
  "Erneut versuchen": "Try again",
  "Ort: {0}": "Location: {0}",
  Wann: "When",
  Was: "What",
  "Angaben des Anbieters": "Information from the provider",
  "Zum Arbeitsbereich": "Open the workspace",
  "Deine Arbeit wird in der EU gespeichert und in der EU gesetzt. Ohne Konto bleibt sie in deinem Browser, bis du ein PDF erstellst oder die KI fragst.":
    "Your work is stored in the EU and typeset in the EU. Without an account it stays in your browser until you create a PDF or ask the AI.",
  "Ohne Konto bleibt deine Arbeit in deinem Browser, bis du selbst ein PDF erstellst oder die KI fragst. Hier steht, wer dann was bekommt.":
    "Without an account your work stays in your browser until you create a PDF or ask the AI yourself. This page says who then receives what.",
  "In deinem Browser": "In your browser",
  "KI-Anfragen": "AI requests",
  "Der Kontext kann bei kurzen Arbeiten der gesamte Text sein. Bei langen sind es passende Abschnitte aus allen Kapiteln, dazu Gliederung, Labels und Literaturliste. Unter dem Chat siehst du, was mitgeht, und kannst es selbst auswählen.":
    "For short papers the context can be the entire text. For long ones it is matching sections from all chapters, plus the outline, labels and list of references. Below the chat you see what is included and can choose it yourself.",
  "Ist ein Schlüssel gespeichert, baut die App beim Öffnen schon eine leere Verbindung zu diesem Anbieter auf; Inhalte gehen erst mit deiner Frage hinaus.":
    "If a key is saved, the app already opens an empty connection to that provider when it starts; content only leaves with your question.",
  "Echtes PDF": "Real PDF",
  "Konto und Cloud": "Account and cloud",
  "Ein Konto ist freiwillig. Zugriff auf ein Cloud-Projekt haben du und die Personen, die du einlädst. Wer die Datenbank betreibt, kann technisch darauf zugreifen; die Projekte sind nicht Ende-zu-Ende-verschlüsselt.":
    "An account is optional. You and the people you invite have access to a cloud project. Whoever runs the database is technically able to access it; the projects are not end-to-end encrypted.",
  Literatur: "Literature",
  "Auslieferung der App": "Delivery of the app",
  "Angaben zu den Anbietern zuletzt abgeglichen am {0}. „Ungeprüft“ heißt: Es liegt kein Beleg vor, deshalb versprechen wir nichts.":
    "Statements about the providers last checked on {0}. “Unverified” means there is no evidence, so we promise nothing.",
  "Die beiden Passwörter stimmen nicht überein.": "The two passwords don't match.",
  "Bitte wähle ein Passwort, das sich vom bisherigen unterscheidet.":
    "Please choose a password that differs from the previous one.",
  "Dieses Passwort ist zu unsicher. Bitte wähle ein anderes.":
    "This password is too weak. Please choose another one.",
  "Das Passwort konnte nicht geändert werden. Bitte fordere einen neuen Link an.":
    "The password couldn't be changed. Please request a new link.",
  "Neues Passwort festlegen": "Set a new password",
  "Link wird geprüft …": "Checking the link …",
  "Dieser Link ist ungültig oder abgelaufen. Fordere in der Anmeldung unter „Passwort vergessen?“ einen neuen an.":
    "This link is invalid or has expired. Request a new one under “Forgot your password?” when signing in.",
  "Zum Studio": "To the studio",
  "Dein Passwort ist geändert und du bist angemeldet.":
    "Your password has been changed and you are signed in.",
  "Weiter zum Studio": "Continue to the studio",
  "Neues Passwort": "New password",
  "Passwort wiederholen": "Repeat password",
  "Passwort speichern": "Save password",
  "Der Export konnte nicht gelesen werden.": "The export couldn't be read.",
  "Umzug in einem Klick": "Move in one click",
  "Prism ist offline – hier weiterschreiben": "Prism is offline. Continue writing here",
  "Lade deinen Export aus Prism oder Overleaf hoch. Dein Projekt ist sofort geöffnet, mit allen Dateien, deiner Literatur und deinen Bildern.":
    "Upload your export from Prism or Overleaf. Your project opens right away, with all files, your bibliography and your images.",
  "Export hier ablegen": "Drop the export here",
  "ZIP aus Prism oder Overleaf, auch mit mehreren Projekten, oder einzelne Dateien":
    "ZIP from Prism or Overleaf, also with several projects, or single files",
  "Wird gelesen …": "Reading …",
  "Export auswählen": "Choose export",
  "Export aus Prism oder Overleaf": "Export from Prism or Overleaf",
  "Der Export enthält {0} Projekte. Welches möchtest du öffnen? Die anderen holst du später mit derselben Datei.":
    "The export contains {0} projects. Which one do you want to open? You can get the others later with the same file.",
  "Projekt auswählen": "Choose a project",
  "In diesem Browser liegt bereits „{0}“, das nicht in der Cloud gesichert ist. Es wird durch „{1}“ ersetzt.":
    "This browser already holds “{0}”, which is not saved in the cloud. It will be replaced by “{1}”.",
  "Ersetzen und öffnen": "Replace and open",
  "Vorhandenes Projekt ersetzen": "Replace existing project",
  "So bekommst du deine Projekte aus Prism": "How to get your projects out of Prism",
  "Der Export in Prism selbst geht nicht mehr. Du kannst deine Projekte aber":
    "The export in Prism itself no longer works. But you can still request your projects from OpenAI",
  "bis zum 1. Januar 2027": "until 1 January 2027",
  "bei OpenAI anfordern. Bis zum 1. Februar 2027 löscht OpenAI die Daten.":
    ". OpenAI deletes the data by 1 February 2027.",
  "Öffne das": "Open the",
  "Datenschutzportal von OpenAI": "OpenAI privacy portal",
  "und wähle „Make a Privacy Request“, „I have a consumer ChatGPT account“ und dann „Download my data“.":
    "and choose “Make a Privacy Request”, “I have a consumer ChatGPT account” and then “Download my data”.",
  "Melde dich mit dem Konto an, das du für Prism benutzt hast, und fordere alle Daten an.":
    "Sign in with the account you used for Prism and request all data.",
  "Warte auf die E-Mail vom OpenAI Privacy Center, das dauert mindestens 24 Stunden. Dort führt „View My Report“ zu „Download Archive“.":
    "Wait for the email from the OpenAI Privacy Center, which takes at least 24 hours. There, “View My Report” leads to “Download Archive”.",
  "Lade das Archiv hier hoch. Das Studio nimmt daraus nur den Ordner „Prism“. Ist es größer als 200 MB, entpacke es und lade nur diesen Ordner als ZIP hoch.":
    "Upload the archive here. The studio only takes the “Prism” folder from it. If it is larger than 200 MB, unpack it and upload only that folder as a ZIP.",
  "Projekte, die dir jemand freigegeben hat, sind nicht dabei: Bitte die Person, der sie gehören, um eine Kopie. Bei gesperrten Konten und Konten von Business, Enterprise oder Edu schreibst du von deiner Prism-Adresse an support@openai.com, Betreff „Prism project export issue“.":
    "Projects someone shared with you are not included: ask the owner for a copy. For suspended accounts and for Business, Enterprise or Edu accounts, write from your Prism address to support@openai.com with the subject “Prism project export issue”.",
  "Anleitung von OpenAI": "Instructions from OpenAI",
  "Das kommt mit": "What comes along",
  "Alle .tex-Dateien samt Ordnern und verschachtelten Kapiteln, die Hauptdatei wird erkannt":
    "All .tex files with their folders and nested chapters; the main file is detected",
  "Literatur (.bib) sowie eigene Klassen und Stile (.cls, .sty, .bst)":
    "Bibliography (.bib) and your own classes and styles (.cls, .sty, .bst)",
  "Bilder als PNG, JPG, SVG, WebP, PDF und EPS": "Images as PNG, JPG, SVG, WebP, PDF and EPS",
  "Der Titel deines Dokuments als Projektname": "Your document's title as the project name",
  "Gut zu wissen": "Good to know",
  "Abbildungen als PDF oder EPS erscheinen im heruntergeladenen PDF, nicht in der Vorschau":
    "Figures in PDF or EPS format appear in the downloaded PDF, not in the preview",
  "Kommentare und Versionsverlauf aus dem alten Werkzeug stecken nicht im Export":
    "Comments and version history from the old tool are not part of the export",
  "Mit einem Konto liegt dein Projekt zusätzlich in der Cloud und lässt sich teilen":
    "With an account your project is also in the cloud and can be shared",
  "Modelle konnten nicht geladen werden. API-Schlüssel und Berechtigung prüfen.":
    "Couldn't load the models. Please check the API key and its permissions.",
  "{0} konnte die Anfrage nicht verarbeiten.": "{0} couldn't process the request.",
  "{0} hat keinen Text zurückgegeben. Bitte die Anfrage neu formulieren.":
    "{0} returned no text. Please rephrase the request.",
  "Ohne Titel": "Untitled",
  Unbekannt: "Unknown",
  "Bild konnte nicht verarbeitet werden.": "The image couldn't be processed.",
  "Unvollständig, ohne {0}": "Incomplete, without {0}",
  "„{0}“ ist keine Jahreszahl": "“{0}” is not a year",
  "Das Jahr {0} liegt in der Zukunft": "The year {0} is in the future",
  "Seitenbereich „{0}“ braucht in LaTeX zwei Striche":
    "The page range “{0}” needs two hyphens in LaTeX",
  "Die DOI steht als Link statt als reine Kennung":
    "The DOI is a link instead of the plain identifier",
  "Der Stil schreibt deutsche Substantive im Titel klein":
    "This style puts German nouns in the title in lower case",
  "APA nennt die DOI, sofern es eine gibt": "APA gives the DOI if there is one",
  "IEEE nennt bei Webseiten das Abrufdatum (urldate)":
    "IEEE gives the access date for websites (urldate)",
  "IEEE nennt bei Tagungsbeiträgen den Ort (address)":
    "IEEE gives the location for conference papers (address)",
  "DIN ISO 690 verlangt bei Webseiten das Abrufdatum (urldate)":
    "DIN ISO 690 requires the access date for websites (urldate)",
  "DIN ISO 690 nennt bei Büchern den Verlagsort (address)":
    "DIN ISO 690 gives the place of publication for books (address)",
  "Vornamen sind uneinheitlich: {0} ausgeschrieben, {1} nur als Initialen.":
    "First names are inconsistent: {0} written out, {1} as initials only.",
  "Zeitschriften sind uneinheitlich: {0} abgekürzt, {1} ausgeschrieben.":
    "Journals are inconsistent: {0} abbreviated, {1} written out.",
  "Das Dokument legt mehrere Stile fest ({0}); nur einer kann gelten.":
    "The document sets several styles ({0}); only one can apply.",
  "{0} gibt es nur mit dem Paket biblatex, das hier nicht geladen ist.":
    "{0} only works with the biblatex package, which is not loaded here.",
  "Die Stelle wurde inzwischen bearbeitet und lässt sich nicht mehr umschalten.":
    "This passage has been edited since and can no longer be switched.",
  "Crossref ist gerade nicht erreichbar. Bitte erneut versuchen.":
    "Crossref can't be reached right now. Please try again.",
  "DOI-Prüfung momentan nicht verfügbar.": "The DOI check is not available right now.",
  "PubMed ist gerade nicht erreichbar. Bitte erneut versuchen.":
    "PubMed can't be reached right now. Please try again.",
  "{0} kennt diese Kennung nicht.": "{0} doesn't know this identifier.",
  "Bei {0} gefunden: „{1}“": "Found at {0}: “{1}”",
  "Die Kennung gehört bei {0} zu einem anderen Titel: „{1}“":
    "At {0} the identifier belongs to another title: “{1}”",
  "In Crossref und arXiv gibt es keinen passenden Titel. Bücher und graue Literatur fehlen dort oft – bitte von Hand prüfen.":
    "There is no matching title in Crossref and arXiv. Books and grey literature are often missing there, so please check by hand.",
  "Crossref kennt diese DOI nicht, und OpenAlex ist gerade nicht erreichbar.":
    "Crossref doesn't know this DOI, and OpenAlex can't be reached right now.",
  "Crossref ist gerade nicht erreichbar.": "Crossref can't be reached right now.",
  "arXiv ist gerade nicht erreichbar.": "arXiv can't be reached right now.",
  "Der Eintrag hat weder Titel noch DOI.": "The entry has neither a title nor a DOI.",
  Titel: "Title",
  Autor: "Author",
  Jahr: "Year",
  passen: "do",
  passt: "does",
  "{0} {1} nicht. {2} kennt {3}.": "{0} {1} not match. {2} lists {3}.",
  "Steht nicht in der .bib-Datei, und die KI hat keinen Titel dazu genannt.":
    "Not in the .bib file, and the AI gave no title for it.",
  "{0} von {1} Abfragen sind fehlgeschlagen, die Quelle ist ungeprüft.":
    "{0} of {1} lookups failed, so the source is unchecked.",
  "Crossref, arXiv und PubMed kennen diese Quelle nicht. Sie könnte erfunden sein.":
    "Crossref, arXiv and PubMed don't know this source. It may be made up.",
  "{0} fehlgeschlagen. Bitte Verbindung prüfen und erneut versuchen.":
    "“{0}” failed. Please check your connection and try again.",
  "Projekte laden": "Load projects",
  "Projekt laden": "Load project",
  "Projekt anlegen": "Create project",
  "Speichern in der Cloud": "Save to the cloud",
  "Projekt prüfen": "Check project",
  Umbenennen: "Rename",
  "Bitte gib eine gültige E-Mail-Adresse ein.": "Please enter a valid email address.",
  "Das ist deine eigene Adresse – du hast bereits Zugriff.":
    "That is your own address; you already have access.",
  "Diese Person ist bereits eingeladen.": "This person has already been invited.",
  "Einladungen laden": "Load invitations",
  "Zugriff ändern": "Change access",
  "Einladungs-E-Mail": "Invitation email",
  "Profil laden": "Load profile",
  "E-Mail oder Passwort ist falsch.": "Email or password is incorrect.",
  "Bitte bestätige zuerst deine E-Mail-Adresse über den Link in der Bestätigungs-Mail.":
    "Please confirm your email address first, using the link in the confirmation email.",
  "Das Passwort muss mindestens {0} Zeichen lang sein.":
    "The password must be at least {0} characters long.",
  "Zu viele Versuche. Bitte warte einen Moment und versuche es erneut.":
    "Too many attempts. Please wait a moment and try again.",
  "Die Registrierung ist derzeit deaktiviert.": "Creating accounts is currently disabled.",
  "Anmeldung fehlgeschlagen. Bitte versuche es erneut.": "Sign-in failed. Please try again.",
  "Kommentare laden": "Load comments",
  "Bitte schreibe zuerst einen Kommentar.": "Please write a comment first.",
  "Kommentar ändern": "Change comment",
  "Nicht zusammenpassende Umgebung: {0}": "Mismatched environment: {0}",
  "Nicht geschlossene Umgebung: {0}": "Unclosed environment: {0}",
  "Lange untrennbare Zeichenfolge: mögliches Overfull \\hbox.":
    "Long unbreakable string: possible overfull \\hbox.",
  "Zirkuläre Einbindung: {0}": "Circular include: {0}",
  "Datei fehlt: {0}": "File missing: {0}",
  "Umgebung „{0}“ wird nicht geschlossen.": "Environment “{0}” is not closed.",
  "Bilddatei „{0}“ fehlt im Projekt.": "Image file “{0}” is missing from the project.",
  "Zitat „{0}“ ist in references.bib nicht definiert.":
    "Citation “{0}” is not defined in references.bib.",
  "Label „{0}“ ist mehrfach definiert.": "Label “{0}” is defined more than once.",
  "Verweis auf „{0}“ ist nicht definiert.": "Reference to “{0}” is not defined.",
  "In Word von Hand einfügen (PDF und EPS lassen sich nicht einbetten): {0}.":
    "Insert by hand in Word (PDF and EPS can't be embedded): {0}.",
  "{0}-Anfrage fehlgeschlagen ({1}). {2}": "{0} request failed ({1}). {2}",
  "Der Vorschlag enthält keine Änderung.": "The suggestion contains no change.",
  "Die Originalstelle hat sich geändert. Bitte einen neuen Vorschlag anfordern.":
    "The original passage has changed. Please ask for a new suggestion.",
  "Die Datei {0} gibt es in diesem Projekt nicht.": "There is no file {0} in this project.",
  "Mit aktuellem Text neu anfragen": "Ask again with the current text",
  "Nicht eingesetzt.": "Not applied.",
  "Deine Änderung „{0}“ an {1} passte nicht zum aktuellen Text. Bitte setze sie noch einmal um, auf Grundlage der Datei, wie sie jetzt ist.":
    "Your change “{0}” to {1} did not match the current text. Please make it again, based on the file as it is now.",
  "{0}: {1}, Zeile {2}": "{0}: {1}, line {2}",
  "Die Originalstelle ist nicht eindeutig. Bitte einen präziseren Vorschlag anfordern.":
    "The original passage is ambiguous. Please ask for a more precise suggestion.",
  "Die Stelle wurde inzwischen bearbeitet und lässt sich nicht zurücknehmen.":
    "This passage has been edited since and can't be undone.",
  "Gemini konnte die Anfrage nicht verarbeiten.": "Gemini couldn't process the request.",
  "Gemini hat keinen Text zurückgegeben. Bitte die Anfrage neu formulieren.":
    "Gemini returned no text. Please rephrase the request.",
  "Mathe-Zeichen außerhalb einer Formel: Hier fehlt ein $.":
    "Math symbol outside a formula: a $ is missing here.",
  "Hier fehlt eine geschweifte Klammer {0}.": "A brace {0} is missing here.",
  "Eine schließende Klammer } zu viel, oder ein $ fehlt.":
    "One closing brace } too many, or a $ is missing.",
  "Eine schließende Klammer } zu viel.": "One closing brace } too many.",
  "Mehr Spalten (&) in der Zeile, als die Tabelle hat.":
    "More columns (&) in this row than the table has.",
  "Ein & außerhalb einer Tabelle. Als Zeichen: \\&.": "An & outside a table. As a character: \\&.",
  "Eine Klammer { wurde nicht geschlossen.": "An opening brace { was not closed.",
  "Bis zum Dateiende fehlt eine schließende Klammer }.":
    "A closing brace } is missing before the end of the file.",
  "Ein # im Text. Als Zeichen: \\#.": "A # in the text. As a character: \\#.",
  "Die Datei „{0}“ fehlt im Projekt oder das Paket gibt es nicht.":
    "The file “{0}” is missing from the project, or the package doesn't exist.",
  "Unbekannte Umgebung „{0}“: Tippfehler oder fehlendes Paket.":
    "Unknown environment “{0}”: typo or missing package.",
  "\\begin{{0}} aus Zeile {1} wird mit \\end{{2}} geschlossen.":
    "\\begin{{0}} from line {1} is closed with \\end{{2}}.",
  "Zu \\end{{0}} fehlt das passende \\begin{{1}}.": "\\end{{0}} has no matching \\begin{{1}}.",
  "Ein \\\\ steht dort, wo keine Zeile endet.": "There is a \\\\ where no line ends.",
  "Das Paket „{0}“ wird zweimal mit verschiedenen Optionen geladen.":
    "The package “{0}” is loaded twice with different options.",
  "Das Zeichen „{0}“ kennt LaTeX hier nicht.": "LaTeX doesn't know the character “{0}” here.",
  "Die Quelle „{0}“ steht nicht in der Literaturdatei.":
    "The source “{0}” is not in the bibliography.",
  "Zu \\ref{{0}} gibt es kein \\label.": "\\ref{{0}} has no matching \\label.",
  "diesen Fehler": "this error",
  "diese Fehler": "these errors",
  "Behebe {0} aus dem echten LaTeX-Lauf. Ändere nur, was dafür nötig ist, und lass den übrigen Text unverändert.\n\n{1}":
    "Fix {0} from the real LaTeX run. Change only what is needed and leave the rest of the text as it is.\n\n{1}",
  Sammlung: "Collection",
  "Zotero ist gerade nicht erreichbar. Bitte erneut versuchen.":
    "Zotero can't be reached right now. Please try again.",
  "Zotero lehnt den Schlüssel ab. Bitte einen Schlüssel mit Lesezugriff auf die Bibliothek verwenden.":
    "Zotero rejects the key. Please use a key with read access to the library.",
  "Zotero ist gerade ausgelastet. Der nächste Abgleich versucht es erneut.":
    "Zotero is busy right now. The next sync will try again.",
  "Zotero kennt diesen Schlüssel nicht.": "Zotero doesn't know this key.",
  Gruppe: "Group",
  "Dieses PDF liegt nicht im Zotero-Speicher.": "This PDF is not in Zotero storage.",
  "Mendeley ist gerade nicht erreichbar. Bitte erneut versuchen.":
    "Mendeley can't be reached right now. Please try again.",
  "Mehr als 500 Einträge auf einmal gibt Mendeley nicht her. Bitte kleinere Ordner wählen.":
    "Mendeley doesn't return more than 500 entries at once. Please choose smaller folders.",
  "Mendeley hat die Anmeldung nicht bestätigt.": "Mendeley did not confirm the sign-in.",
  "Zu dieser Quelle liegt in Mendeley keine Datei.":
    "There is no file for this source in Mendeley.",
  "Live-Änderung nicht lesbar": "Live change can't be read",
  "Das Live-Dokument konnte nicht angelegt werden.": "The live document couldn't be created.",
  "Live-Änderungen holen": "Fetch live changes",
  "{0} fehlgeschlagen. Bitte Verbindung prüfen.": "“{0}” failed. Please check your connection.",
  "Live-Dokument laden": "Load live document",
  "Live-Dokument anlegen": "Create live document",
  "Live-Änderung senden": "Send live change",
  "Zugriff prüfen": "Check access",
  "Das entpackte Projekt ist zu groß (max. 10 MB).":
    "The unpacked project is too large (max. 10 MB).",
  "Im Export wurden keine LaTeX-Dateien (.tex) gefunden.":
    "No LaTeX files (.tex) were found in the export.",
  "„{0}“ konnte nicht gelesen werden.": "“{0}” couldn't be read.",
  "„{0}“ im Archiv konnte nicht gelesen werden.": "“{0}” in the archive couldn't be read.",
  "Es wurde keine Datei ausgewählt.": "No file was selected.",
  "Der Export ist zu groß (max. 200 MB). Bei einem Archiv von OpenAI bitte entpacken und nur den Ordner „Prism“ als ZIP hochladen.":
    "The export is too large (max. 200 MB). For an archive from OpenAI, please unpack it and upload only the “Prism” folder as a ZIP.",
  "Der Export ist zu groß (max. 25 MB).": "The export is too large (max. 25 MB).",
  "Die ZIP-Datei konnte nicht gelesen werden. Bitte den Export erneut herunterladen.":
    "The ZIP file couldn't be read. Please download the export again.",
  "Der Export enthält mehrere Projekte. Bitte eines auswählen.":
    "The export contains several projects. Please choose one.",
  "Nicht übernommen (Format wird noch nicht unterstützt): {0}{1}.":
    "Not imported (format not supported yet): {0}{1}.",
  "Prism konnte beim Export nicht alles mitgeben (siehe export-errors.json in der ZIP-Datei).":
    "Prism couldn't include everything in the export (see export-errors.json in the ZIP file).",
  "Das Projekt hat keine LaTeX-Hauptdatei.": "The project has no main LaTeX file.",
  "Der LaTeX-Dienst {0} ist gerade nicht erreichbar. Bitte später erneut versuchen.":
    "The LaTeX service {0} can't be reached right now. Please try again later.",
  "LaTeX hat Fehler gemeldet, deshalb wurde kein PDF erstellt.":
    "LaTeX reported errors, so no PDF was created.",
  "ZIP-Dateien sind auf 25 MB begrenzt.": "ZIP files are limited to 25 MB.",
  "Im ZIP wurden keine LaTeX-Dateien gefunden.": "No LaTeX files were found in the ZIP.",
  "# LaTeX AI Studio\n\nPortables LaTeX-Projekt. Mit einer vollständigen TeX-Distribution kompilieren. Die Browser-Vorschau ist eine vereinfachte Darstellung.\n":
    "# LaTeX AI Studio\n\nPortable LaTeX project. Compile it with a full TeX distribution. The browser preview is a simplified rendering.\n",
  "Einige Dateinamen setzt ein Makro zusammen. Deshalb sind alle Projektdateien im Paket, auch vielleicht ungenutzte.":
    "Some file names are built by a macro. That is why the package contains all project files, including ones that may be unused.",
  "Im Projekt fehlt: {0}.": "Missing from the project: {0}.",
  "Die Hauptdatei liegt im Unterordner {0} und nutzt Dateien außerhalb davon. Übersetzt wird vom obersten Ordner aus, bitte die Pfade prüfen.":
    "The main file is in the subfolder {0} and uses files outside of it. It is compiled from the top folder, so please check the paths.",
  "arXiv mischt EPS nicht mit PDF, PNG oder JPG. Bitte als PDF speichern: {0}.":
    "arXiv doesn't mix EPS with PDF, PNG or JPG. Please save as PDF: {0}.",
  "Bitte als PDF statt EPS speichern: {0}.": "Please save as PDF instead of EPS: {0}.",
  "arXiv nimmt SVG und WebP nicht an. Bitte als PDF oder PNG speichern: {0}.":
    "arXiv doesn't accept SVG and WebP. Please save as PDF or PNG: {0}.",
  "Dateinamen ohne Umlaute, Leerzeichen und Sonderzeichen verwenden: {0}.":
    "Use file names without umlauts, spaces and special characters: {0}.",
  "arXiv unterstützt LuaLaTeX nicht. Das Dokument muss mit pdfLaTeX oder XeLaTeX laufen.":
    "arXiv doesn't support LuaLaTeX. The document must run with pdfLaTeX or XeLaTeX.",
  "Vorschläge laden": "Load suggestions",
  "Ein Vorschlag ist zu groß. Bitte teile ihn auf.":
    "A suggestion is too large. Please split it up.",
  "Vorschlag bearbeiten": "Process suggestion",
  "Vorschlag zurückziehen": "Withdraw suggestion",
  "Versionen laden": "Load versions",
  "Versionen prüfen": "Check versions",
  "Version laden": "Load version",
  "Diese Version gibt es nicht mehr.": "This version no longer exists.",
  "Der aktuelle Stand konnte nicht gesichert werden. Es wurde nichts geändert.":
    "The current state couldn't be saved. Nothing was changed.",
  Allgemein: "General",
  Bachelorarbeit: "Bachelor's thesis (German)",
  "Titelblatt mit Gutachten, Zusammenfassung, Kapitel in eigenen Dateien, eidesstattliche Erklärung.":
    "Title page with reviewers, abstract, chapters in separate files, declaration of authorship.",
  Masterarbeit: "Master's thesis (German)",
  "Wie die Bachelorarbeit, mit Mastergrad auf dem Titelblatt.":
    "Like the bachelor's thesis, with the master's degree on the title page.",
  Dissertation: "Dissertation (German)",
  "Monografie mit Titelblatt, Verzeichnissen, Kapiteln und Erklärung.":
    "Monograph with title page, tables of contents, chapters and declaration.",
  "Haus- oder Seminararbeit": "Term or seminar paper (German)",
  "Kurze Arbeit in einer Datei: Titelblatt, Gliederung, Literatur, Erklärung.":
    "Short paper in one file: title page, outline, bibliography, declaration.",
  Hausarbeit: "Term paper",
  Exposé: "Research proposal (German)",
  "Vorhaben auf wenigen Seiten: Fragestellung, Forschungsstand, Methode, Zeitplan.":
    "Your project on a few pages: research question, state of research, method, schedule.",
  Hochschule: "University",
  "TU München · Informatik": "TU Munich · Computer Science",
  "Deckblatt und Titelseite mit beiden Titeln, ohne Matrikelnummer, wie von der School CIT verlangt. Inoffiziell.":
    "Cover and title page with both titles, without matriculation number, as required by the School CIT. Unofficial.",
  "Abschlussarbeit TU München · Informatik": "Thesis TU Munich · Computer Science",
  "Vorgaben der Fakultät, 23.12.2026": "Faculty requirements, 23 December 2026",
  "LMU München · Medieninformatik": "LMU Munich · Media Informatics",
  "Doppelseitig, Zusammenfassung auf Deutsch und Englisch, Liste der Hilfsmittel samt KI. Für die Abgabe verlangt der Lehrstuhl seine eigene Vorlage. Inoffiziell.":
    "Two-sided, abstract in German and English, list of aids including AI. For submission the chair requires its own template. Unofficial.",
  "Abschlussarbeit LMU München · Medieninformatik": "Thesis LMU Munich · Media Informatics",
  "RWTH Aachen · Informatik": "RWTH Aachen · Computer Science",
  "Zwei Prüfende und eidesstattliche Versicherung mit Belehrung. Titelblatt frei gestaltet, weil es keine Vorgabe gibt. Inoffiziell.":
    "Two examiners and a statutory declaration with notice. The title page is our own design because there are no rules for it. Unofficial.",
  "Abschlussarbeit RWTH Aachen · Informatik": "Thesis RWTH Aachen · Computer Science",
  "HU Berlin · Informatik": "HU Berlin · Computer Science",
  "Titelblatt mit Geburtsangaben, Gutachten und Verteidigung, nach einer dort veröffentlichten Arbeit. Inoffiziell.":
    "Title page with birth details, reviewers and defence, modelled on a thesis published there. Unofficial.",
  "Abschlussarbeit HU Berlin · Informatik": "Thesis HU Berlin · Computer Science",
  "Veröffentlichte Bachelorarbeit des Instituts": "Bachelor's thesis published by the institute",
  "Universität Heidelberg · Mathematik und Informatik":
    "Heidelberg University · Mathematics and Computer Science",
  "Titelblatt in der vorgeschriebenen Reihenfolge und ohne Logo, Eigenständigkeitserklärung. Inoffiziell.":
    "Title page in the required order and without a logo, declaration of authorship. Unofficial.",
  "Abschlussarbeit Universität Heidelberg · Mathematik und Informatik":
    "Thesis Heidelberg University · Mathematics and Computer Science",
  Verlag: "Publisher",
  "IEEE Konferenz": "IEEE conference",
  "Zweispaltig, Autorenblöcke mit Einrichtung, IEEE-Literaturstil.":
    "Two columns, author blocks with affiliation, IEEE reference style.",
  "Paper (IEEE Konferenz)": "Paper (IEEE conference)",
  "Klasse IEEEtran, Dezember 2026": "Class IEEEtran, December 2026",
  "IEEE Zeitschrift": "IEEE journal",
  "Zweispaltig für IEEE Transactions, Zugehörigkeit als Fußnote.":
    "Two columns for IEEE Transactions, affiliation as a footnote.",
  "Paper (IEEE Zeitschrift)": "Paper (IEEE journal)",
  "ACM Konferenz": "ACM conference",
  "Format sigconf mit CCS-Begriffen, Rechteblock und ACM-Literaturstil.":
    "Format sigconf with CCS concepts, rights block and ACM reference style.",
  "Paper (ACM Konferenz)": "Paper (ACM conference)",
  "Klasse acmart, Dezember 2026": "Class acmart, December 2026",
  "ACM Zeitschrift": "ACM journal",
  "Einspaltiges Format acmsmall für ACM-Zeitschriften.":
    "Single-column format acmsmall for ACM journals.",
  "Paper (ACM Zeitschrift)": "Paper (ACM journal)",
  "Springer LNCS": "Springer LNCS",
  "Konferenzbände der Lecture Notes in Computer Science, mit Erklärung zu Interessenkonflikten.":
    "Proceedings in Lecture Notes in Computer Science, with a statement on competing interests.",
  "Paper (Springer LNCS)": "Paper (Springer LNCS)",
  "Klasse llncs, Dezember 2026": "Class llncs, December 2026",
  "Elsevier Zeitschrift": "Elsevier journal",
  "Manuskript mit Highlights, Schlüsselwörtern und nummeriertem Literaturstil.":
    "Manuscript with highlights, keywords and numbered references.",
  "Paper (Elsevier Zeitschrift)": "Paper (Elsevier journal)",
  "Klasse elsarticle, Dezember 2026": "Class elsarticle, December 2026",
  "Sehr schnelle Antworten mit offenen Modellen.": "Very fast answers from open models.",
  "Kostenloser Zugang mit Tageslimit.": "Free access with a daily limit.",
  "Nur Startguthaben für 30 Tage, Zahlungsmittel nötig.":
    "Only starting credit for 30 days, payment method required.",
  "Googles Modelle, auch für angehängte Bilder.": "Google's models, also for attached images.",
  "In der EU, der Schweiz und Großbritannien erlaubt Google die Nutzung in Apps wie dieser nur mit bezahltem Zugang.":
    "In the EU, Switzerland and the UK, Google allows use in apps like this one only with paid access.",
  "Zeigt nur kostenlose Modelle, die mit dieser App getestet sind. Deren Anbieter dürfen mit deinen Texten trainieren. Für vertrauliche Arbeiten nimm Groq.":
    "Lists only free models tested with this app. Their providers may train on your texts. For confidential work, use Groq.",
  "Ohne Guthaben 50 Anfragen am Tag.": "50 requests a day without credit.",
  "Europäische Modelle von Mistral.": "European models from Mistral.",
  "Kostenloser Testzugang mit bestätigter Telefonnummer. Mistral darf mit diesen Anfragen trainieren.":
    "Free trial access with a confirmed phone number. Mistral may train on these requests.",
  "DeepSeeks eigene Modelle; das Chat-Modell steht vor dem langsameren Denkmodell.":
    "DeepSeek's own models; the chat model is listed before the slower reasoning model.",
  "Lovable (Auslieferung der App)": "Lovable (delivery of the app)",
  "Beim Öffnen der App": "When the app is opened",
  ungeprüft: "unverified",
  "Supabase (Konto und Cloud)": "Supabase (account and cloud)",
  "Nur mit Konto: laufend, während ein Cloud-Projekt geöffnet ist":
    "Only with an account: continuously while a cloud project is open",
  "E-Mail-Adresse, Passwort (nur als Hash gespeichert), Profil, Projekte mit Bildern und Chatverlauf, jede Änderung am Text, Vorschläge, Kommentare, Versionen und eingeladene Adressen":
    "Email address, password (stored only as a hash), profile, projects with images and chat history, every change to the text, suggestions, comments, versions and invited addresses",
  "Irland (EU)": "Ireland (EU)",
  "Resend (Einladungen per E-Mail)": "Resend (invitations by email)",
  "Wenn du jemanden einlädst und der automatische E-Mail-Versand eingeschaltet ist":
    "When you invite someone and automatic email sending is switched on",
  "E-Mail-Adresse der eingeladenen Person, dein Anzeigename (ohne Namen deine E-Mail-Adresse), der Projekttitel und die vergebene Rolle. Keine Projektinhalte":
    "Email address of the invited person, your display name (your email address if you have none), the project title and the role given. No project content",
  USA: "USA",
  "Solange der Versand ausgeschaltet ist, geht nichts an Resend, und du gibst den Einladungstext selbst weiter. Resend speichert Nachrichten und Protokolle laut Anbieter in den USA, auch bei Versand über die EU.":
    "While sending is switched off, nothing goes to Resend and you pass on the invitation text yourself. According to the provider, Resend stores messages and logs in the US, even when sending through the EU.",
  "latex.ytotech.com": "latex.ytotech.com",
  "Alle Projektdateien: Text, Literatur und Bilder. Nicht dabei sind Chat, Konto und Schlüssel":
    "All project files: text, bibliography and images. Not included are chat, account and keys",
  "Externer Dienst. Wo er die Daten verarbeitet und wie lange er sie aufbewahrt, ist nicht belegt. Vertrauliche Arbeiten besser nicht damit übersetzen; „Vorschau drucken“ bleibt im Browser.":
    "External service. There is no evidence of where it processes the data or how long it keeps them. Better not to typeset confidential work with it; “Print preview” stays in the browser.",
  "Wenn du mit deinem Schlüssel dieses Anbieters eine Frage stellst":
    "When you ask a question with your key for this provider",
  "Deine Frage, markierter Text, der jüngste Gesprächsverlauf, der Kontext aus deinem Projekt, angehängte Bilder und dein API-Schlüssel":
    "Your question, selected text, the most recent part of the conversation, the context from your project, attached images and your API key",
  "Nutzt Anfragen laut Vertrag nicht zum Training und speichert sie im Normalfall nicht. Bei Störungen oder Missbrauchsverdacht bleiben Protokolle bis zu 30 Tage in den USA.":
    "According to its terms it does not use requests for training and normally does not store them. In case of faults or suspected abuse, logs are kept in the US for up to 30 days.",
  "USA und weitere Länder": "USA and other countries",
  "Bewahrt Anfragen und Antworten laut Anbieter nicht auf.":
    "According to the provider, requests and answers are not kept.",
  weltweit: "worldwide",
  "Erlaubt die Nutzung in Apps für Menschen in der EU, der Schweiz und Großbritannien nur mit bezahltem Zugang. Protokolliert Anfragen laut Google für begrenzte Zeit, um Missbrauch zu erkennen. Verarbeitung ist in jedem Land mit Google-Standort möglich.":
    "Allows use in apps for people in the EU, Switzerland and the UK only with paid access. According to Google, requests are logged for a limited time to detect abuse. Processing is possible in any country with a Google location.",
  wechselnd: "varies",
  "Reicht Anfragen an den Anbieter des gewählten Modells weiter. Die Anbieter der kostenlosen Modelle, die diese App empfiehlt, dürfen damit trainieren. Das lässt sich im OpenRouter-Konto ausschließen, dann antworten diese Modelle aber nicht mehr.":
    "Passes requests on to the provider of the chosen model. The providers of the free models this app recommends may train on them. You can rule this out in your OpenRouter account, but then these models no longer answer.",
  "nicht festgelegt": "not specified",
  "Französischer Anbieter. Für den hier genutzten Zugang sagt Mistral keinen festen Verarbeitungsort zu. Anfragen aus dem kostenlosen Testzugang können ins Training fließen; im Mistral-Konto gibt es dafür einen Schalter.":
    "French provider. For the access used here, Mistral does not guarantee a fixed processing location. Requests from the free trial access can be used for training; there is a switch for this in your Mistral account.",
  China: "China",
  "Verarbeitet und speichert Daten laut eigener Erklärung in China und nutzt sie auch zum Training, sofern man nicht widerspricht.":
    "According to its own statement it processes and stores data in China and also uses them for training unless you object.",
  "Bei Literatursuche und Quellenprüfung, auch automatisch, wenn die KI eine neue Quelle nennt":
    "For literature search and source checks, also automatically when the AI names a new source",
  "Suchbegriffe; bei der Prüfung Titel, Erstautor und DOI deiner Quellen":
    "Search terms; for checks, title, first author and DOI of your sources",
  "Bei der Suche in PubMed und automatisch, wenn die KI eine neue Quelle nennt":
    "When searching PubMed, and automatically when the AI names a new source",
  "Suchbegriffe oder Titel der Quelle": "Search terms or title of the source",
  "Bei der Suche in arXiv und der Quellenprüfung, auch automatisch, wenn die KI eine neue Quelle nennt":
    "When searching arXiv and checking sources, also automatically when the AI names a new source",
  "Suchbegriffe, Titel oder arXiv-Nummer. Die Anfrage läuft über den Server der App, arXiv sieht deine IP-Adresse nicht":
    "Search terms, title or arXiv number. The request goes through the app's server, so arXiv does not see your IP address",
  "Wenn du Zotero verbindest, danach beim Öffnen des Projekts und alle fünf Minuten":
    "When you connect Zotero, then when the project opens and every five minutes",
  "Dein Zotero-Schlüssel und welche Sammlungen du verknüpft hast":
    "Your Zotero key and which collections you linked",
  "Wenn du dich bei Mendeley anmeldest, danach beim Öffnen des Projekts und alle fünf Minuten":
    "When you sign in to Mendeley, then when the project opens and every five minutes",
  "Dein Mendeley-Zugang und welche Sammlungen du verknüpft hast":
    "Your Mendeley access and which collections you linked",
  "Bei der Literatursuche und wenn du die Literaturdatei prüfen lässt":
    "For literature search and when you have the bibliography checked",
  "DOIs der gefundenen oder geprüften Quellen": "DOIs of the sources found or checked",
  "23. Dezember 2026": "23 December 2026",
  Profil: "Profile",
  "Zitierstil auf {0} umgestellt": "Citation style switched to {0}",
  KI: "AI",
  "Gesicherte Version": "Saved version",
  Fett: "Bold",
  Kursiv: "Italic",
  Abschnitt: "Section",
  Mathe: "Math",
  Gleichung: "Equation",
  Punkt: "Item",
  Tabelle: "Table",
  Abbildung: "Figure",
  dateiname: "filename",
  Zitat: "Citation",
  "Kommentar umschalten": "Toggle comment",
  "Unbenanntes Dokument": "Untitled document",
  "Dein Paper. Dein Projekt.": "Your paper. Your project.",
  "Projekt exportieren": "Export project",
  Vorlagen: "Templates",
  "DOI verifiziert": "DOI verified",
  "Verbindung unterbrochen": "Connection lost",
  "Dieser Schlüssel fehlt in der .bib-Datei": "This key is missing from the .bib file",
  "neue Quelle": "new source",
  "neue Quellen": "new sources",
  "{0} aktualisiert": "{0} updated",
  "Neues Passwort festlegen — LaTeX AI Studio": "Set a new password | LaTeX AI Studio",
  "Arbeitsbereich | LaTeX AI Studio": "Workspace | LaTeX AI Studio",
  "Arbeitsbereich wird vorbereitet …": "Preparing your workspace …",
  "Prism ist offline – hier weiterschreiben | LaTeX AI Studio":
    "Prism is offline. Continue writing here | LaTeX AI Studio",
  "Beschreibung der Abbildung": "Description of the figure",
  "Es fehlt: {0}": "Missing: {0}",
  "\\cite und {0} werden gemischt; Belege sehen dadurch je nach Stil unterschiedlich aus.":
    "\\cite and {0} are mixed; depending on the style, citations then look different.",
  "Weder Crossref noch OpenAlex kennen diese DOI.": "Neither Crossref nor OpenAlex knows this DOI.",
  "Abbildung ohne Verweis{0}.": "Figure without a reference{0}.",
  "\\end{{0}} ohne passendes \\begin{{0}}.": "\\end{{0}} without a matching \\begin{{0}}.",
  "Bild fehlt: {0}": "Image missing: {0}",
  "Abbildung {0} – erscheint im heruntergeladenen PDF": "Figure {0} appears in the downloaded PDF",
  "Quelle fehlt in references.bib": "Source missing from references.bib",
  "TikZ-Grafik – erscheint im echten PDF": "TikZ graphic, appears in the real PDF",
  "Label nicht definiert": "Label not defined",
  "Dieses Modell liest vermutlich keine Bilder. Bitte unter „KI & Datenschutz“ ein Modell mit Bildverständnis wählen, etwa von Groq.":
    "This model probably can't read images. Please choose one that can under “AI & privacy”, for example from Groq.",
  "Das Kontingent deines Schlüssels ist gerade ausgeschöpft. Kostenlose Zugänge haben Grenzen pro Minute und pro Tag: bitte kurz warten oder weniger Kontext mitschicken.":
    "Your key's quota is used up right now. Free access has limits per minute and per day: please wait a moment or send less context.",
  "Das KI-Modell ist gerade überlastet. In {0} Sekunden versucht die App es von selbst noch einmal.":
    "The AI model is overloaded right now. The app will try again by itself in {0} seconds.",
  "Dieses Modell ist bei OpenRouter gerade überlastet. Dein Kontingent ist davon nicht betroffen. Unter „KI & Datenschutz“ kannst du „Modelle laden“ und das getestete Modell wählen.":
    "This model is overloaded at OpenRouter right now. Your own quota is not affected. Under “AI & privacy” you can load the models and choose the tested one.",
  "Das kostenlose Modell bei OpenRouter ist gerade überlastet. Dein Kontingent ist davon nicht betroffen. Bitte in ein paar Minuten noch einmal versuchen oder unter „KI & Datenschutz“ zu Groq wechseln.":
    "The free model at OpenRouter is overloaded right now. Your own quota is not affected. Please try again in a few minutes or switch to Groq under “AI & privacy”.",
  "Dein OpenRouter-Konto schließt Anbieter aus, die mit Anfragen trainieren dürfen, und dieses Modell gibt es nur bei solchen. Ändern kannst du das unter openrouter.ai/settings/privacy, oder du wählst ein anderes Modell.":
    "Your OpenRouter account rules out providers that may train on requests, and this model is only available from such providers. You can change that at openrouter.ai/settings/privacy, or choose another model.",
  "OpenRouter kennt diesen Schlüssel nicht. Vielleicht wurde er gelöscht.":
    "OpenRouter doesn't know this key. It may have been deleted.",
  "Deine kostenlosen Anfragen bei OpenRouter sind für heute aufgebraucht. Um 0 Uhr UTC gibt es neue.":
    "Your free requests at OpenRouter are used up for today. New ones arrive at midnight UTC.",
  "Modell, Schlüssel und Kontingent prüfen.": "Check the model, key and quota.",
  "Unbekannter Befehl {0}: Tippfehler oder fehlendes Paket.":
    "Unknown command {0}: typo or missing package.",
  "Unbekannter Befehl: Tippfehler oder fehlendes Paket.":
    "Unknown command: typo or missing package.",
  "Zwei Hoch- oder Tiefstellungen hintereinander.": "Two superscripts or subscripts in a row.",
  "Text steht vor \\begin{document}.": "There is text before \\begin{document}.",
  "Das darf nur vor \\begin{document} stehen.": "This is only allowed before \\begin{document}.",
  "{0}, Zeile {1}": "{0}, line {1}",
  "Meine Bibliothek": "My library",
  "Live-Dokument zusammenfassen": "Condense live document",
  "Importiertes Projekt": "Imported project",
  Gast: "Guest",
  " und ": " and ",
  "Editor & KI": "Editor & AI",
  Vorschau: "Preview",
  Chats: "Chats",
  "Gutachter (Streng)": "Reviewer (strict)",
  "Co-Autor": "Co-author",
  "LaTeX / TikZ": "LaTeX / TikZ",
  bestätigt: "confirmed",
  "nicht gefunden": "not found",
  "nicht prüfbar": "couldn't be checked",
  "nicht erreichbar": "not reachable",
  "ohne Angaben": "no details",
  abweichend: "differs",
  läuft: "running",
  "Prüfung läuft …": "Checking …",
  zurückgezogen: "retracted",
  "teilweise zurückgezogen": "partially retracted",
  Korrektur: "corrected",
  Bedenken: "under an expression of concern",
  "Darf bearbeiten": "Can edit",
  "Nur kommentieren": "Can comment",
  Hell: "Light",
  Dunkel: "Dark",
  "Wie das Gerät": "Same as device",
  Umschreiben: "Rewrite",
  Kürzen: "Shorten",
  Akademischer: "More academic",
  "Ins Englische": "To English",
  "Ins Deutsche": "To German",
  "Beleg suchen": "Find a source",
  "TikZ-Grafik": "TikZ graphic",
  Formel: "Formula",
  Diagramm: "Diagram",
  PDF: "PDF",
  "Das fertige Dokument, von LaTeX gesetzt, zum Lesen, Drucken und Verschicken.":
    "The finished document, typeset by LaTeX, to read, print and send.",
  "Dafür gehen alle Projektdateien an den externen Dienst {0}.":
    "For this, all project files go to the external service {0}.",
  "Abgabe-ZIP": "Submission ZIP",
  "Nur die Dateien, die dein Dokument braucht. Ohne Kommentare, KI-Notizen und Hilfsdateien.":
    "Only the files your document needs. Without comments, AI notes and auxiliary files.",
  "Wie das Abgabe-ZIP, dazu die Angaben für arXiv und eine Prüfung der Dateien.":
    "Like the submission ZIP, plus the details arXiv needs and a check of the files.",
  "Zum Weiterbearbeiten, mit Überschriften, Fußnoten, Tabellen und bearbeitbaren Formeln.":
    "For further editing, with headings, footnotes, tables and editable formulas.",
  "Reiner Text mit Formeln als $…$. Mit Abbildungen wird daraus ein ZIP.":
    "Plain text with formulas as $…$. With figures it becomes a ZIP.",
  "Vollständiges Projekt": "Complete project",
  "Alle Dateien samt Kommentaren und KI-Notizen, als Sicherung oder für den Umzug.":
    "All files including comments and AI notes, as a backup or for moving elsewhere.",
  Zeitschrift: "Journal",
  Band: "Volume",
  Heft: "Issue",
  Seiten: "Pages",
  Tagungsband: "Proceedings",
  "Autor oder Herausgeber": "Author or editor",
  Buchtitel: "Book title",
  Herausgeber: "Editor",
  "Adresse oder Kennung": "Address or identifier",
  "Keine Verbindung. Bitte Internetverbindung prüfen und erneut versuchen.":
    "No connection. Please check your internet connection and try again.",
  "Projekte holen": "Get your projects",
  "Prism: bei OpenAI anfordern, wie oben beschrieben. Overleaf: Menü → Download → Source.":
    "Prism: request them from OpenAI as described above. Overleaf: Menu → Download → Source.",
  "Hier hochladen": "Upload here",
  "Die ZIP-Datei ablegen oder auswählen. Sie wird in deinem Browser gelesen.":
    "Drop or choose the ZIP file. It is read in your browser.",
  Weiterschreiben: "Continue writing",
  "Dein Projekt öffnet sich mit Editor, Vorschau und KI-Unterstützung – ohne Konto.":
    "Your project opens with editor, preview and AI support, without an account.",
  "[{0} fehlt noch]": "[{0} still missing]",
  Name: "Name",
  "Straße und Hausnummer": "Street and number",
  "Postleitzahl und Ort": "Postcode and town",
  Telefonnummer: "Phone number",
  "E-Mail-Adresse": "Email address",
  Deutschland: "Germany",
  "Entwurf.": "Draft.",
  "Die markierten Angaben zum Betreiber fehlen noch. Der Text wurde nicht anwaltlich geprüft und ist keine Rechtsberatung.":
    "The marked details about the operator are still missing. This text has not been reviewed by a lawyer and is not legal advice.",
  Rechtliches: "Legal",
  Impressum: "Legal notice",
  "Die deutsche Fassung dieser Seite ist verbindlich.":
    "This English version is a translation for convenience. The German version is the binding one.",
  "Was mit deinen Daten passiert, steht in der": "What happens to your data is explained in the",
  Datenschutzerklärung: "privacy policy",
  "Konto löschen": "Delete account",
  "Das Konto konnte nicht gelöscht werden.": "Couldn't delete the account.",
  "Du hast keine eigenen Projekte in der Cloud.": "You have no projects of your own in the cloud.",
  "Dein Projekt „{0}“ wird gelöscht, auch für alle, die du eingeladen hast.":
    "Your project “{0}” will be deleted, also for everyone you invited.",
  "Deine {0} Projekte werden gelöscht, auch für alle, die du eingeladen hast.":
    "Your {0} projects will be deleted, also for everyone you invited.",
  "In Projekten anderer bleiben deine Beiträge stehen, Kommentare und Vorschläge ohne deinen Namen.":
    "Your contributions stay in other people's projects, comments and suggestions without your name.",
  "Was du behalten willst, exportiere vorher über „Exportieren“ als ZIP.":
    "If you want to keep something, export it as a ZIP under “Export” first.",
  "Passwort zur Bestätigung": "Password to confirm",
  "Auch alles in diesem Browser löschen: alle lokalen Projekte, API-Schlüssel und Einstellungen":
    "Also delete everything in this browser: all local projects, API keys and settings",
  "Konto endgültig löschen": "Delete account permanently",
  "Das lässt sich nicht rückgängig machen.": "This can't be undone.",
  "Dein Konto ist gelöscht. Das geöffnete Projekt bleibt in diesem Browser.":
    "Your account has been deleted. The open project stays in this browser.",
  "Bitte melde dich neu an.": "Please sign in again.",
  "Datenschutzerklärung | LaTeX AI Studio": "Privacy policy | LaTeX AI Studio",
  "In diesem Browser hast du eingewilligt.": "You have given consent in this browser.",
  "In diesem Browser liegt keine Einwilligung vor.": "No consent has been given in this browser.",
  "Einwilligung zurücknehmen": "Withdraw consent",
  "Wer verantwortlich ist": "Who is responsible",
  "E-Mail:": "Email:",
  ". An diese Adresse kannst du dich mit allen Fragen zu deinen Daten wenden.":
    ". You can write to this address with any question about your data.",
  "Dieser Speicher ist nötig, damit die App deine Arbeit behält, dich angemeldet lässt und ohne Internet startet (§ 25 Abs. 2 Nr. 2 TDDDG). Werbung gibt es nicht. Eine Besuchsstatistik führt Lovable, sie steht unten unter „Auslieferung der App“.":
    "This storage is needed so that the app keeps your work, keeps you signed in and starts without internet (Section 25(2) no. 2 TDDDG). There is no advertising. Lovable keeps visitor statistics, described below under “Delivery of the app”.",
  "Rechtsgrundlage ist deine Einwilligung (Art. 6 Abs. 1 lit. a DSGVO). Du kannst sie jederzeit zurücknehmen; was bis dahin übertragen wurde, bleibt davon unberührt.":
    "The legal basis is your consent (Art. 6(1)(a) GDPR). You can withdraw it at any time; this does not affect what was transferred before.",
  "Wer an einem Projekt mitarbeitet, sieht die Namen und Beiträge der anderen und wer gerade daran arbeitet. Hat dich jemand eingeladen, stammt deine E-Mail-Adresse von dieser Person.":
    "Everyone working on a project sees the names and contributions of the others and who is working on it right now. If someone invited you, your email address came from that person.",
  "Lovable setzt dabei technische Cookies, die Angriffe abwehren und dir durchgehend dieselbe Version der App liefern.":
    "For this, Lovable sets technical cookies that fend off attacks and keep serving you the same version of the app.",
  "Warum wir Daten verarbeiten dürfen": "Why we may process data",
  "um die Funktion bereitzustellen, die du benutzt (Art. 6 Abs. 1 lit. b DSGVO).":
    "to provide the function you are using (Art. 6(1)(b) GDPR).",
  "Einladungen:": "Invitations:",
  "unser Interesse und das der einladenden Person, gemeinsam an einem Projekt zu arbeiten (Art. 6 Abs. 1 lit. f DSGVO).":
    "our interest and that of the inviting person in working on a project together (Art. 6(1)(f) GDPR).",
  "Zugriffsdaten, Protokolle und Besuchsstatistik:": "Access data, logs and visitor statistics:",
  "unser Interesse, die App sicher und zuverlässig auszuliefern und zu verbessern (Art. 6 Abs. 1 lit. f DSGVO).":
    "our interest in delivering the app securely and reliably and in improving it (Art. 6(1)(f) GDPR).",
  "Echtes PDF:": "Real PDF:",
  "deine Einwilligung (Art. 6 Abs. 1 lit. a DSGVO).": "your consent (Art. 6(1)(a) GDPR).",
  "Für ein Konto brauchst du eine E-Mail-Adresse und ein Passwort, alles andere ist freiwillig. Es gibt keine automatisierten Entscheidungen über dich und kein Profiling.":
    "For an account you need an email address and a password; everything else is optional. There are no automated decisions about you and no profiling.",
  "Übertragung in Länder außerhalb der EU": "Transfers to countries outside the EU",
  "Bei jedem Empfänger oben steht, wo er Daten verarbeitet, soweit das belegt ist. Mit Supabase gelten dafür die Standardvertragsklauseln der EU-Kommission (Art. 46 Abs. 2 lit. c DSGVO), sie sind Teil des":
    "Each recipient above is listed with the place where it processes data, as far as there is evidence. With Supabase, the standard contractual clauses of the European Commission apply (Art. 46(2)(c) GDPR); they are part of the",
  "Vertrags zur Auftragsverarbeitung": "data processing agreement",
  "Wie lange Daten bleiben": "How long data is kept",
  "Konto und Projekte:": "Account and projects:",
  "bis die Person entfernt, das Projekt oder das Konto gelöscht wird. Der Nachweis einer versandten Einladungs-E-Mail bleibt bis zur Löschung eines der beiden Konten.":
    "until the person is removed or the project or account is deleted. The record of an invitation email that was sent is kept until one of the two accounts is deleted.",
  "Hinweise, wer gerade mitarbeitet:": "Notes on who is working right now:",
  "etwa drei Tage.": "about three days.",
  "Protokolle der Datenbank und der Anmeldung:": "Database and sign-in logs:",
  "für uns einen Tag einsehbar.": "visible to us for one day.",
  "Daten in deinem Browser:": "Data in your browser:",
  "bis du sie dort löschst.": "until you delete it there.",
  "Klicke im Arbeitsbereich oben rechts auf dein Bild, dann auf „Profil bearbeiten“ und „Konto löschen“. Nach Eingabe deines Passworts werden Konto, Profil, deine Projekte mit allen Versionen und Kommentaren und die Einladungen an dich sofort und endgültig gelöscht.":
    "In the workspace, click your picture at the top right, then “Edit profile” and “Delete account”. After you enter your password, your account, profile, your projects with all versions and comments, and the invitations sent to you are deleted immediately and permanently.",
  "In Projekten anderer Personen bleiben deine Texte, Kommentare und Vorschläge stehen, Kommentare und Vorschläge aber ohne deinen Namen. Möchtest du auch sie entfernen, lösche sie vorher oder schreib uns.":
    "In other people's projects your texts, comments and suggestions stay, but comments and suggestions without your name. If you want them removed too, delete them first or write to us.",
  "Deine Rechte": "Your rights",
  "Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung und Datenübertragbarkeit (Art. 15 bis 18 und 20 DSGVO). Deine Projekte kannst du jederzeit selbst als ZIP exportieren.":
    "You have the right of access, rectification, erasure, restriction of processing and data portability (Art. 15 to 18 and 20 GDPR). You can export your projects as a ZIP yourself at any time.",
  "Widerspruchsrecht:": "Right to object:",
  "Gegen Verarbeitungen, die auf unserem berechtigten Interesse beruhen, kannst du aus Gründen, die sich aus deiner besonderen Situation ergeben, jederzeit Widerspruch einlegen (Art. 21 DSGVO).":
    "You can object at any time, on grounds relating to your particular situation, to processing that is based on our legitimate interests (Art. 21 GDPR).",
  "Du kannst dich außerdem bei einer Datenschutz-Aufsichtsbehörde beschweren, zum Beispiel an deinem Wohnort (Art. 77 DSGVO).":
    "You can also lodge a complaint with a data protection supervisory authority, for example where you live (Art. 77 GDPR).",
  "Impressum | LaTeX AI Studio": "Legal notice | LaTeX AI Studio",
  "Angaben gemäß § 5 DDG": "Information according to Section 5 DDG",
  Kontakt: "Contact",
  "Telefon:": "Phone:",
  Registereintrag: "Register entry",
  "Umsatzsteuer- oder Wirtschafts-Identifikationsnummer": "VAT or business identification number",
  Verbraucherstreitbeilegung: "Consumer dispute resolution",
  "Wir sind nicht bereit und nicht verpflichtet, an Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen.":
    "We are neither willing nor obliged to take part in dispute resolution proceedings before a consumer arbitration board.",
  "Das Passwort ist falsch.": "The password is incorrect.",
  "Die Datenbank liegt in der AWS-Region eu-west-1. Der Betreiber Supabase ist ein US-Unternehmen; Metadaten, Protokolle und Supportdaten können laut Anbieter auch außerhalb der EU verarbeitet werden.":
    "The database is in the AWS region eu-west-1. Its operator Supabase is a US company; according to the provider, metadata, logs and support data may also be processed outside the EU.",
  "Technische Zugriffsdaten wie IP-Adresse und Browser, wie bei jeder Website. Keine Projektdateien":
    "Technical access data such as IP address and browser, as with any website. No project files",
  "Lovable hat seinen Hauptsitz in Schweden und kann Daten laut eigener Erklärung auch in anderen Ländern verarbeiten, darunter den USA.":
    "Lovable has its headquarters in Sweden and, according to its own statement, may also process data in other countries, including the US.",
  "Lovable (Besuchsstatistik)": "Lovable (visitor statistics)",
  "Während du die App benutzt, solange die Statistik eingeschaltet ist":
    "While you use the app, as long as the statistics are switched on",
  "Aufgerufene Seiten, Herkunft, Land, Browser, Gerätetyp, Besuchsdauer, Ladezeiten und Browserfehler. Je nach Einstellung auch Klicks mit der Beschriftung des Knopfs, die einen Datei- oder Projektnamen enthalten kann":
    "Pages opened, referrer, country, browser, device type, length of visit, loading times and browser errors. Depending on the settings also clicks with the label of the button, which can contain a file or project name",
  "Laut Anbieter ohne Cookies und ohne Speicherung deiner IP-Adresse. Einzelne Besuche bleiben 90 Tage gespeichert, Zusammenfassungen ein Jahr. Sendet dein Browser das Signal „Global Privacy Control“, werden keine Klicks erfasst.":
    "According to the provider without cookies and without storing your IP address. Single visits are kept for 90 days, summaries for a year. If your browser sends the “Global Privacy Control” signal, no clicks are recorded.",
  "arXiv-Paket": "arXiv package",
  Word: "Word",
  Markdown: "Markdown",
  "Höchstens {0} KI-Anfragen über deinen eigenen Schlüssel.":
    "At most {0} AI requests using your own key.",
  "1 Fehler": "1 error",
  "{0} Fehler": "{0} errors",
  "Nach jeder Änderung das echte PDF erstellen und Fehler korrigieren. {0}":
    "Create the real PDF after every change and fix errors. {0}",
  "PDF-Prüfung an": "PDF check on",
  "PDF-Prüfung aus": "PDF check off",
  " Danach prüft LaTeX das PDF. {0}": " LaTeX then checks the PDF. {0}",
  "Mit GitHub oder GitLab abgleichen": "Sync with GitHub or GitLab",
  "GitHub und GitLab": "GitHub and GitLab",
  "Änderungen gehen erst mit deinem Klick ins Repository, als normaler Commit.":
    "Changes only go to the repository when you click, as a normal commit.",
  "Verbinde das Projekt mit einem Repository. Es wird direkt aus deinem Browser abgeglichen.":
    "Connect the project to a repository. It is synced straight from your browser.",
  "Den Schlüssel erstellst du": "Create the token",
  "bei GitHub": "on GitHub",
  ": dort unter „Repository access“ nur dieses Repository auswählen; das Recht „Contents: Read and write“ ist schon eingetragen. Gehört das Repository jemand anderem, der dich eingeladen hat, brauchst du einen":
    ": select only this repository under “Repository access”; the permission “Contents: Read and write” is already set. If the repository belongs to someone else who invited you, you need a",
  "klassischen Schlüssel": "classic token",
  "bei {0}": "at {0}",
  "mit dem Bereich „api“. Er gilt für alle deine Projekte dort. Enger geht es mit einem Projekt-Schlüssel aus den Einstellungen des Repositorys, falls dein GitLab das anbietet.":
    "with the scope “api”. It applies to all your projects there. A project token from the repository settings is narrower, if your GitLab offers it.",
  "Er bleibt in diesem Browser und geht nur an diesen Dienst.":
    "It stays in this browser and only goes to this service.",
  "Diese Adresse passt nicht. Beispiel: name/repository oder die Adresse aus dem Browser (https://…).":
    "This address doesn't fit. Example: name/repository or the address from your browser (https://…).",
  Ändern: "Change",
  "Dieses Repository ist öffentlich. Alles, was du überträgst, kann jeder lesen.":
    "This repository is public. Anyone can read what you push.",
  "Du darfst hier nur lesen. Änderungen lassen sich holen, aber nicht übertragen.":
    "You can only read here. Changes can be pulled but not pushed.",
  Branch: "Branch",
  "Ordner im Repository (optional)": "Folder in the repository (optional)",
  "z. B. thesis": "e.g. thesis",
  "Repository als Projekt geöffnet": "Repository opened as a project",
  "Ja, das lokale Projekt ersetzen": "Yes, replace the local project",
  "Repository als Projekt öffnen": "Open repository as a project",
  "Das jetzt offene Projekt liegt nur in diesem Browser und wird ersetzt. Exportiere es vorher, wenn du es behalten möchtest.":
    "The project open now exists only in this browser and will be replaced. Export it first if you want to keep it.",
  "Offenes Projekt mit diesem Repository verbinden": "Connect the open project to this repository",
  "Beim Verbinden wird noch nichts übertragen. Du siehst zuerst, was sich auf welcher Seite ändert.":
    "Connecting does not transfer anything yet. You first see what changes on which side.",
  Anbieter: "Provider",
  "GitLab-Server": "GitLab server",
  "Viele Hochschulen haben einen eigenen. Trag dann dessen Adresse ein.":
    "Many universities run their own. Enter its address in that case.",
  Repository: "Repository",
  "name/repository oder https://…": "name/repository or https://…",
  "Zugangsschlüssel (Personal Access Token)": "Personal access token",
  "Gespeicherter Schlüssel wird benutzt": "Using the saved token",
  Weiter: "Continue",
  "Datei gelöscht": "File deleted",
  "Stelle gelöscht": "Passage deleted",
  "(leer)": "(empty)",
  "Entscheidung für {0}": "Decision for {0}",
  "Aus dem Repository": "From the repository",
  "Deine Fassung": "Your version",
  "Beide behalten, deine zuerst": "Keep both, yours first",
  "{0} übertragen": "{0} pushed",
  "{0} geholt": "{0} pulled",
  "Alles ist auf demselben Stand": "Everything is in sync",
  "Neuer Zugangsschlüssel": "New access token",
  "Schlüssel speichern": "Save token",
  "Vergleiche mit dem Repository …": "Comparing with the repository …",
  "Projekt und Repository sind auf demselben Stand.": "Project and repository are in sync.",
  "Letzten Commit ansehen": "View the last commit",
  "Von dir": "From you",
  "Auf beiden Seiten geändert": "Changed on both sides",
  "Auf beiden Seiten geändert: Was soll gelten?": "Changed on both sides: which version applies?",
  "Nicht Teil des Projekts, bleibt im Repository unverändert: {0}":
    "Not part of the project, stays unchanged in the repository: {0}",
  "Was hast du geändert? (optional)": "What did you change? (optional)",
  "Noch {0} {1} zu entscheiden": "{0} {1} left to decide",
  Stelle: "passage",
  Stellen: "passages",
  Abgleichen: "Sync",
  "Nur holen, nichts übertragen": "Pull only, push nothing",
  "Neu vergleichen": "Compare again",
  "Schlüssel ändern": "Change token",
  "Verbindung getrennt und Schlüssel gelöscht. Projekt und Repository bleiben, wie sie sind.":
    "Disconnected and token deleted. Project and repository stay as they are.",
  Trennen: "Disconnect",
  geändert: "changed",
  gelöscht: "deleted",
  "{0} bearbeitet": "Edit {0}",
  "keine Fehler": "no errors",
  "Ablauf der PDF-Prüfung": "Steps of the PDF check",
  "PDF erstellt und geprüft: {0}": "PDF created and checked: {0}",
  "Korrigiert und neu geprüft: {0}": "Fixed and checked again: {0}",
  "noch {0}": "{0} left",
  "Versuch verworfen: {0}": "Attempt discarded: {0}",
  "LaTeX setzt das PDF …": "LaTeX is typesetting the PDF …",
  "KI korrigiert (Anfrage {0} von höchstens {1}) …": "AI is fixing (request {0} of at most {1}) …",
  Stoppen: "Stop",
  "KI korrigiert, bis das PDF stimmt": "Let the AI fix it until the PDF is right",
  "„{0}“ steht jetzt in deinem Wörterbuch": "“{0}” is now in your dictionary",
  Rechtschreibung: "Spelling",
  "1 Schreibfehler": "1 misspelling",
  "{0} Schreibfehler": "{0} misspellings",
  "Automatisch ({0})": "Automatic ({0})",
  Deutsch: "German",
  Englisch: "English",
  Aus: "Off",
  "Rechtschreibung nicht verfügbar": "Spell check not available",
  "Rechtschreibung aus": "Spell check off",
  "Sprache ohne Wörterbuch": "language without a dictionary",
  "Rechtschreibprüfung: {0}": "Spell check: {0}",
  "Nächster Fehler": "Next misspelling",
  "Eigenes Wörterbuch ({0})": "Your dictionary ({0})",
  "Anklicken entfernt ein Wort": "Click a word to remove it",
  "Geprüft wird in deinem Browser. Dein Text wird dafür nicht verschickt.":
    "Checking happens in your browser. Your text is not sent anywhere for this.",
  "Lizenzen der Wörterbücher": "Dictionary licences",
  "Vorschläge für {0}": "Suggestions for {0}",
  "Vorschläge werden gesucht …": "Looking for suggestions …",
  "Zum eigenen Wörterbuch hinzufügen": "Add to your dictionary",
  "Kein Vorschlag gefunden": "No suggestion found",
  "Die Rechtschreibprüfung ist abgebrochen.": "The spell check stopped.",
  "{0} Sie stehen oben im Vorschlag.": "{0} They are in the suggestion above.",
  "PDF ohne Fehler": "PDF without errors",
  "PDF-Prüfung beendet. Das Ergebnis steht im Chat.":
    "PDF check finished. The result is in the chat.",
  "Der Abgleich ist fehlgeschlagen.": "The sync failed.",
  "In diesem Repository oder Ordner liegen keine LaTeX-Dateien (.tex).":
    "This repository or folder contains no LaTeX files (.tex).",
  "Das Projekt konnte nicht alle Dateien übernehmen. Es wurde nichts übertragen.":
    "The project couldn't take in all files. Nothing was pushed.",
  "Du kannst dieses Projekt nur lesen oder kommentieren.":
    "You can only read or comment on this project.",
  "Wechsle vom Vorschlagen zum Bearbeiten, um abzugleichen.":
    "Switch from Suggest to Edit to sync.",
  "Deine Projekte mit Bildern und Chatverlauf und deine Einstellungen liegen im Speicher dieses Browsers. Auch die Vorschau, die Rechtschreibprüfung, die Suche in deinen Dateien und der ZIP-Export laufen dort. Wer die Browserdaten löscht, löscht auch alle nur lokal gespeicherten Projekte.":
    "Your projects with their images and chat history, and your settings, are stored by this browser. The preview, the spell check, the search in your files and the ZIP export run there too. Clearing the browser data also deletes all projects that are only stored locally.",
  "Deine API-Schlüssel, dein Zotero-Schlüssel und deine Zugangsschlüssel für GitHub und GitLab bleiben ebenfalls hier. Sie gehen nur an den Anbieter, zu dem sie gehören, nie an den Server dieser App und nie in die Cloud.":
    "Your API keys, your Zotero key and your access tokens for GitHub and GitLab stay here as well. They only go to the provider they belong to, never to this app's server and never to the cloud.",
  "Die Verbindung ist freiwillig. Dein Browser spricht direkt mit dem Dienst, die Daten laufen nicht über einen Server dieser App.":
    "The connection is optional. Your browser talks to the service directly; the data does not pass through a server of this app.",
  "Konto, Cloud, Zusammenarbeit, Literatur, Git-Abgleich und KI-Anfragen:":
    "Account, cloud, collaboration, literature, Git sync and AI requests:",
  ". KI-Anbieter, Zotero, Mendeley, GitHub und GitLab nutzt du mit deinem eigenen Zugang; für die Verarbeitung dort gelten deren Bedingungen.":
    ". You use AI providers, Zotero, Mendeley, GitHub and GitLab with your own access; their terms apply to the processing there.",
  "Nur wenn du ein Projekt mit einem Repository verbindest: beim Öffnen des Git-Fensters und bei jedem Abgleich":
    "Only if you connect a project to a repository: when the Git window opens and at every sync",
  "Dein Zugangsschlüssel für diesen Dienst und beim Abgleichen alle Projektdateien: Text, Literatur und Bilder, dazu deine Beschreibung der Änderung. Nicht dabei sind Chat und andere Schlüssel":
    "Your access token for this service and, when syncing, all project files: text, bibliography and images, plus your description of the change. Not included are chat and other keys",
  "Wer dein Repository lesen darf, legst du bei GitHub fest. In einem öffentlichen Repository kann jeder die Arbeit lesen.":
    "You decide on GitHub who may read your repository. In a public repository anyone can read the work.",
  "Trägst du einen eigenen GitLab-Server ein, etwa den deiner Hochschule, gehen die Daten nur dorthin und nicht an gitlab.com.":
    "If you enter your own GitLab server, such as your university's, the data goes only there and not to gitlab.com.",
  "Im Repository ist gerade eine neuere Fassung angekommen. Bitte noch einmal abgleichen.":
    "A newer version has just arrived in the repository. Please sync again.",
  "{0} ist gerade nicht erreichbar. Prüfe die Adresse und deine Verbindung.":
    "{0} can't be reached right now. Check the address and your connection.",
  "{0} nimmt gerade keine weiteren Anfragen an. Bitte in einigen Minuten erneut versuchen.":
    "{0} is not accepting more requests right now. Please try again in a few minutes.",
  "{0} erkennt den Zugangsschlüssel nicht an. Er ist falsch oder abgelaufen.":
    "{0} doesn't accept the access token. It is wrong or has expired.",
  "Dieser Branch ist geschützt. Wähle einen anderen Branch.":
    "This branch is protected. Choose another branch.",
  "Der Zugangsschlüssel darf das nicht. Er braucht Schreibrechte für dieses Repository.":
    "The access token doesn't allow this. It needs write access to this repository.",
  "Repository oder Branch nicht gefunden. Prüfe die Adresse und ob der Zugangsschlüssel dafür gilt.":
    "Repository or branch not found. Check the address and whether the access token covers it.",
  "{0} hat die Anfrage abgelehnt ({1}).": "{0} rejected the request ({1}).",
  "Dieses Repository hat zu viele Dateien.": "This repository has too many files.",
  "Es gibt nichts zu übertragen.": "There is nothing to push.",
  "Das Projekt im Repository ist zu groß (max. 10 MB).":
    "The project in the repository is too large (max. 10 MB).",
  "Es sind noch nicht alle Stellen entschieden.": "Not all passages have been decided yet.",
  "Er hätte eine neue Datei angelegt.": "It would have created a new file.",
  "Er hätte einen Beleg entfernt.": "It would have removed a citation.",
  "Er hätte eine ungeprüfte Quelle eingefügt.": "It would have added an unchecked source.",
  "Er hätte eine Abbildung entfernt.": "It would have removed a figure.",
  "Er hätte Inhalt gelöscht.": "It would have deleted content.",
  "Dein letzter Versuch wurde verworfen. {0} Wähle einen anderen Weg.":
    "Your last attempt was discarded. {0} Choose another way.",
  "Lösche oder kommentiere keinen Inhalt aus, um einen Fehler loszuwerden: Text, Formeln, Abbildungen und Belege bleiben erhalten. Lege keine Dateien an und erfinde keine Quellen.":
    "Do not delete or comment out content to get rid of an error: text, formulas, figures and citations must stay. Do not create files and do not invent sources.",
  "Bilder im Projekt: {0}": "Images in the project: {0}",
  "Die genannte Stelle steht so nicht in der Datei.": "The passage it named is not in the file.",
  "Er enthielt keine Änderung.": "It contained no change.",
  "Danach meldete LaTeX: {0}": "LaTeX then reported: {0}",
  "Mit den Korrekturen bleibt 1 Fehler.": "With the fixes, 1 error remains.",
  "Mit den Korrekturen bleiben {0} Fehler.": "With the fixes, {0} errors remain.",
  "Es bleibt 1 Fehler.": "1 error remains.",
  "Es bleiben {0} Fehler.": "{0} errors remain.",
  "Mit den Korrekturen erstellt LaTeX das PDF ohne Fehler.":
    "With the fixes, LaTeX creates the PDF without errors.",
  "LaTeX erstellt das PDF jetzt ohne Fehler.": "LaTeX now creates the PDF without errors.",
  "LaTeX erstellt das PDF ohne Fehler, es war nichts zu korrigieren.":
    "LaTeX creates the PDF without errors; there was nothing to fix.",
  "Das PDF ist da, aber LaTeX hat kein Protokoll mitgeliefert. Ob es Fehler gab, lässt sich deshalb nicht sagen.":
    "The PDF is ready, but LaTeX sent no log, so there is no telling whether there were errors.",
  "Ein Fehler braucht dich:": "One error needs you:",
  "{0} Fehler brauchen dich:": "{0} errors need you:",
  "Weitere Versuche haben nicht geholfen, deshalb habe ich aufgehört.{0}":
    "Further attempts didn't help, so I stopped.{0}",
  "Nach {0} KI-Anfragen ist Schluss, damit dein Kontingent nicht aufgebraucht wird.{1}":
    "I stop after {0} AI requests so that your quota isn't used up.{1}",
  "Du hast die Prüfung gestoppt.{0}": "You stopped the check.{0}",
  "Die Prüfung mit LaTeX war nicht möglich. {0}": "The check with LaTeX was not possible. {0}",
  "Die KI hat nicht geantwortet. {0}{1}": "The AI did not answer. {0}{1}",
  "Die KI schreibt dazu: {0}": "The AI writes: {0}",
  "1 Korrektur ist eingesetzt.": "1 fix has been applied.",
  "{0} Korrekturen sind eingesetzt.": "{0} fixes have been applied.",
  "1 Korrektur wartet darauf, dass du sie übernimmst.": "1 fix is waiting for you to accept it.",
  "{0} Korrekturen warten darauf, dass du sie übernimmst.":
    "{0} fixes are waiting for you to accept them.",
  "1 Hinweis bleibt im Protokoll, etwa zu fehlenden Quellen oder Verweisen.":
    "1 notice remains in the log, for example about missing sources or references.",
  "{0} Hinweise bleiben im Protokoll, etwa zu fehlenden Quellen oder Verweisen.":
    "{0} notices remain in the log, for example about missing sources or references.",
  "Wenn du ein echtes PDF erstellst oder die KI es prüfen und korrigieren lässt, nach deiner einmaligen Zustimmung":
    "When you create a real PDF or let the AI check and fix it, after you have agreed once",
  "\\begin{figure}[htbp]\n  \\centering\n  \\includegraphics[width=0.8\\textwidth]{dateiname}\n  \\caption{Beschreibung der Abbildung}\n  \\label{fig:beispiel}\n\\end{figure}":
    "\\begin{figure}[htbp]\n  \\centering\n  \\includegraphics[width=0.8\\textwidth]{filename}\n  \\caption{Description of the figure}\n  \\label{fig:example}\n\\end{figure}",
  "Deine letzten Änderungen sind noch nicht in der Cloud. Bitte warte, bis die Verbindung wieder steht, oder sichere das Projekt vorher als ZIP.":
    "Your latest changes are not in the cloud yet. Please wait until the connection is back, or save the project as a ZIP first.",
  "Dieses Cloud-Projekt wurde gelöscht oder ist nicht mehr für dich freigegeben. Dein Stand bleibt lokal erhalten.":
    "This cloud project was deleted or is no longer shared with you. Your version stays available locally.",
  "KI & Datenschutz": "AI & privacy",
  "Geöffnet": "Open",
  "Aktionen für {0}": "Actions for {0}",
  "Projekt importieren (ZIP oder LaTeX-Dateien)": "Import project (ZIP or LaTeX files)",
  "Eine ZIP-Datei, zum Beispiel aus Overleaf oder Prism, oder einzelne LaTeX-Dateien. Der Import öffnet sich als eigenes Projekt.":
    "A ZIP file, for example from Overleaf or Prism, or single LaTeX files. The import opens as a project of its own.",
  "Projektaktionen": "Project actions",
  "Öffnen": "Open",
  "Dateien laden": "Load files",
  "Duplizieren": "Duplicate",
  "Als ZIP herunterladen": "Download as ZIP",
  "Projekt löschen": "Delete project",
  "Projekt verlassen?": "Leave project?",
  "Dateien für {0} auswählen": "Choose files for {0}",
  "{0} (Kopie)": "{0} (copy)",
  "{0} geladen": "{0} loaded",
  "{0} Dateien geladen": "{0} files loaded",
  "{0}: Dieses Dateiformat wird nicht unterstützt.": "{0}: This file type is not supported.",
  "{0} konnte nicht gelesen werden.": "Couldn't read {0}.",
  "Projekt konnte nicht gelesen werden.": "Couldn't read the project.",
  "Im Kontext der KI": "In the AI's context",
  "„{0}“ angelegt": "“{0}” created",
  "NUR IN DIESEM BROWSER": "ONLY IN THIS BROWSER",
  "Anmelden oder Konto erstellen": "Sign in or create an account",
  "Diese Projekte liegen nur in diesem Browser. Mit einem Konto hast du sie auf jedem Gerät.":
    "These projects are only in this browser. With an account you have them on every device.",
  "Die Bilder werden noch geladen. Bitte gleich noch einmal versuchen.":
    "The images are still loading. Please try again in a moment.",
  "Der Browser konnte das geöffnete Projekt nicht aufbewahren. Bitte sichere es zuerst über „Exportieren“ als ZIP.":
    "The browser couldn't keep the open project. Please save it as a ZIP under “Export” first.",
  "Verstanden als: {0}": "Understood as: {0}",
  "Die App ergänzt deine Nachricht um diese Hinweise, ohne eine weitere KI-Anfrage. Deine Worte haben Vorrang.":
    "The app adds these notes to your message without another AI request. Your own words take priority.",
  Gliederung: "Outline",
  "Offene Anfrage": "Open request",
  "Anschluss an die letzte Antwort": "Follow-up to the last answer",
  "Fehler beheben": "Fix an error",
  "Übersetzen": "Translate",
  "Text kürzen": "Shorten text",
  "Quellen und Belege": "Sources and citations",
  "Tabelle, Grafik oder Formel": "Table, figure or formula",
  "Prüfen und Rückmeldung geben": "Review and give feedback",
  "Text überarbeiten": "Revise text",
  "Neuen Text schreiben": "Write new text",
  "Frage beantworten": "Answer a question",
  "Erschließe aus Nachricht, Verlauf und Stelle, was am wahrscheinlichsten gemeint ist, und tu genau das. Nenne deine Annahme in einem Satz, wenn sie nicht offensichtlich ist.":
    "Work out from the message, the conversation and the place what is most likely meant, and do exactly that. Name your assumption in one sentence if it is not obvious.",
  "Die Nachricht bezieht sich auf deine letzte Antwort. Führe aus, was dort vorgeschlagen oder begonnen wurde, ohne es zu wiederholen.":
    "The message refers to your last answer. Carry out what was suggested or started there, without repeating it.",
  "Finde zuerst die Ursache. Ändere nur, was zur Behebung nötig ist, und lass den übrigen Text unverändert.":
    "Find the cause first. Change only what is needed to fix it and leave the rest of the text as it is.",
  "Übersetze sinngetreu in die Fachsprache des Gebiets. Zahlen, Formeln, Belege, Labels und Befehle bleiben gleich; ein Fachbegriff wird überall gleich übersetzt.":
    "Translate faithfully into the technical language of the field. Numbers, formulas, citations, labels and commands stay the same; a technical term is translated the same way everywhere.",
  "Streiche Wiederholungen und Füllwörter zuerst. Jede Kernaussage, jede Zahl und jeder Beleg bleibt. Ohne Angabe zur Länge: etwa ein Drittel weniger.":
    "Cut repetitions and filler words first. Every key statement, every number and every citation stays. If no length is given: about a third shorter.",
  "Benenne, welche Aussage welchen Beleg hat oder braucht. Prüfe zuerst die Einträge der .bib-Datei. Sage offen, wo du keine sichere Quelle kennst.":
    "Say which statement has or needs which source. Check the entries of the .bib file first. Say openly where you know no reliable source.",
  "Erzeuge nur, was verlangt ist. Der Code muss ohne Nacharbeit übersetzen. Tabellen mit booktabs-Linien; Tabelle und Abbildung mit \\caption und \\label. Erkläre neue Formelzeichen. Nimm nur Zeilen, Orte und Werte auf, die in der Nachricht oder im Dokument stehen; eine kleine Tabelle ist richtig, wenn dort nur wenige stehen. Fehlende Werte bleiben sichtbar offen („--“).":
    "Create only what is asked for. The code must compile without further work. Tables with booktabs rules; tables and figures with \\caption and \\label. Explain new symbols in formulas. Include only rows, places and values that appear in the message or the document; a small table is right when only a few appear there. Missing values stay visibly open (“--”).",
  "Nenne die höchstens fünf wichtigsten Punkte, den schwerwiegendsten zuerst. Je Punkt: genaue Stelle, Problem, Folge, konkreter Vorschlag. Kein allgemeines Lob. Ändere das Dokument nur, wenn es verlangt ist.":
    "Name the five most important points at most, the most serious one first. For each point: exact place, problem, consequence, concrete suggestion. No general praise. Change the document only if asked to.",
  "Gehe von der vorhandenen Gliederung und der Forschungsfrage aus. Begründe die Reihenfolge knapp und sage, was in jeden Teil gehört und was doppelt ist.":
    "Start from the existing outline and the research question. Briefly give reasons for the order and say what belongs in each part and what is duplicated.",
  "Überarbeite nur die gemeinte Stelle. Aussage, Zahlen, Belege und Fachbegriffe bleiben; Ton und Zeitform passen zum umgebenden Text.":
    "Revise only the passage that is meant. Statement, numbers, citations and technical terms stay; tone and tense match the surrounding text.",
  "Baue auf dem auf, was im Dokument steht, in dessen Ton und Fachbegriffen, ohne es zu wiederholen. Schreibe konkret. Fehlt eine Angabe, die nur der Autor kennt, setze einen sichtbaren Platzhalter in eckigen Klammern.":
    "Build on what the document says, in its tone and with its technical terms, without repeating it. Write concretely. If a detail is missing that only the author knows, put a visible placeholder in square brackets.",
  "Beantworte die Frage im ersten Satz, danach die Begründung, bezogen auf dieses Dokument. Steht der Grund oder die Angabe nicht im Dokument, sage das und kennzeichne, was allgemeines Fachwissen ist. Ändere das Dokument nicht.":
    "Answer the question in the first sentence, then give the reasons, with reference to this document. If the reason or the detail is not in the document, say so and mark what is general knowledge of the field. Do not change the document.",
  "Füge das angehängte Bild selbst als Abbildung ein, nicht seinen Inhalt als Text.":
    "Insert the attached image itself as a figure, not its content as text.",
  "Übertrage den Inhalt des Bildes in LaTeX und setze nur diesen Code ins Dokument. Schreibe keinen Satz davor oder danach.":
    "Turn the content of the image into LaTeX and put only this code into the document. Write no sentence before or after it.",
  "Halte die verlangte Länge ein: {0}.":
    "Keep to the length asked for: {0}.",
  "Text für das Dokument auf Englisch, sofern nicht anders verlangt.":
    "Text for the document in English, unless asked otherwise.",
  "Text für das Dokument auf Deutsch, sofern nicht anders verlangt.":
    "Text for the document in German, unless asked otherwise.",
  "Text für das Dokument in der Sprache, in der es geschrieben ist, sofern nicht anders verlangt.":
    "Text for the document in the language it is written in, unless asked otherwise.",
  "Abschnitt „{0}“":
    "section “{0}”",
  "Absatz ab „{0}“":
    "paragraph starting “{0}”",
  "Nennt die Nachricht keine andere Stelle, ist die am Cursor gemeint: {0}.":
    "If the message names no other place, the one at the cursor is meant: {0}.",
  "Farbe": "Colour",
  "Schrift- und Hintergrundfarbe (xcolor)": "Text and background colour (xcolor)",
  "Wofür die Farbe gilt": "What the colour applies to",
  "Schrift": "Text",
  "Hintergrund": "Background",
  "Farben dieses Dokuments": "Colours of this document",
  "Eigene Farbe": "Your own colour",
  "Farbton": "Shade",
  "Name der Farbe": "Name of the colour",
  "Name, z. B. akzent": "Name, e.g. accent",
  "Anlegen": "Create",
  "Diesen Namen gibt es schon.": "This name already exists.",
  "Nur Buchstaben ohne Umlaute, Ziffern und Bindestrich, vorn ein Buchstabe.": "Only plain letters, digits and hyphens, starting with a letter.",
  "Farbe „{0}“ braucht \\usepackage[{1}]{xcolor}.": "Colour “{0}” needs \\usepackage[{1}]{xcolor}.",
  "Farbe „{0}“ ist nicht definiert.": "Colour “{0}” is not defined.",
  "Farben brauchen \\usepackage{xcolor} in der Präambel.": "Colours need \\usepackage{xcolor} in the preamble.",
  "Tabelle mit {0} Zeilen und {1} Spalten einfügen": "Insert a table with {0} rows and {1} columns",
  "{0} Zeilen × {1} Spalten": "{0} rows × {1} columns",
  "Spalte": "Column",
  "Symbole": "Symbols",
  "Symbol suchen": "Search symbols",
  "Symbole schließen": "Close symbols",
  "{0} (Paket {1})": "{0} (package {1})",
  "Kein Symbol gefunden.": "No symbol found.",
  "Griechisch": "Greek",
  "Operatoren": "Operators",
  "Relationen": "Relations",
  "Pfeile": "Arrows",
  "Weitere": "More",
  "Editor-Einstellungen": "Editor settings",
  "Schriftgröße": "Font size",
  "Zeilenabstand": "Line spacing",
  "Eng": "Compact",
  "Normal": "Normal",
  "Weit": "Wide",
  "Tastenbelegung": "Key bindings",
  "Standard": "Default",
  "Lange Zeilen umbrechen": "Wrap long lines",
  "Vorschläge beim Tippen": "Suggestions while typing",
  "Klammern automatisch schließen": "Close brackets automatically",
  "Formel am Cursor anzeigen": "Show the formula at the cursor",
  "LaTeX beim Tippen prüfen": "Check LaTeX while typing",
  "Tastenkürzel": "Keyboard shortcuts",
  "Fett, kursiv": "Bold, italic",
  "Zeile löschen": "Delete line",
  "Groß, klein schreiben": "Upper case, lower case",
  "Gehe zu Zeile": "Go to line",
  "Suchen und ersetzen": "Find and replace",
  "Strg/⌘ + {0}": "Ctrl/⌘ + {0}",
  "Die Tastenbelegung konnte nicht geladen werden.": "The key bindings could not be loaded.",
  "Fließtext": "Normal text",
  "Teil": "Part",
  "Kapitel": "Chapter",
  "Unterabschnitt": "Subsection",
  "Unterunterabschnitt": "Subsubsection",
  "Absatz mit Titel": "Paragraph with title",
  "Art der Überschrift": "Kind of heading",
  "Wiederholen": "Redo",
  "Link": "Link",
  "Verweis": "Reference",
  "Nummerierte Liste": "Numbered list",
  "Wörter im Text, ohne Befehle, Formeln und Kommentare": "Words in the text, without commands, formulas and comments",
  "{0} Anfragen am Tag, solange das gemeinsame Tageskontingent aller Nutzer reicht. Deine Frage, markierter Text und der Kontext aus deinem Projekt gehen über unseren Server an {1} in den USA. {1} trainiert laut Vertrag nicht damit. Bilder liest sie nicht.": "{0} requests a day, as long as the daily allowance shared by all users lasts. Your question, selected text and the context from your project go through our server to {1} in the USA. Under its contract, {1} does not train on them. It does not read images.",
  "Kostenlose KI ohne Schlüssel": "Free AI without a key",
  "Eingeschaltet. Zurzeit antwortet dein eigener Schlüssel.": "Switched on. Your own key is answering at the moment.",
  "Eingeschaltet, heute noch {0} Anfragen.": "Switched on, {0} requests left today.",
  "Ausschalten": "Switch off",
  "Ich bin mindestens 18 und einverstanden: einschalten": "I am at least 18 and I agree: switch on",
  "Anmelden und kostenlos nutzen": "Sign in and use it for free",
  "Kostenlose KI: noch {0} von {1} Anfragen heute.": "Free AI: {0} of {1} requests left today.",
  "Eigenen Schlüssel eintragen": "Add your own key",
  "Du kannst die KI jeden Tag ein paar Mal kostenlos benutzen, ohne eigenen Schlüssel.": "You can use the AI for free a few times a day, without a key of your own.",
  "Mit eigenem Schlüssel gehen Fragen direkt aus deinem Browser an dessen Anbieter, und dort gelten dessen Bedingungen. Übertragen werden deine Frage, markierter Text, der jüngste Gesprächsverlauf, angehängte Bilder, der Schlüssel dieses Anbieters und der Kontext aus deinem Projekt.": "With a key of your own, questions go straight from your browser to its provider, whose terms apply there. What is sent: your question, selected text, the recent conversation, attached images, that provider's key and the context from your project.",
  "Wird die kostenlose KI angeboten und schaltest du sie ein, laufen Fragen ohne eigenen Schlüssel über den Server dieser App. Dort zählen wir nur, wie viele Anfragen dein Konto an einem Tag gestellt hat; die Texte werden nicht gespeichert.": "If the free AI is offered and you switch it on, questions without a key of your own go through this app's server. There we only count how many requests your account made on a day; the texts are not stored.",
  "Anzahl deiner kostenlosen KI-Anfragen:": "Number of your free AI requests:",
  "je Tag, höchstens etwa 40 Tage nach dem Tag; mit dem Konto wird sie sofort gelöscht.": "per day, kept for about 40 days; deleted at once together with the account.",
  "Mit einem eigenen API-Schlüssel kannst du sofort weitermachen.": "With an API key of your own you can continue right away.",
  "Deine kostenlosen Anfragen für heute sind aufgebraucht. Morgen gibt es neue.": "You have used up your free requests for today. There will be new ones tomorrow.",
  "Die kostenlosen Anfragen aller Nutzer sind gerade aufgebraucht. Versuche es später oder morgen wieder.": "The free requests of all users are used up right now. Try again later or tomorrow.",
  "Melde dich an, um die kostenlose KI zu benutzen.": "Sign in to use the free AI.",
  "Die Anfrage ist für die kostenlose KI zu lang.": "The request is too long for the free AI.",
  "Die kostenlose KI ist gerade überlastet. Diese Anfrage zählt nicht. Bitte versuche es gleich noch einmal.": "The free AI is overloaded right now. This request does not count. Please try again in a moment.",
  "Die kostenlose KI liest keine Bilder. Dafür brauchst du einen eigenen API-Schlüssel.": "The free AI does not read images. For that you need an API key of your own.",
  "Groq (kostenlose KI)": "Groq (free AI)",
  "Wenn die kostenlose KI angeboten wird, du sie eingeschaltet hast und eine Frage ohne eigenen Schlüssel stellst": "If the free AI is offered, you have switched it on and you ask a question without a key of your own",
  "Deine Frage, markierter Text, der jüngste Gesprächsverlauf und der Kontext aus deinem Projekt. Nicht dabei sind Name und E-Mail-Adresse deines Kontos und Bilder": "Your question, selected text, the recent conversation and the context from your project. Not included are your account's name and email address, and images",
  "Die Anfrage läuft über den Server dieser App bei Supabase, der den Text nur weiterreicht und nicht speichert. Groq nutzt Anfragen laut Vertrag nicht zum Training und speichert sie im Normalfall nicht. Bei Störungen oder Missbrauchsverdacht bleiben Protokolle bis zu 30 Tage in den USA. Das Angebot gilt erst ab 18 Jahren.": "The request goes through this app's server at Supabase, which only passes the text on and does not store it. Under its contract, Groq does not use requests for training and normally does not store them. In case of faults or suspected abuse, logs are kept in the USA for up to 30 days. The offer is only for people aged 18 or over.",
};
