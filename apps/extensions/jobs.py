"""One durable SQLite queue. Parse untrusted documents outside the web process."""

import json
import os
import re
import sqlite3
import subprocess
import sys
import tempfile
import threading
from contextlib import contextmanager
from pathlib import Path

from reader import MEDIA, ReaderError, read_file
from sources import BLOCKED, NO_CAPTIONS, classify, read_url


@contextmanager
def database(root):
    db = sqlite3.connect(root / "shelf.sqlite3", timeout=10)
    db.row_factory = sqlite3.Row
    try:
        with db:
            yield db
    finally:
        db.close()


def initialize(root):
    root.mkdir(exist_ok=True, parents=True)
    with database(root) as db:
        db.execute("PRAGMA journal_mode=WAL")
        db.execute("""CREATE TABLE IF NOT EXISTS items(
            id TEXT PRIMARY KEY, created INTEGER NOT NULL,
            name TEXT NOT NULL, named INTEGER NOT NULL, url TEXT NOT NULL,
            filename TEXT NOT NULL, bytes INTEGER NOT NULL,
            kind TEXT NOT NULL, site TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'queued', error TEXT DEFAULT '',
            supplement TEXT NOT NULL DEFAULT '', language TEXT NOT NULL DEFAULT '',
            result TEXT)""")
        db.execute("CREATE UNIQUE INDEX IF NOT EXISTS one_link ON items(url) WHERE url <> ''")
        db.execute("UPDATE items SET status='queued' WHERE status='working'")
        # A stopped upload must never become a public asset or an orphan.
        ids = {row[0] for row in db.execute("SELECT id FROM items")}
    for path in root.iterdir():
        owned = re.fullmatch(r"([0-9a-f]{32})(?:\.extra)?\.(blob|pending)", path.name)
        if owned and (owned[2] == "pending" or owned[1] not in ids):
            path.unlink(missing_ok=True)


def process(root, item):
    if item["supplement"]:
        payload = read_file(item["supplement"], (root / (item["id"] + ".extra.blob")).read_bytes())
        if (
            item["url"]
            and payload.get("timed")
            and classify(item["url"])[1] in ("YouTube", "哔哩哔哩")
        ):
            payload["jump"] = item["url"]
        return payload
    if item["filename"]:
        return read_file(item["filename"], (root / (item["id"] + ".blob")).read_bytes())
    return read_url(item["url"], item["language"])


def child():
    request = json.load(sys.stdin)
    item, output = request["item"], Path(request["output"])
    try:
        if sys.platform.startswith("linux"):
            import resource

            ceiling = 4 * 1024**3
            resource.setrlimit(resource.RLIMIT_AS, (ceiling, ceiling))
        payload = process(Path(request["root"]), item)
    except ReaderError as exc:
        payload = {"error": str(exc)}
    except Exception as exc:
        # Never log a private link, file content, signed URL or upstream response.
        print("Reader failure:", type(exc).__name__, file=sys.stderr)
        filename = item["supplement"] or item["filename"]
        if Path(filename).suffix.lower() in MEDIA:
            error = "音频转写失败，请检查音轨和模型下载，或直接补充字幕。"
        elif filename:
            error = "无法提取文件内容，请检查文件或补充文字。原文件仍可下载。"
        else:
            error = NO_CAPTIONS if item["kind"] in ("china", "world") else BLOCKED
        payload = {"error": error}
    output.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")


def isolated(root, item):
    media = Path(item["supplement"] or item["filename"]).suffix.lower() in MEDIA
    slow = media or item["kind"] in {"china", "world", "note", "media"}
    env = {k: v for k, v in os.environ.items() if k != "EXTENSIONS_PASSWORD"}
    env.update(OPENBLAS_NUM_THREADS="1", OMP_NUM_THREADS="2", HF_HUB_DISABLE_TELEMETRY="1")
    with tempfile.TemporaryDirectory() as work:
        output = Path(work) / "output.json"
        try:
            subprocess.run(
                [sys.executable, str(Path(__file__).resolve())],
                input=json.dumps({"root": str(root), "item": item, "output": str(output)}),
                text=True,
                timeout=3600 if slow else 240,
                check=True,
                env=env,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            return json.loads(output.read_text(encoding="utf-8"))
        except (OSError, ValueError, subprocess.SubprocessError):
            return {"error": "此次处理超时或被中断，可重试或另行补充内容。"}


def run_next(root, runner=isolated):
    with database(root) as db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("""SELECT id, filename, url, supplement, kind, language FROM items
                         WHERE status='queued' ORDER BY created, rowid LIMIT 1""").fetchone()
        if row is None:
            return False
        db.execute("UPDATE items SET status='working' WHERE id=?", (row["id"],))
    item = dict(row)
    try:
        payload = runner(root, item)
    except Exception:
        payload = {"error": "处理失败，可重试。"}
    with database(root) as db:
        if "error" in payload:
            # Keep any successful version when a refresh or language change fails.
            db.execute(
                "UPDATE items SET status='blocked', error=? WHERE id=?",
                (payload["error"], item["id"]),
            )
        else:
            kind = "china" if payload.get("timed") and item["kind"] == "note" else item["kind"]
            title = payload.get("title", "")[:180]
            db.execute(
                """UPDATE items SET status='ready', error='', result=?, kind=?,
                    name=CASE WHEN named=0 AND ? <> '' THEN ? ELSE name END WHERE id=?""",
                (json.dumps(payload, ensure_ascii=False), kind, title, title, item["id"]),
            )
    return True


def start(root):
    wake = threading.Event()

    def loop():
        while True:
            wake.clear()
            try:
                if run_next(root):
                    continue
            except sqlite3.Error:
                print("Queue database temporarily unavailable", file=sys.stderr)
            wake.wait(5)

    threading.Thread(target=loop, name="shelf", daemon=True).start()
    return wake


if __name__ == "__main__":
    child()
