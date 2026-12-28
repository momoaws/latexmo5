# Scriptandria

- [x] Build resizable German workspace, editor and academic preview.
- [x] Add streaming BYOK chat, reviewable changes and privacy settings.
- [x] Add citations, literature search, ZIP portability and layout checks.
- [x] Verify scientific rules, desktop/mobile interactions and downloads.
- [x] Faster Gemini streaming, live preview, local saving across reloads and project reset.
- [x] Overleaf-grade compiler, editor toolbar and autocomplete, preview zoom, log and sync, image uploads.
- [x] Sign-in (email + password) with header menu; guest mode stays; offer to move the local project to the cloud after sign-in.
- [x] Profiles with display name and profile picture.
- [x] Cloud projects: auto-save (1500 ms), status badge, project switcher (new, rename, delete).
- [x] Keep the Gemini key saved in this browser only (never in the cloud).
- [x] Tests for sign-in messages, cloud sync decisions and the browser-only Gemini key.
- [ ] Import existing accounts and cloud projects from the previous app (waits on an export from the user).
- [x] Share a cloud project: invite people by email, invited accounts edit the same project, changes merge and arrive live.
- [x] Faster Gemini requests (no wasted retries, lighter streaming).
- [x] More free AI providers with the visitor's own key (Groq, Cerebras, OpenRouter free models, Mistral), fastest first.
- [x] Presence and live cursors in shared projects (code built; two-account live test remains).
- [x] Margin comments with replies and resolve (code built; two-account live test remains).
- [x] Version history with compare and restore (code built; two-account live test remains).
- [x] Forgot password (code built; email delivery depends on Supabase auth configuration).
- [ ] Invitation emails sent by the app (waits on the user setting up their own sender domain).

## Import nach molatex2-Projekt (dieses Projekt)

- [x] Code, Datenstruktur und Zugriffsregeln übernehmen und prüfen.

## Prioritäten des Nutzers (in dieser Reihenfolge, nach dem Import)

- [x] 1. Umzug in einem Klick: Prism- oder Overleaf-Export hochladen wird sofort ein Projekt; Seite „Prism schließt – hier weiterschreiben“ unter /umzug (PDF-/EPS-Abbildungen werden noch nicht übernommen; ein echter Prism-Export lag nicht zum Testen vor).
- [x] 2. Echtes PDF: „PDF herunterladen“ übersetzt das Projekt mit echtem LaTeX über den externen Dienst latex.ytotech.com (Einwilligung vor dem ersten Mal). Das echte PDF lässt sich auch im Vorschaufenster anzeigen (Umschalter „Entwurf | PDF“, Klick springt per SyncTeX zur Quellzeile), Fehler stehen an ihrer Zeile und lassen sich von der KI beheben. Offen: Datenschutz/Standort des Dienstes ungeprüft.
- [x] 3. KI nur mit eigenem API-Schlüssel (Knopf „Put API Key“); die eingebaute KI wurde auf Wunsch des Nutzers entfernt.
- [x] 4. Zusammenarbeit wie Google Docs: Anwesenheit und Live-Cursor, Kommentare, Versionsverlauf mit Wiederherstellen und Passwort vergessen sind implementiert. Ein Test mit zwei echten Konten steht aus; automatische Einladungs-E-Mails benötigen eine eingerichtete Absender-Domain.
- [x] 5. Literatur: Zotero-Import, arXiv- und PubMed-Suche neben Crossref sowie Prüfung jeder Quelle gegen Crossref und arXiv sind implementiert und lokal getestet. Live-Dienste wurden in diesem Durchgang nicht aufgerufen.
- [x] 6. Vorlagen für deutsche Hochschulen (Bachelor, Master, Dissertation, Hausarbeit, Exposé) und eine überwiegend deutsche Oberfläche sind implementiert. Eine EU-Datenverarbeitung wird nicht zugesichert, solange die Dienststandorte ungeprüft sind.

## Boundaries

