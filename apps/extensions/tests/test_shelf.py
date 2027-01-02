"""Run with python -m unittest discover -s tests, without a network or model."""

import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from zipfile import ZipFile

import jobs
import reader
import sources
from server import create_app, owner_key

HEADERS = {"X-Study-Shelf": "1"}
SRT = """1
00:00:00,100 --> 00:00:02,200
A first line

2
01:02:09,000 --> 01:02:11,500
第二句
继续
"""


class ServiceTests(unittest.TestCase):
    def setUp(self):
        data = tempfile.TemporaryDirectory()
        self.addCleanup(data.cleanup)
        self.root = Path(data.name)
        self.app = create_app(self.root, "only me", secure=False, worker=False)
        self.client = self.app.test_client()
        self.assertEqual(self.post("/api/login", password="only me").status_code, 200)

    def post(self, path, **data):
        return self.client.post(path, data=data, headers=HEADERS)

    def add(self, **data):
        response = self.post("/api/items", **data)
        self.assertEqual(response.status_code, 201, response.data)
        return "/api/items/" + response.json["id"]

    def test_auth_and_origin(self):
        other = self.app.test_client()
        self.assertEqual(other.get("/api/items").status_code, 401)
        self.assertEqual(
            self.client.post("/api/items", data={"url": "https://example.org"}).status_code, 403
        )
        forged = dict(HEADERS, Origin="https://other.invalid")
        self.assertEqual(self.client.post("/api/items", headers=forged).status_code, 403)
        self.assertEqual(self.post("/api/logout").status_code, 200)
        self.assertEqual(self.client.get("/api/items").status_code, 401)
        self.assertEqual(self.post("/api/login", password="oops").status_code, 401)
        disabled = create_app(self.root, "", worker=False).test_client()
        self.assertEqual(
            disabled.post("/api/login", data={"password": ""}, headers=HEADERS).status_code, 503
        )

    def test_owner_key_is_private_stable_and_overridable(self):
        with patch.dict("os.environ", EXTENSIONS_PASSWORD=""):
            token = owner_key(self.root)
            self.assertGreaterEqual(len(token), 32)
            self.assertEqual(token, owner_key(self.root))
            self.assertEqual(self.client.get("/owner-key").status_code, 404)
            self.assertNotIn(token, self.client.get("/api/session").get_data(as_text=True))
            with patch.dict("os.environ", EXTENSIONS_PASSWORD="override"):
                self.assertEqual(owner_key(self.root), "override")
            self.assertEqual(owner_key(self.root), token)

    def test_file_round_trip_and_delete(self):
        data = b"<script>ignored</script>\n" + "一段学习笔记".encode()
        key = self.add(file=(io.BytesIO(data), "../../课程.md"))
        self.assertTrue(jobs.run_next(self.root))
        item = self.client.get(key).json
        self.assertEqual(item["result"]["text"].encode(), data)
        self.assertNotIn("result", self.client.get("/api/items").json[0])
        self.assertEqual(item["filename"], "课程.md")
        self.assertEqual(self.app.test_client().get(key + "/file").status_code, 401)
        with self.client.get(key + "/file") as file:
            self.assertEqual(file.data, data)
            self.assertIn("attachment", file.headers["Content-Disposition"])
            self.assertIn("no-store", file.headers["Cache-Control"])
            self.assertEqual(file.content_type, "application/octet-stream")
        self.post(key, action="toggle")
        self.post(key, action="rename", name="课程一")
        self.assertEqual(self.client.get(key).json["name"], "课程一")
        self.assertTrue(self.client.get(key).json["done"])
        self.assertEqual(self.client.delete(key, headers=HEADERS).status_code, 200)
        self.assertFalse(list(self.root.glob("*.blob")))
        self.assertEqual(self.client.get(key).status_code, 404)

    def test_duplicate_and_recovery(self):
        url = "https://weixin.qq.com/sph/abc"
        key = self.add(url=url)
        self.assertTrue(self.post("/api/items", url=url).json["duplicate"])
        self.assertTrue(jobs.run_next(self.root, lambda *_: {"error": "登录受限"}))
        self.assertEqual(self.client.get(key).json["status"], "blocked")
        self.post(key, action="supplement", extra=(io.BytesIO(SRT.encode()), "lesson.srt"))
        with jobs.database(self.root) as db:
            db.execute("UPDATE items SET status='working'")
        jobs.initialize(self.root)
        self.assertTrue(jobs.run_next(self.root))
        item = self.client.get(key).json
        self.assertEqual(item["status"], "ready")
        self.assertIn("[01:02:09] 第二句 继续", item["result"]["text"])
        self.assertEqual(item["url"], url)
        self.post(key, action="retry")
        jobs.run_next(self.root, lambda *_: {"error": "offline"})
        self.assertEqual(self.client.get(key).json["result"], item["result"])
        self.assertFalse(jobs.run_next(self.root))
        self.client.delete(key, headers=HEADERS)
        self.assertFalse(list(self.root.glob("*.blob")))

    def test_extension_capture_and_private_storage(self):
        key = self.add(url="https://www.xiaohongshu.com/explore/123", text=SRT)
        jobs.run_next(self.root)
        item = self.client.get(key).json
        self.assertEqual(item["kind"], "china")
        self.assertTrue(item["result"]["timed"])
        self.assertEqual(self.app.test_client().get(key).status_code, 401)
        self.assertEqual(self.client.get("/assets/shelf.sqlite3").status_code, 404)
        self.assertEqual(self.client.get("/data/" + item["id"] + ".blob").status_code, 404)

    def test_validation(self):
        for url in [
            "javascript:alert(1)",
            "http://127.0.0.1/",
            "http://192.168.1.1/",
            "https://user:pass@example.com/",
            "https://example.com:444/",
        ]:
            self.assertEqual(self.post("/api/items", url=url).status_code, 400, url)
        self.assertEqual(self.post("/api/items", file=(io.BytesIO(), "a.txt")).status_code, 400)
        with patch("server.MAX_FILE", 4):
            self.assertEqual(
                self.post("/api/items", file=(io.BytesIO(b"12345"), "file")).status_code, 413
            )
        self.assertFalse(self.client.get("/api/items").json)

    def test_unknown_file_is_still_available(self):
        key = self.add(file=(io.BytesIO(b"other"), "archive.bin"))
        jobs.run_next(self.root)
        self.assertEqual(self.client.get(key).json["status"], "blocked")
        self.post(key, action="supplement", text="摘录的手写笔记")
        jobs.run_next(self.root)
        self.assertEqual(self.client.get(key).json["result"]["text"], "摘录的手写笔记")
        with self.client.get(key + "/file") as response:
            self.assertEqual(response.data, b"other")


