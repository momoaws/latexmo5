# PDF service

Scriptandria's own LaTeX server. It takes a project, typesets it and sends the PDF back. It is
built for a small server that does nothing else: 2 cores, 4 GB of memory and 40 GB of disk are
enough. The plan is an Essential 4 at Prepaid-Hoster in Offenbach.

Beyond what the outside service does, it offers:

- **A fixed TeX Live version per project**, see "More TeX Live versions".
- **Faster repeated runs.** Intermediate files of the last good run are used again.
- **Packages that start programs** (shell escape): minted, svg, TikZ `external`, EPS figures, and
  knitr with R code (`<<…>>=`) in the main .tex file. Only R packages installed on the server work.
- **A comparison of two states as a PDF**, made by latexdiff.

**The studio does not use it yet.** Until the server runs, PDFs still come from
latex.ytotech.com.

## Set it up

1. **Buy the server.** Choose Ubuntu 24.04 or 26.04 and a location in the EU. At Prepaid-Hoster
   the server is locked when the credit runs out, and deleted in the night to the seventh day
   after that ([their rules](https://support.prepaid-hoster.de/faq/de/buchhaltung/wie-kuendige-ich-meinen-server.html)).
   Nothing would be lost but the setup, which this script repeats.
2. **Give it a name.** Where the domain was bought, add an A record: name `pdf`, value the
   server's IPv4 address. Add no AAAA record unless the server's IPv6 address works too. HTTPS
   needs the name.
3. **Install.** The hosting company sends the address and the first password. `passwd` replaces
   that password with one of your own, long and used nowhere else.

   ```sh
   ssh root@SERVER-ADDRESS
   passwd
   apt update && apt install -y git
   git clone --depth 1 https://github.com/momoaws/latexmo5
   ./latexmo5/pdf-service/install.sh pdf.scriptandria.com
   ```

   Without a root login, sign in with the name you were given and put `sudo` before `apt` and
   the script.

   The script ends with "All done" after it has made a test PDF through the public address.
   Running it again is safe, and after a `git pull` it brings the server up to date.

4. **Switch the studio over**, see below.

### More TeX Live versions

Without further settings the server has the one version its Ubuntu brings (24.04: TeX Live 2023).
`TEX_YEARS` adds others, with 50 GB of disk about five:

```sh
TEX_YEARS="2026 2024" ./latexmo5/pdf-service/install.sh pdf.scriptandria.com
```

Each takes about 5 GB and a long download, and stays as it is from then on. They lie in
`/opt/texlive`; to remove one, delete its folder and restart `latex-pdf`.

## Switch the studio over

- `src/services/pdf.ts`: `PDF_SERVICE` gets the new name and address
  (`https://pdf.scriptandria.com/builds/sync`), and `own: true`. Only then does the studio show the
  TeX Live version, "Ohne Zwischendateien neu erstellen" and the comparison as PDF. The privacy
  page then explains what the server keeps.
- `location: "eu"` only when the server stands in the EU and the data processing agreement with
  the hosting company is in place. The consent dialog and the privacy page then promise it.
- `src/services/privacy.ts`: name the hosting company. `PdfDialogs.tsx`, `PreviewPane.tsx` and
  `ExportPanel.tsx` still speak of an outside service.
- EPS figures: `AGENTS.md` and the studio say they do not work. On this server they do.
- `CONSENT_KEY` in `pdf.ts` gets a new name: visitors agreed to the old service, not to this one.
- `artifact/blocked.ts`: the new address.
- `REQUEST_LIMIT` in `src/services/pdf-images.ts`, if that file is there: it makes large pictures
  smaller for the outside service. It can rise to just under this server's `UPLOAD_LIMIT_MB` (50).

## What protects the server

LaTeX is a programming language, so every document is treated as a stranger's program.

- Each document runs in its own [bubblewrap](https://github.com/containers/bubblewrap) sandbox:
  no network, no view of the server's files or of other documents, no administrator rights.
- LaTeX may start any program inside that sandbox, because minted, svg and knitr need it. A
  filter (seccomp) refuses system calls that no such program needs and attacks often use.
- Limits per document: 4 minutes, 1.4 GB of memory, 200 processes and 200 MB of files; 50 MB per
  upload. A document that needs more is ended, the others go on. Two documents run at a time and six wait. One visitor may make 20 PDFs in a row, then
  one more every 10 seconds.
- Projects are kept in memory only and deleted after each PDF. Intermediate files, which contain
  text of the document too, stay in memory for about 30 minutes. They belong to a random secret that
  only the studio tab knows, so no other visitor's run can use them. The log holds the result and the
  duration, no addresses, names or contents.
- The firewall lets in SSH and the web only. Security updates install themselves, with a restart
  at 4 at night when one is needed.

A sandbox lowers the risk but shares the system kernel with the server. So keep nothing else on
this server: no keys, no database, no other site.

## Look after it

| Question              | Command                                                  |
| --------------------- | -------------------------------------------------------- |
| Is it running?        | `systemctl status latex-pdf caddy`                       |
| What happened lately? | `journalctl -u latex-pdf -n 50`                          |
| Is it reachable?      | open `https://pdf.scriptandria.com/health`, it says `ok` |
| Which TeX Live?       | open `https://pdf.scriptandria.com/info`                 |

Other addresses of the studio go into `ORIGINS`, for example
`sudo ORIGINS="https://latexmo5.lovable.app https://scriptandria.com" ./install.sh pdf.scriptandria.com`.
All further limits stand at the top of `server.py` and can be set in `/etc/latex-pdf.env`; the
installer writes that file anew.

## Test it

`python3 -m unittest -v test_server` needs the programs `install.sh` installs and must not run as
root. Tests for a second TeX Live version run only where one is installed.
