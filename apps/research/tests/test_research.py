import hashlib
import tempfile
import threading
import unittest
from datetime import UTC, datetime, timedelta
from unittest.mock import patch

import sources as s
from archive import Archive, local_day
from server import Worker, create_app, owner_key

NOW = datetime(2027, 1, 2, 17, tzinfo=UTC)
PAPER, TRACE = s.catalog(2027)[:2]
VERSION = "2612.12345v1"
PDF = b"%PDF-1.6\narchival test\n%%EOF"
HDR = {"X-Research": "1"}


def atom(entries, total=None, start=0):
    return f"""<feed xmlns="http://www.w3.org/2005/Atom"><totalResults>{len(entries) if total is None else total}</totalResults>
        <startIndex>{start}</startIndex>{"".join(entries)}</feed>""".encode()


def paper(ref=VERSION, when=NOW, comment="", title="AI agent payments"):
    return f"""<entry><id>https://arxiv.org/abs/{ref}</id><title>{title}</title>
        <author><name>Test Author</name></author><updated>{when.isoformat()}</updated>
        <comment>{comment}</comment><summary>Test summary</summary></entry>"""


class ArchiveTest(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.store = Archive(d.name)
        self.catalog = patch("sources.catalog", return_value=[PAPER]).start()
        self.fetch = patch("sources.fetch").start()
        self.addCleanup(patch.stopall)

    def query(self, sql):
        with self.store.db() as db:
            return [tuple(x) for x in db.execute(sql)]

    def test_pagination_overlap_late_index_and_version_history(self):
        # The second source page contains an older record. A future record must wait.
        self.fetch.side_effect = [
            atom([paper(VERSION, NOW + timedelta(days=1))], 2),
            atom([paper("2612.12344v1", NOW - timedelta(days=8))], 2, 1),
        ]
        self.store.update("manual", NOW)
        self.assertEqual(self.query("select * from entries"), [])
        self.assertEqual(self.fetch.call_args.kwargs["params"]["start"], 1)
        self.fetch.side_effect = [atom([paper()]), PDF]
        self.store.update("manual", NOW + timedelta(hours=1))
        file = self.store.path(hashlib.sha256(PDF).hexdigest())
        self.assertEqual(file.read_bytes(), PDF)
        stamp = file.stat().st_mtime_ns
        self.store = Archive(self.store.home)
        self.fetch.side_effect = [atom([paper()])]
        self.store.update("manual", NOW + timedelta(hours=2))
        self.assertEqual(file.stat().st_mtime_ns, stamp)
        self.assertEqual(
            self.query("select added,changed,saved,errors from runs where id=3"), [(0, 0, 0, 0)]
        )
        self.fetch.side_effect = [
            atom([paper(VERSION[:-1] + "2", NOW + timedelta(hours=3))]),
            PDF.replace(b"test", b"v2"),
        ]
        self.store.update("manual", NOW + timedelta(hours=4))
        self.assertEqual(self.query("select count(distinct digest) from entries"), [(2,)])
        self.assertEqual(file.read_bytes(), PDF)

    def test_retry_after_bad_file_and_lost_disk_file(self):
        self.fetch.side_effect = [atom([paper()]), b"<html>Access denied</html>"]
        self.store.update("manual", NOW)
        self.assertEqual(self.query("select digest,issue from entries"), [(None, "ValueError")])
        self.assertFalse(list(self.store.files.iterdir()))
        self.fetch.side_effect = [atom([]), PDF]
        self.store.update("manual", NOW + timedelta(days=10))
        self.assertEqual(self.query("select touched,issue from entries"), [(2, None)])
        file = next(self.store.files.iterdir())
        file.unlink()
        self.fetch.side_effect = [atom([]), PDF]
        self.store.update("manual", NOW + timedelta(days=11))
        self.assertEqual(file.read_bytes(), PDF)

    def test_partial_source_failure_and_checkpoint(self):
        self.catalog.return_value = [PAPER, TRACE]
        self.fetch.side_effect = [atom([]), atom([])]
        self.store.update("manual", NOW)
        self.fetch.side_effect = [
            atom([paper()], 2),
            TimeoutError(),
            atom([paper("2612.11111v1", title="Cognitive offloading")]),
            PDF,
        ]
        self.store.update("manual", NOW + timedelta(days=9))
        self.assertEqual(
            self.query("select checked,error from feeds where key='ax-agent'"),
            [(NOW.isoformat(), "TimeoutError")],
        )
        self.assertEqual(self.query("select topic from entries"), [("trace",)])
        self.fetch.side_effect = [atom([paper(when=NOW + timedelta(hours=1))]), atom([]), PDF]
        self.store.update("manual", NOW + timedelta(days=10))
        self.assertEqual(self.query("select count(*) from entries"), [(2,)])
        self.assertEqual(self.query("select error from feeds"), [(None,), (None,)])

    def test_retraction_and_false_match(self):
        self.fetch.side_effect = [
            atom([paper(comment="The authors have withdrawn this manuscript")])
        ]
        self.store.update("manual", NOW)
        self.assertEqual(self.query("select pdf,digest from entries"), [("", None)])
        self.assertEqual(self.fetch.call_count, 1)
        self.assertFalse(
            s.RULES[s.TRACE].search("Learning transferable representations of aircraft")
        )
        self.assertTrue(s.RULES[s.TRACE].search("AI tutoring and critical thinking"))
        self.assertTrue(s.RULES[s.AGENT].search("Delegated authorization for autonomous agents"))

    def test_lab_edit_and_new_announcements(self):
        self.catalog.return_value = [s.Source("tum", "TUM", s.TRACE, "https://www.edu.sot.tum.de/")]

        def news(text):
            return f'<div id="content"><h2>2026</h2><div class="frame c-card" id="a"><h3>AI tutoring</h3><p>{text}</p></div></div>'.encode()

        self.fetch.side_effect = [
            news("First"),
            news("First"),
            news("Revised"),
            b"Unexpected layout",
        ]
        for d in range(4):
            self.store.update("manual", NOW + timedelta(days=d))
        self.assertEqual(
            self.query("select added,changed,errors from runs order by id"),
            [(1, 0, 0), (0, 0, 0), (0, 1, 0), (0, 0, 1)],
        )
        self.assertEqual(
            self.query("select detail,created,touched from entries"), [("Revised", 1, 3)]
        )

    def test_epfl_refreshes_missing_pdf_without_redownloading_metadata(self):
        url = "https://infoscience.epfl.ch/items/" + "a" * 36
        pdf = "https://infoscience.epfl.ch/bitstreams/" + "b" * 36 + "/download"
        tag = '<meta name="citation_title" content="AI education">'
        self.fetch.side_effect = [
            tag.encode(),
            (tag + f'<meta name="citation_pdf_url" content="{pdf}">').encode(),
        ]
        for d in [0, 1, 7, 9]:
            e = s.Entry("Lab", url)
            self.store.resolve(e, NOW + timedelta(days=d))
            self.assertEqual(e.pdf, "" if d < 7 else pdf)
        self.assertEqual(self.fetch.call_count, 2)

    def test_daily_run_berlin_summer_and_winter(self):
        self.assertTrue(self.store.due(NOW, 18))
        self.catalog.return_value = []
        self.store.update(local_day(NOW, 18), NOW)
        self.assertFalse(Archive(self.store.home).due(NOW + timedelta(hours=23), 18))
        self.assertTrue(self.store.due(NOW + timedelta(days=1), 18))
        self.assertEqual(local_day(datetime(2027, 7, 1, 15, 59, tzinfo=UTC), 18), "2027-06-30")
        self.assertEqual(local_day(datetime(2027, 7, 1, 16, tzinfo=UTC), 18), "2027-07-01")

    def test_reader_owner_access_and_concurrent_requests(self):
        self.fetch.side_effect = [atom([paper()]), PDF]
        self.store.update("manual", NOW)
        worker = Worker(self.store, 18)
        app = create_app(worker, "a-private-password")
        client = app.test_client()
        for lang, label in [("cn", "立即更新"), ("de", "Aktualisieren"), ("en", "Update now")]:
            page = client.get("/research/?lang=" + lang).text
            self.assertIn(label, page)
            self.assertNotIn("built-in", page)
            self.assertNotIn("a-private-password", page)
        self.assertEqual(client.get("/research/file/1").status_code, 401)
        self.assertEqual(client.post("/research/update", json={}).status_code, 403)
        self.assertEqual(client.post("/research/update", json={}, headers=HDR).status_code, 401)
        self.assertEqual(
            client.post("/research/login", json={"password": "wrong"}, headers=HDR).status_code, 401
        )
        self.assertEqual(
            client.post(
                "/research/login", json={"password": "a-private-password"}, headers=HDR
            ).status_code,
            200,
        )
        with client.get("/research/file/1") as response:
            self.assertEqual(response.data, PDF)
        self.assertEqual(client.get("/research/file/88").status_code, 404)
        gate = threading.Event()
        with patch.object(self.store, "update", side_effect=lambda mode: gate.wait(3)):
            try:
                self.assertEqual(
                    client.post("/research/update", json={}, headers=HDR).status_code, 202
                )
                self.assertEqual(
                    client.post("/research/update", json={}, headers=HDR).status_code, 409
                )
            finally:
                gate.set()
            self.assertTrue(worker.lock.acquire(timeout=3))
            worker.lock.release()
        client.post("/research/logout", json={}, headers=HDR)
        self.assertEqual(client.get("/research/file/1").status_code, 401)

    def test_persistent_owner_key(self):
        with patch.dict("os.environ", {"RESEARCH_PASSWORD": ""}):
            key = owner_key(self.store)
            self.assertTrue(len(key) > 20)
            self.assertEqual(key, owner_key(Archive(self.store.home)))


class TransportTest(unittest.TestCase):
    def test_download_hosts_and_redirects(self):
        with patch("sources.requests.get") as get:
            with self.assertRaises(ValueError):
                s.fetch("https://example.org/file", pdf=True)
            get.assert_not_called()
            response = get.return_value.__enter__.return_value
            response.is_redirect = True
            response.url = "https://www.medien.ifi.lmu.de/foo.pdf"
            response.headers = {"Location": "https://example.org/file"}
            with self.assertRaises(ValueError):
                s.fetch(response.url, pdf=True)
            self.assertEqual(get.call_count, 1)


if __name__ == "__main__":
    unittest.main()