- AI answers with the visitor's own provider key. The free AI without a key (`supabase/functions/free-ai`, Groq) is set up in Supabase but off until the secret `FREE_API_KEY` (or `FREE_AI_KEY`) is set. The leftover `ai_usage` table and `claim_ai_request` function do not exist in the current Supabase project; only the former Lovable Cloud database still has them (and the drizzle history, which stays unchanged).
- Invitations are not emailed by the app: the owner copies the invitation text or opens it in their own mail program until a sender domain is configured. Live collaboration still needs validation with two accounts.
- New accounts confirm their email before they are signed in. Password reset is implemented but depends on the deployed Supabase email configuration.
- Existing accounts and cloud projects from the previous app (der früheren App) are not imported; waiting on an export.
- The draft preview is a browser approximation; the real PDF comes from an external TeX service and is only typeset on request. Collaboration merges text per character; images, title and chat still sync as a whole.
- Crossref DOI reachability was checked in a previous pass. This pass tests literature integrations with mocked responses only.
- The sample project is a short tour with one real source; its proposed change is a fixed example, not an answer of an AI.

## Import aus momoaws/molatex4 (dieses Projekt)

- [x] Code, Datenstruktur, Zugriffsregeln, E-Mail-Anmeldung übernommen; Tests und Start der App geprüft.
- [ ] Angemeldete Abläufe (Cloud-Speichern, Teilen, Kommentare, Versionen) mit einem bestätigten Konto ausprobieren.
- [ ] Bestehende Konten und Cloud-Projekte aus der früheren App übernehmen (wartet auf einen Export vom Nutzer).

## Abschlussrunde (sparsam)

- [x] PDF-/EPS-Abbildungen kommen beim Umzug und ZIP-Import mit und gehen in das echte PDF; die Vorschau zeigt einen Hinweis statt der Abbildung.
- [x] Zwei-Konten-Test der Zusammenarbeit über die Datenschnittstelle (Einladen, Bearbeiten, Kommentare, Versionen, Zugriffsgrenzen) und Live-Test von Crossref, PubMed, arXiv und Quellenprüfung.
- [ ] Live-Anzeige von Cursor und Speicherhinweisen in zwei geöffneten Browsern beobachten; Zotero mit eigenem Schlüssel; echter Prism-Export (wartet auf eine Datei vom Nutzer).
- [x] Vorlagen für TU München, LMU München, RWTH Aachen, HU Berlin und Universität Heidelberg (inoffiziell: nur Hochschulname auf dem Titelblatt, keine geprüften Formatvorgaben).
- [ ] EU-Datenstandort und Datenschutz des LaTeX-Dienstes belegen (ungeprüft).
- [x] KI setzt verlangte Änderungen selbst ein; mit Groq live geprüft („mach eine section mit titel 1“ → `\section{1}` in main.tex), auch wenn das Modell die Änderung ohne Markierung schreibt.
- [x] Dateiliste steht ab 640 px Breite links neben dem Editor statt hinter einem Reiter.

## Zusammenarbeit wie Google Docs

- [x] Live-Tippen mit Zeichen-Merge (Yjs), auch nach Arbeit ohne Verbindung; Rückgängig nimmt nur eigene Änderungen zurück.
- [x] Rollen „Darf bearbeiten“, „Nur kommentieren“, „Nur lesen“, in der Datenbank durchgesetzt.
- [x] Modus „Vorschlagen“ mit Annehmen und Ablehnen je Änderung.
- [x] „Kommentar umsetzen“ mit dem eigenen KI-Schlüssel, mit Rückgängig.
- [ ] Automatische Einladungs-E-Mails: Funktion `send-invite` ist bereitgestellt, wartet auf eine Absender-Domain (Geheimnisse `RESEND_API_KEY` und `INVITE_FROM` in Supabase).
- [ ] Mit zwei echten Konten in der veröffentlichten App ausprobieren (bisher mit zwei Browsern gegen eine lokale Kopie der Datenbank geprüft).

## Aufräumen & Vertrauen