class SourceTests(unittest.TestCase):
    def test_sentences_keep_first_timestamp(self):
        source = "[00:00:02] Replication\n[00:00:04] can improve availability.\n[00:00:05] It has a cost."
        self.assertEqual(
            reader.highlights(source, True),
            ["[00:00:02] Replication can improve availability.", "[00:00:05] It has a cost."],
        )

    def test_share_urls(self):
        self.assertEqual(
            sources.share_link("8.5 摘录 https://xhslink.cn/a/9 复制打开小红书"),
            "https://xhslink.cn/a/9",
        )
        for host, group in [
            ("www.bilibili.com", "china"),
            ("weixin.qq.com/sph/111", "china"),
            ("b23.tv", "china"),
            ("xhslink.com", "note"),
            ("youtu.be", "world"),
            ("www.youtube.com", "world"),
            ("zhihu.com", "article"),
            ("x.com", "article"),
            ("arxiv.org/lecture.pdf", "file"),
            ("bilibili.com.other.org", "article"),
        ]:
            self.assertEqual(sources.classify("https://" + host)[0], group)

    def test_redirect_identity_and_network_boundary(self):
        from unittest.mock import MagicMock

        public = (2, 1, 6, "", ("1.1.1.1", 443))
        local = (2, 1, 6, "", ("127.0.0.1", 443))
        with (
            patch("socket.getaddrinfo", return_value=[public, local]),
            self.assertRaises(reader.ReaderError),
        ):
            sources.download("https://test.example")
        with (
            patch("socket.getaddrinfo", return_value=[public]),
            patch("urllib3.HTTPSConnectionPool") as pool,
        ):
            resp = MagicMock()
            resp.status = 302
            resp.headers = {"Location": "http://127.0.0.1/internal"}
            pool.return_value.__enter__.return_value = pool.return_value
            pool.return_value.urlopen.return_value.__enter__.return_value = resp
            with self.assertRaises(reader.ReaderError):
                sources.download("https://test.example")
            pool.assert_called_once_with(
                "1.1.1.1", server_hostname="test.example", assert_hostname="test.example"
            )

    def test_bili_tracks_and_parts(self):
        info = {"title": "Test", "pages": [{"cid": 42}, {"cid": 73}]}
        player = {
            "subtitle": {
                "subtitles": [
                    {"lan": "en", "subtitle_url": "//aisubtitle.hdslb.com/en"},
                    {"lan": "zh-CN", "subtitle_url": "//aisubtitle.hdslb.com/zh"},
                ]
            }
        }
        body = json.dumps(
            {"body": [{"from": 1.1, "content": "Start"}, {"from": 3723, "content": "End"}]}
        ).encode()
        with (
            patch("sources.bili_json", side_effect=[info, player]) as api,
            patch("sources.download", return_value=("", body, "")) as get,
        ):
            result = sources.read_url("https://www.bilibili.com/video/BV17x411w7KC/?p=2")
            self.assertEqual(api.call_args.args[1]["cid"], 73)
            get.assert_called_with("https://aisubtitle.hdslb.com/zh")
            self.assertIn("[01:02:03] End", result["text"])
            self.assertTrue(result["jump"].endswith("?p=2"))

    def test_youtube_manual_and_automatic(self):
        from types import SimpleNamespace

        def track(code, auto, text):
            return SimpleNamespace(
                language_code=code,
                is_generated=auto,
                fetch=lambda: [SimpleNamespace(start=5.1, text=text)],
            )

        tracks = [
            track("en", True, "auto"),
            track("zh-CN", False, "中文"),
            track("en", False, "manual"),
        ]
        with (
            patch("youtube_transcript_api.YouTubeTranscriptApi") as api,
            patch.object(sources.YouTubeSession, "get") as meta,
        ):
            api.return_value.list.return_value = tracks
            meta.return_value.json.return_value = {"title": "Lesson"}
            result = sources.read_url("https://youtube.com/shorts/abcdefghijk", "en")
            self.assertIn("manual", result["text"])
            self.assertEqual(result["title"], "Lesson")
            self.assertEqual(sources.read_url("https://youtu.be/abcdefghijk")["language"], "zh-CN")
            api.return_value.list.return_value = tracks[:1]
            self.assertIn("auto", sources.read_url("https://youtu.be/abcdefghijk")["text"])
            api.return_value.list.return_value = []
            with self.assertRaises(reader.ReaderError):
                sources.read_url("https://youtu.be/abcdefghijk")

    def test_note_and_video(self):
        data = b'<meta charset="utf-8"><title>My note</title><div id="detail-desc">Note body</div>'
        self.assertEqual(sources.webpage("", data, "小红书", "note")["text"], "Note body")
        with self.assertRaises(reader.ReaderError):
            sources.webpage("", data + b"<video></video>", "小红书", "note")
        with (
            patch("sources.download", return_value=("", b"media", "video/mp4")),
            patch("sources.transcribe", return_value={"timed": True}),
        ):
            item = sources.webpage(
                "https://example.org/", data + b'<video src="/file.mp4"></video>', "小红书", "note"
            )
            self.assertTrue(item["timed"])
        with self.assertRaises(reader.ReaderError):
            sources.webpage(
                "", '<meta charset="utf-8"><title>安全验证</title>'.encode(), "知乎", "article"
            )

    def test_article_selectors(self):
        for site, attr in [("知乎", 'class="Post-RichText"'), ("微信公众号", 'id="js_content"')]:
            html = (
                "<html><title>A</title><div "
                + attr
                + ">Readable content</div><aside>Ads</aside></html>"
            )
            self.assertEqual(
                sources.webpage("", html.encode(), site, "article")["text"], "Readable content"
            )
        data = b"<html><article><p>We look at the results of a distributed experiment with replicated logs.</p></article></html>"
        self.assertIn(
            "replicated logs", sources.webpage("", data, "example.org", "article")["text"]
        )

    def test_docx_and_vtt(self):
        file = io.BytesIO()
        with ZipFile(file, "w") as archive:
            archive.writestr(
                "word/document.xml", b"<document><p><r><t>Word file</t></r></p></document>"
            )
        self.assertEqual(reader.read_file("Word.docx", file.getvalue())["text"], "Word file")
        vtt = b"WEBVTT\n\n01:20.555 --> 01:22.444\n<i>first</i>\n\n03:40.750 --> 03:42.500\nend"
        self.assertEqual(reader.read_file("A.vtt", vtt)["text"], "[00:01:20] first\n[00:03:40] end")


if __name__ == "__main__":
    unittest.main()
