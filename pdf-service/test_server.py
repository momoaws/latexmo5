"""Run with: python3 -m unittest -v test_server (needs what install.sh installs, not root rights)."""

import base64
import gzip
import json
import os
import re
import subprocess
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path

JOBS = tempfile.mkdtemp(prefix="latex-pdf-test-")
ORIGIN = "https://studio.example"
os.environ.update(JOBS_DIR=JOBS, ORIGINS=ORIGIN, TIME_LIMIT="25", FOLDER_LIMIT_MB="40", BURST="5")

import server  # noqa: E402

PNG = (
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
)


def document(body: str, preamble: str = "") -> str:
    return f"\\documentclass{{article}}{preamble}\\begin{{document}}{body}\\end{{document}}"


class Service(unittest.TestCase):
    visitors = 0

    @classmethod
    def setUpClass(cls):
        cls.http = server.Server(("127.0.0.1", 0), server.Handler)
        cls.address = f"http://127.0.0.1:{cls.http.server_address[1]}"
        threading.Thread(target=cls.http.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.http.shutdown()
        cls.http.server_close()

    def tearDown(self):
        self.assertEqual(os.listdir(JOBS), [], "every folder is deleted")

    def send(self, main, compiler="pdflatex", files=(), visitor=None, origin=ORIGIN, **more):
        Service.visitors += 1
        resources = [{"main": True, "content": main}, *files]
        request = urllib.request.Request(
            f"{self.address}/builds/sync",
            json.dumps({"compiler": compiler, "resources": resources, **more}).encode(),
            {
                "Content-Type": "application/json",
                "Origin": origin,
                "X-Forwarded-For": visitor or f"10.0.0.{Service.visitors}",
            },
        )
        try:
            with urllib.request.urlopen(request, timeout=120) as answer:
                body = answer.read()
                bundle = "json" in answer.headers["Content-Type"]
                return answer.status, json.loads(body) if bundle else body
        except urllib.error.HTTPError as answer:
            return answer.code, json.loads(answer.read())

    def log(self, main, **options):
        """The log of a document that ends without a PDF."""
        status, answer = self.send(main, **options)
        self.assertEqual(status, 400, answer if status != 200 else "a PDF")
        return answer["log_files"]["__main_document__.log"].replace("\n", "")

    def test_every_compiler(self):
        for compiler, package in (
            ("pdflatex", ""),
            ("xelatex", "\\usepackage{fontspec}\\setmainfont{DejaVu Serif}"),
            ("lualatex", "\\usepackage{fontspec}\\setmainfont{DejaVu Serif}"),
        ):
            with self.subTest(compiler):
                status, pdf = self.send(document("Grüße", package), compiler)
                self.assertEqual((status, pdf[:5]), (200, b"%PDF-"))

    def test_project_with_folders_image_and_biber(self):
        main = document(
            "\\input{parts/one}\\includegraphics{img/dot.png}\\printbibliography",
            "\\usepackage{graphicx}\\usepackage[backend=biber]{biblatex}\\addbibresource{r.bib}"
        )
        files = [
            {"path": "parts/one.tex", "content": "Text \\cite{a}"},
            {"path": "img/dot.png", "file": PNG},
            {"path": "r.bib", "content": "@book{a,title={T},author={A, B},year={2020}}"},
        ]
        status, pdf = self.send(main, files=files)
        self.assertEqual((status, pdf[:5]), (200, b"%PDF-"))
        # Without the bibliography biber would have failed and the page would be shorter.
        _, empty = self.send(main, files=[*files[:2], {"path": "r.bib", "content": ""}])
        self.assertGreater(len(pdf), len(empty) + 500)

    def test_pdf_in_spite_of_an_error_and_log_without_a_pdf(self):
        status, pdf = self.send(document("A \\nosuchcommand B"))
        self.assertEqual((status, pdf[:5]), (200, b"%PDF-"))
        self.assertIn("No pages of output", self.log(document("")))

    def test_stop_at_the_first_error(self):
        halt = {"options": {"compiler": {"halt_on_error": True}}}
        self.assertEqual(self.send(document("Fine"), **halt)[0], 200)
        log = self.log(document("A \\first B \\second"), **halt)
        self.assertIn("first", log)
        self.assertEqual(log.count("Undefined control sequence"), 1)

    def test_document_cannot_read_the_server(self):
        secret = Path(tempfile.gettempdir(), "latex-pdf-secret.txt")
        secret.write_text("TOPSECRET")
        self.addCleanup(secret.unlink)
        for path in (str(secret), "/etc/passwd", "/etc/hostname", str(Path(server.__file__))):
            code = (
                f"\\directlua{{local f=io.open('{path}'); "
                "texio.write_nl(f and 'OPENED' or 'CLOSED')}"
            )
            self.assertNotIn("OPENED", self.log(document(code), compiler="lualatex"))

    def inside(self, *command, **more):
        """Runs a program of our own in the sandbox."""
        with tempfile.TemporaryDirectory() as folder, tempfile.TemporaryFile() as rules:
            rules.write(server.FILTER)
            rules.seek(0)
            return subprocess.run(
                server.sandbox(folder, list(command), rules.fileno(), **more),
                capture_output=True,
                text=True,
                pass_fds=[rules.fileno()],
            )

    def test_programs_a_document_starts_stay_in_the_sandbox(self):
        code = "\\immediate\\write18{ls -a / /home /opt /root /tmp /run > seen.txt 2>&1}"
        status, _ = self.send(document(code + "\\input{|\"echo ran\"}"))
        self.assertEqual(status, 200)
        seen = self.inside("ls", "/").stdout.split()
        self.assertEqual(
            [name for name in seen if name not in ("bin", "lib", "lib64", "sbin", "usr", "tmp", "dev")],
            ["etc", "fonts", "proc", "var", "work"],
        )
        self.assertNotIn(str(os.getpid()), self.inside("ls", "/proc").stdout.split())
        self.assertIn("Read-only", self.inside("touch", "/usr/x").stderr)

        def python(code):
            return self.inside("python3", "-c", code).stderr

        self.assertIn("unreachable", python("import socket;socket.create_connection(('1.1.1.1',53),3)"))
        # Doors to the system kernel that have often been used for break-outs.
        self.assertIn("not permitted", python("import os;os.unshare(os.CLONE_NEWUSER)"))
        self.assertIn("not permitted", python("import socket;socket.socket(16,3,0)"))
        self.assertIn("not permitted", python("import socket;socket.socket(38,5,0)"))
        call = "import ctypes,os;c=ctypes.CDLL(None,use_errno=True);r=c.syscall(%d,0,0,0,0,0);e=ctypes.get_errno();raise SystemExit(os.strerror(e))"
        for number in (321, 298, 425, 250, 101, 165, 323):
            with self.subTest(system_call=number):
                self.assertIn("not permitted", python(call % number))

    def test_packages_that_start_programs(self):
        drawing = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><circle cx="20" cy="20" r="9"/></svg>'
        cases = {
            "minted": document(
                "\n\\begin{minted}{python}\nprint(1)\n\\end{minted}\n", "\\usepackage{minted}"
            ),
            "svg": document("\\includesvg{a}", "\\usepackage{svg}"),
            "externalize": document(
                "\\begin{tikzpicture}\\draw (0,0)--(1,1);\\end{tikzpicture}",
                "\\usepackage{tikz}\\usetikzlibrary{external}\\tikzexternalize",
            ),
        }
        for name, main in cases.items():
            with self.subTest(name):
                status, answer = self.send(
                    main, files=[{"path": "a.svg", "content": drawing}], options={"result": "bundle"}
                )
                self.assertEqual(status, 200)
                self.assertNotRegex(answer["log"], r"(?m)^! ")

    def test_knitr(self):
        main = "\\documentclass{article}\n\\begin{document}\n<<a, echo=FALSE>>=\nx <- 6 * 7\nplot(1:3)\n@\nThe answer is \\Sexpr{x}.\n\nLast words\n\\end{document}\n"
        status, answer = self.send(main, options={"result": "bundle"})
        self.assertEqual(status, 200)
        tex, lines = answer["knitr"]["tex"].split("\n"), answer["knitr"]["lines"]
        self.assertIn("The answer is 42.", tex)
        source = main.split("\n")
        for words in ("The answer", "Last words", "\\end{document}"):
            made = next(i for i, line in enumerate(tex) if words in line)
            self.assertIn(words, source[lines[made] - 1])
        broken = main.replace("6 * 7", "nothing_there")
        log = self.log(broken)
        self.assertTrue(log.startswith("! knitr: Error"), log)
        self.assertIn("object 'x' not found", log)

    def test_bundle_has_record_and_log(self):
        status, answer = self.send(document("Text"), options={"result": "bundle"})
        self.assertEqual(status, 200)
        self.assertTrue(base64.b64decode(answer["pdf"]).startswith(b"%PDF-"))
        self.assertIn(b"__main_document__.tex", gzip.decompress(base64.b64decode(answer["synctex"])))
        self.assertIn("Output written", answer["log"])

    def test_second_run_uses_what_the_first_made(self):
        server.cache.kept.clear()
        main = document(
            "\\tableofcontents\\section{A}\\cite{a} \\printbibliography",
            "\\usepackage[backend=biber]{biblatex}\\addbibresource{r.bib}",
        )
        book = "@book{a,title={%s},author={A, B},year={2020}}"
        options = {"cache": "a" * 32, "result": "bundle"}

        def timed(text, title, **more):
            started = time.monotonic()
            status, answer = self.send(
                text, files=[{"path": "r.bib", "content": book % title}], options={**options, **more}
            )
            self.assertEqual(status, 200)
            return time.monotonic() - started, answer

        first, _ = timed(main, "Old")
        again, same = timed(main, "Old")
        self.assertLess(again, first * 0.7)
        self.assertTrue(same["synctex"])
        _, changed = timed(main.replace("{A}", "{A}\\newpage"), "New")
        self.assertIn(b"New", next(iter(server.cache.kept.values()))[2]["__main_document__.bbl"])
        self.assertIn("2 pages", changed["log"])
        self.assertNotIn("a" * 32, server.cache.kept)
        # Another secret and another way to typeset find nothing.
        self.assertEqual(len(server.cache.kept), 1)
        timed(main, "Old", cache="b" * 32)
        self.assertEqual(len(server.cache.kept), 2)
        # A run with an error leaves nothing behind.
        self.send(document("\\nosuchcommand"), options=options)
        self.assertEqual(len(server.cache.kept), 1)

    def test_cache_forgets(self):
        cache = server.Cache()
        cache.keep("a", {"x": b"1"})
        cache.keep("big", {"x": bytes(server.CACHE_PROJECT + 1)})
        self.assertEqual(list(cache.kept), ["a"])
        cache.kept["a"] = (time.monotonic() - server.CACHE_SECONDS - 1, 1, {})
        self.assertEqual(cache.take("a"), {})
        for n in range(20):
            cache.keep(str(n), {"x": bytes(server.CACHE_PROJECT - 1000)})
        self.assertLessEqual(sum(e[1] for e in cache.kept.values()), server.CACHE_LIMIT)
        self.assertIn("19", cache.kept)

    def test_links_never_reach_the_cache(self):
        with tempfile.TemporaryDirectory() as folder:
            os.symlink("/etc/passwd", f"{folder}/a.aux")
            os.symlink("/etc", f"{folder}/_minted")
            os.mkfifo(f"{folder}/b.toc")
            Path(folder, "c.aux").write_text("x")
            task = server.Task("pdflatex", {})
            self.assertEqual(server.collect(folder, task), {"c.aux": b"x"})

    def test_latexdiff(self):
        before = [
            {"main": True, "content": document("\\input{one}")},
            {"path": "one.tex", "content": "The cat sleeps today."},
        ]
        status, answer = self.send(
            document("\\input{one}"),
            files=[{"path": "one.tex", "content": "The dog sleeps today."}],
            options={"before": before, "result": "bundle"},
        )
        self.assertEqual(status, 200)
        self.assertNotRegex(answer["log"], r"(?m)^! ")
        with tempfile.NamedTemporaryFile(suffix=".pdf") as file:
            file.write(base64.b64decode(answer["pdf"]))
            file.flush()
            text = subprocess.run(["pdftotext", file.name, "-"], capture_output=True, text=True).stdout
        self.assertRegex(text, r"The cat[\s:]*dog sleeps today")
        # Two states with R code are both worked out first.
        chunk = "\\documentclass{article}\n\\begin{document}\n<<>>=\nx <- %d\n@\nIt is \\Sexpr{x}.\n\\end{document}"
        options = {"before": [{"main": True, "content": chunk % 1}], "result": "bundle"}
        self.assertEqual(self.send(chunk % 2, options=options)[0], 200)

    def test_texlive_versions(self):
        with urllib.request.urlopen(f"{self.address}/info") as answer:
            info = json.loads(answer.read())
        self.assertIn(info["default"], info["texlive"])
        for year in info["texlive"]:
            for compiler in server.COMPILERS:
                with self.subTest(year=year, compiler=compiler):
                    options = {"texlive": year, "result": "bundle"}
                    status, answer = self.send(document("Text"), compiler, options=options)
                    self.assertEqual(status, 200)
                    self.assertIn(f"TeX Live {year}", re.sub(r"\n", "", answer["log"]))
        for year in ("1999", "../..", ["2024"]):
            self.assertEqual(self.send("x", options={"texlive": year})[0], 400)

    def test_result_that_is_a_link_is_not_followed(self):
        with tempfile.TemporaryDirectory() as folder:
            os.symlink("/etc/passwd", f"{folder}/a.pdf")
            os.mkfifo(f"{folder}/b.pdf")
            self.assertIsNone(server.read_result(folder, "a.pdf", 10**6))
            self.assertIsNone(server.read_result(folder, "b.pdf", 10**6))

    def test_endless_document_is_stopped(self):
        started = time.monotonic()
        status, answer = self.send(document("\\def\\x{\\x}\\x"))
        self.assertEqual((status, answer["error"]), (504, "time_limit"))
        self.assertLess(time.monotonic() - started, 40)

    def test_document_that_fills_the_disk_is_stopped(self):
        code = "\\newwrite\\f\\immediate\\openout\\f=big.txt \\def\\x{\\immediate\\write\\f{%s}\\x}\\x" % ("a" * 900)
        status, answer = self.send(document(code))
        self.assertEqual(status, 413 if answer["error"] == "too_much_output" else 400)

    def test_document_that_eats_memory_is_stopped(self):
        code = "\\directlua{local t={} while true do t[\\csstring\\#t+1]=string.rep('x',1e7)..\\csstring\\#t end}"
        status, _ = self.send(document(code), "lualatex")
        self.assertNotEqual(status, 200)
        self.assertEqual(self.send(document("Still here"))[0], 200)

    def test_bad_requests(self):
        for path in ("../x.tex", "/etc/x", "a//b", "a/../b", "", "a\\b", "a\nb"):
            with self.subTest(path):
                status, answer = self.send("x", files=[{"path": path, "content": "x"}])
                self.assertEqual((status, answer["error"]), (400, "invalid_path"))
        clash = [{"path": "a", "content": "x"}, {"path": "a/b", "content": "x"}]
        self.assertEqual(self.send("x", files=clash)[1]["error"], "invalid_path")
        self.assertEqual(self.send("x", compiler="bash")[1]["error"], "invalid_request")
        self.assertEqual(self.send("x", files=[{"path": "a", "file": "%"}])[1]["error"], "invalid_request")
        self.assertEqual(self.send("x", files=[{"path": "__before__/a", "content": ""}])[0], 400)
        self.assertEqual(self.send("x", options={"cache": "short"})[1]["error"], "invalid_request")
        self.assertEqual(self.send("x", origin="https://other.example")[0], 403)

    def test_limits_per_visitor(self):
        answers = [self.send("x", compiler="bash", visitor="9.9.9.9")[0] for _ in range(6)]
        self.assertEqual(answers, [400] * 5 + [429])
        # An invented first address does not help.
        self.assertEqual(self.send("x", compiler="bash", visitor="1.2.3.4, 9.9.9.9")[0], 429)
        self.assertEqual(server.visitor_of("2001:db8:1:2:3::1"), server.visitor_of("2001:db8:1:2::9"))

    def test_more_documents_than_places(self):
        results = []
        slow = document("\\def\\x{\\x}\\x")
        jobs = [
            threading.Thread(target=lambda: results.append(self.send(slow)[0]))
            for _ in range(server.ADMITTED + 2)
        ]
        limit, server.TIME_LIMIT = server.TIME_LIMIT, 3
        try:
            for job in jobs:
                job.start()
            for job in jobs:
                job.join()
        finally:
            server.TIME_LIMIT = limit
        self.assertEqual(sorted(results), [503] * 2 + [504] * server.ADMITTED)

    def test_cancelling_frees_the_place(self):
        import socket

        body = json.dumps(
            {"compiler": "pdflatex", "resources": [{"main": True, "content": document("\\def\\x{\\x}\\x")}]}
        )
        with socket.create_connection(self.http.server_address) as connection:
            connection.sendall(
                f"POST /builds/sync HTTP/1.1\r\nHost: x\r\nOrigin: {ORIGIN}\r\n"
                f"Content-Length: {len(body)}\r\n\r\n{body}".encode()
            )
            time.sleep(2)
            self.assertEqual(len(os.listdir(JOBS)), 1)
        time.sleep(2)
        self.assertEqual(os.listdir(JOBS), [])


if __name__ == "__main__":
    unittest.main()