- [x] Tageslimit der früheren eingebauten KI: in der neuen Datenbank nicht vorhanden, Typen im Code bereinigt.
- [ ] Tageslimit-Tabelle in der alten Lovable-Cloud-Datenbank löschen (erst nach dem Veröffentlichen, über Lovable).
- [x] Restliche englische Texte übersetzt, auch Suchfeld des Editors, Fehlerseite und Verbindungsfehler.
- [x] Offline: App startet ohne Verbindung, große Bilder bleiben lokal erhalten, Änderungen ohne Verbindung werden später zusammengeführt statt überschrieben, die Cloud wird von selbst erneut versucht.
- [x] Suche im Text aller Dateien (Strg+Umschalt+F).
- [x] Seite „Wohin gehen meine Daten?“ unter /datenschutz.
- [x] Eigener LaTeX-Dienst vorbereitet und getestet (`pdf-service/`), für Ubuntu 24.04 und 26.04. Geplant: Essential 4 bei Prepaid-Hoster, Adresse pdf.scriptandria.com.
- [ ] Server kaufen, Dienst installieren, Studio umstellen (Schritte in `pdf-service/README.md`).
- [ ] EU-Compiler: sobald er belegt ist, `PDF_SERVICE.location` auf "eu" setzen; Seite und Einwilligung werben dann damit.
- [ ] Rechtliche Datenschutzerklärung und Impressum (brauchen Angaben des Betreibers).

## KI-Schreibfluss

- [x] Zeilengenaue Änderungsansicht über mehrere Dateien, jede Stelle einzeln übernehmbar oder zurücknehmbar; wahlweise „Direkt einsetzen“ oder „Erst prüfen“.
- [x] Automatischer Kontext aus \input-Kapiteln, \ref-Zielen, Gliederung und .bib; lange Arbeiten gehen in passenden Abschnitten statt ganz mit.
- [x] KI-Aktionen am markierten Text und per ⌘K/Strg+K: umschreiben, kürzen, akademischer, DE↔EN, Beleg suchen, TikZ, Tabelle.
- [x] Bild oder Skizze in LaTeX/TikZ umwandeln (braucht ein Modell mit Bildverständnis).
- [x] Neue \cite-Schlüssel gegen .bib, Crossref, arXiv und PubMed prüfen; fehlende Schlüssel sind im Editor unterstrichen.
- [ ] Mit echten KI-Schlüsseln und echten Skizzen ausprobieren (bisher nur mit simulierten Antworten im Browser geprüft).

## Literatur und wissenschaftliche Qualität

- [x] Ausgewählte Zotero- und Mendeley-Sammlungen gleichen sich automatisch mit der .bib-Datei ab (beim Öffnen, alle 5 Minuten, auf Knopfdruck), mit PDF-Links und Duplikaterkennung.
- [x] Prüfung der Literaturdatei: zurückgezogene Studien, fehlende Angaben (aus Crossref ergänzbar), Zitierstil APA/IEEE/DIN mit Umstellung, doppelte und ungenutzte Einträge. Crossref und OpenAlex live geprüft.
- [x] Quellen-PDFs im Ordner „quellen“ im Browser lesen, alle auf einmal durchsuchen, mit Seite zitieren; passende Textstellen gehen mit Seitenzahl an die KI.
- [x] „Zitiert von“, „Verwandte Arbeiten“ und „Zitiert selbst“ zu jeder Quelle über OpenAlex, mit einem Klick in die .bib-Datei. Live geprüft.
- [x] Import aus BibTeX (JabRef, EndNote), RIS und ENW, Export als BibTeX und RIS; Duplikate mit Auswahl bei Widersprüchen, Preprint und gedruckte Fassung werden erkannt.
- [x] Zwei Stände als rot-grün markiertes Dokument vergleichen, als HTML sichern oder drucken.
- [x] „Dokument prüfen“: Regeln ohne KI sofort, mit eigenem Schlüssel liest die KI jeden Abschnitt.
- [ ] Dokumentprüfung und Textstellen aus PDFs mit echtem KI-Schlüssel ausprobieren (bisher nur mit simulierten Antworten im Browser geprüft).
- [ ] Persönliches Zotero-Konto (Schlüssel, PDFs) und Mendeley-Anmeldung ausprobieren; geprüft ist bisher eine öffentliche Zotero-Bibliothek ohne Schlüssel.
- [ ] Mendeley-App unter dev.mendeley.com anlegen (Weiterleitung `<Adresse der App>/mendeley.html`) und ihre ID als `VITE_MENDELEY_CLIENT_ID` eintragen; bis dahin trägt jeder Nutzer eine eigene App-ID ein.

