# Testversion als Claude-Artifact

Baut das Studio aus `src/` als reine Browser-Seite: https://claude.ai/artifact/82vmRkzLqotgDUW2Ap8wpi

- Bauen: `bun install`, dann `bun run build:artifact`. Ergebnis: `index.html`, `app.js` und `app.css` in `artifact/dist`.
- Aktualisieren: diese drei Dateien als neue Version desselben Artifacts hochladen, nie als neues. Es braucht die Fähigkeit `downloads` für den ZIP-Export.
- Der App-Code bleibt unverändert. `shims/` ersetzt nur die arXiv-Serverfunktionen, das Herunterladen und die PDF-Anzeige, `blocked.ts` meldet Dienste, die ein Artifact nicht erreichen darf.
- Neue Seiten in `src/routes` müssen in `main.tsx` eingetragen werden, neue externe Dienste in `blocked.ts`.
- Nicht testbar: Konto und Cloud, KI-Antworten, PDF und Drucken, Literaturdienste.
