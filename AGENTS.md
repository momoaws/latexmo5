<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->


## Studio architecture
- `/` is the public start page (`src/components/landing`, texts in `copy.ts`: claim only what works today), `/studio` is the IDE, composed from `src/components/studio`. Links to `/` that carry a sign-in or invitation are forwarded to `/studio` by `src/lib/start-script.ts`; the supported stack retains Vite and React without replacing the router.
- Keep browser-MVP compilation, citation validation, Gemini BYOK streaming and project portability in independent `src/services` modules so a future compiler can replace the rendering implementation.
- Project state (files, active file, title, chat history, mode) and layout preferences persist in localStorage through `src/services/workspace-storage.ts`, read synchronously in state initializers so the editor mounts with saved content. Guests stay local-only; ZIP export stays available to everyone.
- The interface speaks German and English. Write texts in German at the place of use, `t("Zeile {0}", line)` from `src/lib/i18n.ts`, and add the English to `src/lib/i18n-en.ts`; `src/test/i18n.test.ts` fails when one is missing. Constants outside components stay German and go through `t()` where they are shown; values stored or compared (roles, tabs, check results) stay German. A page the server draws calls `usePageLanguage()`. `/en` is the English start page. Words LaTeX itself prints ("Abbildung", "Figure") follow the language of the document, not of the interface.
- Signed-in users (Lovable Cloud email + password, `src/hooks/use-auth.ts`) sync the open project to the `projects` table through `src/services/cloud.ts` and `src/components/studio/useCloud.ts`: localStorage stays the working copy, the cloud link in localStorage decides offer/pull/push at session start, and saves are debounced and queued so they never overlap.
- AI runs in the browser with visitor-provided keys (`src/services/ai.ts`): Gemini through its own API, every other provider through one OpenAI-compatible streaming path, so a new provider is one entry in `PROVIDERS`. Keys and chosen models live only in this browser's localStorage and never enter project data or the database, so key handling needs no server.
- Newcomers are led to one free provider (`FREE_START` in `ai.ts`, shown by `FreeAiGuide.tsx`). It is Groq, not Gemini, because Google's terms allow apps for people in the EU, Switzerland and the UK only with paid access. Check a provider's terms before changing it, and keep `access` in `PROVIDERS` true.
- What the AI reads is chosen in `src/services/ai-context.ts`: files are cut at headings, ranked around the cursor, its \ref targets and the question, and filled up to a budget per provider; `streamWithContext` halves the budget when a provider finds the request too long. The outline always names what was left out.
- An answer's edits become hunks (`src/services/changes.ts`) stored on the chat message. Whether a hunk is applied is always read from the file itself, never stored, so undo, typing and merges stay correct.
- No source is trusted because the model names it: `src/services/cite-guard.ts` looks up every new \cite key and every model-written .bib entry, and only the register's own record is offered for the .bib file.
- One-off AI tasks outside the chat (actions at the text, image to LaTeX) use `askOnce` with prompts from `src/services/inline-actions.ts`; `preparePreamble` adds missing packages.
- The text files of an open cloud project live in a shared Yjs document (`src/services/live-doc.ts`), so simultaneous typing merges per character. `src/services/live-sync.ts` sends bundled changes through database functions that check the role and number them without gaps (`project_docs` snapshot, `project_updates` changes); the project's private realtime channel only rings, browsers then fetch what they miss, so removed people never receive content. `src/components/studio/useLive.ts` attaches it, `live-store.ts` keeps a copy in IndexedDB for offline work.
- While the live document is attached, every text change goes through it: the editor is bound to it (`collab-editor.ts`), everything else goes through `updateFiles` in `Workspace.tsx`. Never call `setFiles` with changed texts directly. `projects.files` is then only a copy for the project list, versions and exports. Images, title and chat still sync as a whole row through `useCloud.ts` and `src/services/collab.ts`, where a save only succeeds against the version last seen (`updated_at`).
- "Suggest changes" edits a private copy of the live document (`LiveDraft`); handing in stores the differences in `project_suggestions`, anchored to positions inside the document. In `Workspace.tsx`, `working()` is what edits are based on and `shown` what the person sees; both are the private copy in that mode.
- Sharing is by invited email address with a role (`project_shares.role`: editor, commenter, viewer), matched in the database against the signed-in user's confirmed address. The database enforces roles; the interface only mirrors them. Commenters may comment and suggest, only the owner deletes or invites.
- Invitation emails go through the Supabase Edge Function `supabase/functions/send-invite`, which answers "off" until the secrets `RESEND_API_KEY` and `INVITE_FROM` are set. Until then the invitation text is copied by hand.
- The app's own Supabase project is not managed by Lovable; the SQL applied there after `drizzle/` 0002 is recorded in `docs/datenbank/`.
- Uploaded images are entries in the same `files` record as the sources, stored as data URLs (`src/services/assets.ts`); they are saved under their own localStorage key, or in IndexedDB once they are large (`src/services/asset-store.ts`; nothing may be saved or synced before `loadStoredAssets` has brought them back), and reach the preview as blob URLs through `compileProject`'s `assetUrl` option, so typing never copies image data.
- `compileProject` flattens `\input` files into one source with a per-line origin; every rendered block carries `data-file`/`data-line` for preview-to-editor sync, and problems are returned as structured `diagnostics`.
- Moving in from Overleaf or Prism goes through `src/services/migrate.ts` (`readExport`), used by both the `/umzug` page and the studio's import button, so there is one set of import rules. `findMainFile` there decides the document's main file for the importer and the compiler; never assume it is `main.tex`. The `/umzug` page hands the project to the studio in memory (`setPendingImport`), not through browser storage, so large figures survive.
- The real PDF is typeset by an outside LaTeX service called from the browser (`src/services/pdf.ts`, one `PDF_SERVICE` constant), because the user approved sending project files there with a notice; every visitor agrees once before the first upload (consent kept in localStorage) and only project files are sent. The preview pane switches between the browser draft (`compiler.ts`, live while typing) and this real PDF (`useRealPdf.ts`, drawn with pdf.js in `PdfPages.tsx`), which is only typeset on request, never while typing.
- The service returns nothing but the PDF, and returns one even when LaTeX reported errors, so `syncPreamble` makes the document embed its own SyncTeX record and log; `takeRecords` reads them and blanks them before anything is shown or downloaded, and `synctex.ts` maps clicks to lines and back. The preamble must stay on the first line so line numbers do not move.
- The log of every run goes through `latex-log.ts` (file and line of each error, explanation in plain words); the editor shows them under their line (`error-marks.ts`) and "Von KI beheben lassen" sends them to the visitor's AI provider, then typesets again.
- The log of every run goes through `latex-log.ts` (file and line of each error, German explanation); the editor shows them under their line (`error-marks.ts`) and "Von KI beheben lassen" sends them to the visitor's AI provider, then typesets again.
- "KI korrigiert, bis das PDF stimmt" and the chat switch "PDF-Prüfung" run `src/services/pdf-check.ts`: typeset, repair, typeset again on a copy of the project, at most `MAX_REPAIRS` AI requests because the visitor's own key pays for them. A repair only counts when the next run proves progress (`improved`), and one that deletes content or brings in sources is refused (`objection`). The document changes once, at the end; the switch is off by default because every check uploads the project.
- Light and dark design: `src/lib/theme.ts` sets `data-theme` on `<html>`, `src/styles.css` holds one set of colour variables for each. Styles use these variables only, never fixed colours.
- `public/sw.js` stores the app's own pages and built files so the studio opens offline; it never touches other origins, server functions or project data. A new public page belongs in its `PAGES` list.
- `src/services/privacy.ts` is the single list of outside services that receive data; `/datenschutz` renders it and `src/test/privacy.test.ts` fails when the code contacts an address missing there. Claim EU processing only with proof (`PDF_SERVICE.location`).
- Who runs the app stands only in `src/services/operator.ts`; `/impressum` and `/datenschutz` read it and show visible gaps plus a draft notice while a detail is missing. New storage, a new recipient or a changed deletion rule must also be reflected in the text of `/datenschutz`. Pages outside the studio end with `LegalLinks` (`src/components/Legal.tsx`).
- People delete their account themselves through the database function `delete_my_account` (`docs/datenbank/0006`), which insists on a password sign-in within the last ten minutes. A new table that names a person needs a cascade to `auth.users` or a line in that function.
- Linked Zotero/Mendeley collections (`src/services/library.ts`, `useLibrarySync.ts`) are noted as `% studio-sync:` comment lines in the project's .bib file and each synced entry carries a `studiosync` field (origin and version), so the link travels with the project; keys and tokens stay in localStorage. The library wins for fields it has, local keys and extra fields stay, nothing is deleted. Mendeley signs in through `public/mendeley.html`, never through `/`, because the app's own login would read the token from the address.
- Changes to .bib entries go through `src/services/bib-edit.ts` (position-based edits that keep the remaining formatting); offline checks and citation-style switching live in `src/services/bib-quality.ts`, register look-ups in `citations.ts`.
- `artifact/` builds the same `src` code as a browser-only test page for a Claude Artifact (`bun run build:artifact`, see `artifact/README.md`). It is not part of the deployed app; keep artifact-only changes there.
- `src/services/tex-refs.ts` is the one place that knows how LaTeX paths and comments work (`\input`, `\subfile`, `\import`, `\graphicspath`, missing extensions). Preview, import and hand-in packages all use it; do not add another path parser.
- Prism is offline: OpenAI now sends the projects in an archive of all account data, inside a folder "Prism" (`prismFolder` in `migrate.ts`). Its inner layout is undocumented and no real archive was available for testing.
- `findProjects` in `migrate.ts` may return several projects, because Prism's "Export all projects" puts one folder per project into a ZIP. It only splits when every folder has its own document and none refers to another folder.
- Export formats: `submission.ts` (hand-in ZIP and arXiv package), `docx.ts` with `omml.ts` for formulas, and `markdown.ts`. Word and Markdown are converted from the HTML of `compileProject` through `document-model.ts`, so a class name changed in the compiler must be changed there too.
- Templates live in `templates.ts`, `templates-publishers.ts` and `templates-universities.ts`. University and publisher templates must name a source. `src/test/latex-real.test.ts` typesets all of them and is skipped where TeX Live is not installed.
- Spelling runs in a web worker with Hunspell as WebAssembly (`src/services/spell.worker.ts`); no text leaves the browser. `spell-text.ts` finds the words of a LaTeX source with their positions, `spell-rules.ts` adds German compounds, `spell-marks.ts` shows the marks. The dictionaries are unchanged files of the `dictionary-*` packages, each in a chunk of its own (needs `worker.format: "es"`); the German one is GPL, so keep it separate from the app's code and its notice in `public/lizenzen.txt`.
- GitHub and GitLab are called straight from the browser with the visitor's token (`src/services/git-remote.ts`); tokens stay in localStorage, never in project data. `git-sync.ts` compares project, branch and the state of the last sync by git's own blob hashes and merges by lines; `useGit.ts` changes the project first and commits second, so a failed upload loses nothing. The connection is stored per project (`local` or the cloud project's id); whatever replaces the local project must clear the `local` one, as `applyProject` does.
