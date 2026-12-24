"""Run with: python3 -m unittest -v test_server (needs TeX Live and bubblewrap, not root rights)."""

import base64
import json
import os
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
                return answer.status, answer.read()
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

    def test_document_cannot_start_programs_or_use_the_network(self):
        log = self.log(document("\\immediate\\write18{touch started}\\IfFileExists{started}{\\typeout{RAN}}{}"))
        self.assertNotIn("RAN", log)
        # Even a program that did start would find no network.
        probe = "import socket;socket.create_connection(('1.1.1.1',53),3)"
        import subprocess

        with tempfile.TemporaryDirectory() as folder:
            run = subprocess.run(
                server.sandbox(folder, ["python3", "-c", probe]), capture_output=True, text=True
            )
        self.assertIn("unreachable", run.stderr)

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