## Vorlagen, Umzug und Alltagstauglichkeit

- [x] Vorlagen für IEEE, ACM, Springer LNCS und Elsevier in den Originalklassen; mit TeX Live 2023 übersetzt.
- [x] Hochschulvorlagen nach veröffentlichten Vorgaben: TUM Informatik, LMU Medieninformatik, RWTH Informatik, HU Informatik (nach einer veröffentlichten Arbeit, das Merkblatt war nicht abrufbar), Heidelberg Mathematik und Informatik.
- [x] Weitere Hochschulvorlagen nach veröffentlichten Mustern: Stuttgart Informatik, KIT Physik, Köln WiSo, TU Dresden Mathematik, Hamburg SLM, Freiburg Mathematik. Dazu Beamer-Vorträge, Poster, Lebensläufe und Anschreiben; Katalog mit Suche und Filtern.
- [x] Projekt duplizieren und Projekte als eigene Vorlage speichern.
- [x] Export als Abgabe-ZIP, arXiv-Paket, Word und Markdown.
- [x] Abgabe-Check für deutsche Hochschulen: Titelblatt, Erklärung, KI-Angabe, Platzhalter und das fertige PDF (Format, Schriften, Seitenzahl), nach den veröffentlichten Vorgaben von zehn Fakultäten oder allgemein. Mit einem echten PDF des LaTeX-Dienstes geprüft.
- [ ] HU Berlin in den Abgabe-Check aufnehmen (das Merkblatt der Informatik war nicht abrufbar).
- [x] Umzug: Sammel-Export aus Prism, verschachtelte Kapitel, PDF-/EPS-Abbildungen und alte Zeichensätze, geprüft mit nachgebauten Projekten.
- [ ] Umzug mit einem echten Export aus Prism und Overleaf prüfen (es liegt keine Datei vor).
- [ ] Neue Vorlagen über den LaTeX-Dienst latex.ytotech.com übersetzen (von der Entwicklungsumgebung nicht erreichbar).

## Git und Rechtschreibung

- [x] Rechtschreibprüfung für Deutsch und Englisch im Browser, mit Vorschlägen, eigenem Wörterbuch und englischem Abstract in deutschen Arbeiten.
- [x] Abgleich mit GitHub und GitLab (auch eigene Server von Hochschulen): öffnen, holen, als Commit übertragen, Zusammenführen und Entscheidung bei Konflikten. Geprüft mit nachgebauten Schnittstellen.
- [ ] Mit einem echten GitHub- und GitLab-Repository und eigenem Zugangsschlüssel ausprobieren.
- [ ] Anmeldung bei GitHub ohne Zugangsschlüssel (braucht eine eigene GitHub-App und einen kleinen Serverteil).

## Kostenloser Einstieg

- [x] Anleitung zum eigenen, kostenlosen KI-Schlüssel (Groq) in „KI & Datenschutz“, erreichbar aus dem leeren Chat; nach dem Einfügen lädt die App die Modelle und wählt eines aus.
- [x] Dauerhafter Hinweis auf den externen PDF-Dienst über dem echten PDF, Zustimmung dort widerrufbar.
- [ ] Anleitung mit einem echten neuen Groq-Konto durchgehen.

## Bessere Prompts

- [x] Jede getippte Nachricht wird im Browser zu einem vollständigen Auftrag ergänzt (Art der Aufgabe, Stelle am Cursor, Sprache des Dokuments, verlangte Länge), ohne zusätzliche KI-Anfrage. Der Chat zeigt, was ergänzt wird.
- [x] Feste Regeln stehen am Anfang jeder Anfrage, damit Groq sie wiederverwenden kann.
- [ ] Antworten mit und ohne Ergänzung mit einem echten Schlüssel vergleichen (bisher nur mit simulierten Antworten geprüft).

