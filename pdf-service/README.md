# PDF service

Scriptandria's own LaTeX server. It takes a project, typesets it and sends the PDF back. It is
built for a small server that does nothing else, such as an OVHcloud VPS-1 (2 cores, 4 GB of
memory, 40 GB of disk).

**The studio does not use it yet.** Until the server runs, PDFs still come from
latex.ytotech.com.

## Set it up

1. **Buy the server.** Choose Ubuntu 26.04 and a location in the EU, such as Germany or France.
2. **Give it a name.** At the provider of your domain, add an A record such as
   `pdf.your-domain.eu` with the server's IPv4 address. HTTPS needs a name.
3. **Install.** OVHcloud sends the address and the first password by email.

   ```sh
   ssh ubuntu@SERVER-ADDRESS
   git clone --depth 1 https://github.com/momoaws/latexmo5
   sudo latexmo5/pdf-service/install.sh pdf.your-domain.eu
   ```

   The script ends with "All done" after it has made a test PDF through the public address.
   Running it again is safe, and after a `git pull` it brings the server up to date.

4. **Switch the studio over**, see below.

## Switch the studio over

- `src/services/pdf.ts`: `PDF_SERVICE` gets the new name and address
  (`https://pdf.your-domain.eu/builds/sync`).
- `location: "eu"` only when the server stands in the EU and the data processing agreement with
  the hosting company is in place. The consent dialog and the privacy page then promise it.
- `src/services/privacy.ts`: name the hosting company, and say that projects are kept in memory
  only and deleted after each PDF.
- `CONSENT_KEY` in `pdf.ts` gets a new name: visitors agreed to the old service, not to this one.
- `artifact/blocked.ts`: the new address.

## What protects the server

LaTeX is a programming language, so every document is treated as a stranger's program.

- Each document runs in its own [bubblewrap](https://github.com/containers/bubblewrap) sandbox:
  no network, no view of the server's files or of other documents, no administrator rights.
- LaTeX may start only the few helpers TeX Live itself trusts, for example to convert EPS figures.
- Limits: 2 minutes, 2 GB of memory per process and 200 MB of files per document, 50 MB per
  upload. Two documents run at a time and six wait. One visitor may make 20 PDFs in a row, then
  one more every 10 seconds.
- Projects are kept in memory only and deleted after each PDF. The log holds the result and the
  duration, no addresses, names or contents.
- The firewall lets in SSH and the web only. Security updates install themselves, with a restart
  at 4 at night when one is needed.

A sandbox lowers the risk but shares the system kernel with the server. So keep nothing else on
this server: no keys, no database, no other site.

## Look after it

| Question              | Command                                                |
| --------------------- | ------------------------------------------------------ |
| Is it running?        | `systemctl status latex-pdf caddy`                     |
| What happened lately? | `journalctl -u latex-pdf -n 50`                        |
| Is it reachable?      | open `https://pdf.your-domain.eu/health`, it says `ok` |

Other addresses of the studio go into `ORIGINS`, for example
`sudo ORIGINS="https://latexmo5.lovable.app https://studio.eu" ./install.sh pdf.your-domain.eu`.
All further limits stand at the top of `server.py` and can be set in `/etc/latex-pdf.env`; the
installer writes that file anew.

## Test it

`python3 -m unittest -v test_server` needs TeX Live and bubblewrap and must not run as root.