## Bilder aus dem KI-Chat

- [x] Ein angehängtes Bild wird auf Wunsch selbst Teil des Projekts und als Abbildung an der passenden Stelle eingefügt; Formeln, Tabellen und TikZ entstehen nur, wenn danach gefragt wird. Mit echten Antworten von Groq geprüft.
- [ ] Mehrere Bilder in einer Nachricht.

## Editor wie in Overleaf

- [x] xcolor: Farben in Text, Tabellen und Formeln in der Vorschau, Farbmenü, Vorschläge mit Farbmuster, Paket wird selbst ergänzt. Mit dem echten PDF verglichen.
- [x] Werkzeugleiste mit Überschriften, Rückgängig, Tabellengröße, Symbolen, Links und Verweisen; Overleafs Tastenkürzel; Formel am Cursor; Schrift, Umbruch, Vim und Emacs einstellbar.
- [x] Häufige Pakete in der Browser-Vorschau: siunitx, soul, ulem, subcaption, algorithmicx, tcolorbox, mhchem.
- [x] Visueller Editor, in dem man ohne LaTeX-Code schreibt, mit Tabellen, Formeln und formatiertem Einfügen.
- [x] Compiler, Hauptdatei, Entwurf und Halt beim ersten Fehler von Hand wählen.
- [x] Eigene Befehle (`\newcommand`) in der Browser-Vorschau.
- [x] Abschlussarbeiten im Entwurf wie im PDF: Nummern je Kapitel, Anhang, Abkürzungen, Abbildungs- und Tabellenverzeichnis, Autor-Jahr-Zitate, `\autoref` und `\cref`, handgeschriebenes Literaturverzeichnis.
- [x] Befehlspalette, Ansichten, Fokusmodus, PDF in eigenem Tab, Präsentation.
- [x] Suche mit Groß/klein, ganzen Wörtern und regulären Ausdrücken; Wörter des ganzen Projekts zählen.
- [x] Eine einzelne Datei aus einer Version zurückholen, alte Version als ZIP laden.
- [x] Projektliste mit Schlagwörtern, Archiv, Papierkorb und Sortierung.
- [x] Farbschemata und Schriften im Editor, Dateien und Bilder hineinziehen.
- [x] Kompilieren und Herunterladen zeigen immer das echte PDF; der Entwurf nennt sich vereinfachte Vorschau.
- [x] Für den eigenen PDF-Dienst fertig, im Studio unsichtbar bis `PDF_SERVICE.own` gilt: TeX-Live-Version je Projekt, Zwischendateien, bis 4 Minuten Laufzeit, Shell-Escape-Pakete in der Sandbox (minted, svg, TikZ externalize, knitr), Vergleichs-PDF mit latexdiff.
- [ ] Weitere TeX-Live-Versionen (`TEX_YEARS`) auf dem echten Server installieren.
- [x] Schlagwörter, Archiv und Papierkorb auf allen Geräten (Datenbank `0011`).
- [x] Team-Chat in Cloud-Projekten, live, mit Formeln und Links.
- [x] Freigabe per Link (lesen, kommentieren, bearbeiten), abschaltbar; Projekt an eine eingeladene Person übergeben (Datenbank `0011`).
- [x] Kommentare filtern (Stand, eigene, Datei) und durch alle Dateien durchgehen; Änderungen je Person ansehen (Datenbank `0011`).
- [x] Dateien mit offenen Vorschlägen umbenennen, die Vorschläge wandern mit (Datenbank `0011`).
- [ ] Einen Link ohne Konto öffnen (nur lesen).
- [ ] Dropbox, Google Drive, Anmeldung mit ORCID (Entwicklerkonten nötig).
- [ ] Anmeldung mit Google, GitHub und Passkeys: fertig gebaut, erscheint, sobald sie in Supabase eingeschaltet ist.
- [x] Zwei-Faktor-Anmeldung mit Authenticator-App (`docs/datenbank/0016_anmeldung.sql`).
