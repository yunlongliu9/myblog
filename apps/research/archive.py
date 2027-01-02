"""One writer. Source commits and PDF retries survive independent failures."""

import logging
import os
import re
import sqlite3
import tempfile
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from hashlib import sha256
from pathlib import Path
from zoneinfo import ZoneInfo

import sources

BERLIN = ZoneInfo("Europe/Berlin")
SCHEMA = """
CREATE TABLE IF NOT EXISTS runs (
 id INTEGER PRIMARY KEY, started TEXT NOT NULL, finished TEXT, mode TEXT,
 added INTEGER DEFAULT 0, changed INTEGER DEFAULT 0, saved INTEGER DEFAULT 0,
 errors INTEGER DEFAULT 0, phase TEXT
);
CREATE TABLE IF NOT EXISTS feeds (
 key TEXT PRIMARY KEY, checked TEXT, error TEXT, origin TEXT
);
CREATE TABLE IF NOT EXISTS lookups (
 url TEXT PRIMARY KEY, checked TEXT, pdf TEXT, issue TEXT
);
CREATE TABLE IF NOT EXISTS entries (
 id INTEGER PRIMARY KEY, uid TEXT UNIQUE NOT NULL, kind TEXT, topic TEXT, lab TEXT,
 title TEXT, url TEXT, detail TEXT, dated TEXT, version TEXT, pdf TEXT,
 digest TEXT, size INTEGER, issue TEXT, created INTEGER, touched INTEGER,
 last_try INTEGER
);
CREATE INDEX IF NOT EXISTS latest ON entries(kind, touched DESC, dated DESC);
CREATE INDEX IF NOT EXISTS missing ON entries(last_try) WHERE digest IS NULL AND pdf!='';
"""


def utcnow():
    return datetime.now(UTC)


def local_day(now, hour):
    local = now.astimezone(BERLIN)
    return (local.date() - timedelta(days=int(local.hour < hour))).isoformat()


def short_error(exc):
    if isinstance(exc, sources.requests.HTTPError):
        return "HTTP " + str(exc.response.status_code)
    return type(exc).__name__


class Archive:
    def __init__(self, path):
        self.home = Path(path).resolve()
        self.files = self.home / "pdf"
        self.files.mkdir(parents=True, exist_ok=True)
        with self.db() as db:
            db.execute("PRAGMA journal_mode=WAL")
            db.executescript(SCHEMA)

    @contextmanager
    def db(self):
        db = sqlite3.connect(self.home / "research.sqlite", timeout=15)
        db.row_factory = sqlite3.Row
        try:
            with db:
                yield db
        finally:
            db.close()

    def due(self, now, hour):
        day = local_day(now, hour)
        with self.db() as db:
            return not db.execute(
                "SELECT 1 FROM runs WHERE mode=? AND finished IS NOT NULL", (day,)
            ).fetchone()

    def path(self, digest):
        return self.files / (digest + ".pdf")

    def record(self, db, run, src, entry, topic):
        uid = src.key + ":" + (entry.uid or re.sub(r"\W+", "", entry.title.casefold()))
        data = (entry.title, entry.url, entry.detail, entry.date, entry.version, entry.pdf, topic)
        old = db.execute(
            "SELECT title,url,detail,dated,version,pdf,topic FROM entries WHERE uid=?", (uid,)
        ).fetchone()
        if not old:
            db.execute(
                """INSERT INTO entries(uid,kind,lab,title,url,detail,dated,version,pdf,topic,created,touched)
                       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)""",
                (uid, src.kind, src.lab, *data, run, run),
            )
            db.execute("UPDATE runs SET added=added+1 WHERE id=?", (run,))
        elif tuple(old) != data:
            # Keep an archived copy if a lab subsequently removes its link.
            if entry.pdf and entry.pdf != old["pdf"]:
                db.execute(
                    "UPDATE entries SET digest=NULL,size=NULL,issue=NULL WHERE uid=?", (uid,)
                )
            db.execute(
                """UPDATE entries SET title=?,url=?,detail=?,dated=?,version=?,pdf=?,topic=?,touched=?
                          WHERE uid=?""",
                (*data, run, uid),
            )
            db.execute("UPDATE runs SET changed=changed+1 WHERE id=?", (run,))

    def resolve(self, entry, now):
        if entry.pdf or not entry.url.startswith("https://infoscience.epfl.ch/items/"):
            return
        with self.db() as db:
            cached = db.execute("SELECT * FROM lookups WHERE url=?", (entry.url,)).fetchone()
        if cached and (
            cached["pdf"]
            or not cached["issue"]
            and now - datetime.fromisoformat(cached["checked"]) < timedelta(days=7)
        ):
            entry.pdf = cached["pdf"]
            return
        issue = None
        try:
            entry.pdf = sources.epfl_file(entry.url)
        except Exception as exc:
            issue = short_error(exc)
            logging.warning("EPFL metadata unavailable: %s %s", entry.url, issue)
        with self.db() as db:
            db.execute(
                "INSERT OR REPLACE INTO lookups VALUES (?,?,?,?)",
                (entry.url, now.isoformat(), entry.pdf, issue),
            )

    def sync(self, run, src, now):
        with self.db() as db:
            feed = db.execute("SELECT * FROM feeds WHERE key=?", (src.key,)).fetchone()
        origin = datetime.fromisoformat(feed["origin"]) if feed else now - timedelta(days=7)
        since = (
            max(origin, datetime.fromisoformat(feed["checked"]) - timedelta(days=5))
            if feed and feed["checked"]
            else origin
        )
        try:
            if src.kind == "papers":
                items = [(a, src.topic) for a in sources.arxiv(src, since, now)]
            else:
                rows = list(sources.parse_lab(src, sources.fetch(src.url)))
                if not rows or any(not row.title for row in rows):
                    raise ValueError("Lab layout changed")
                items = []
                for item in rows:
                    text = item.title + " " + item.detail
                    topic = next(
                        (name for name, rx in sources.RULES.items() if rx.search(text)), ""
                    )
                    if not topic and src.key in ("lmu", "eth", "sri", "mcml", "c4dt"):
                        continue
                    if not topic and src.kind == "progress" and src.key != "dedis":
                        if not re.search(
                            r"learners?|feedback|tutor|education|scaffold|learning analytics|student",
                            item.title,
                            re.I,
                        ):
                            continue
                    if (
                        item.date
                        and item.date[:4].isdigit()
                        and int(item.date[:4]) < now.astimezone(BERLIN).year - 1
                    ):
                        continue
                    if src.key in ("ml4ed", "dedis"):
                        self.resolve(item, now)
                    items.append((item, topic or src.topic))
            with self.db() as db:
                for entry, topic in items:
                    self.record(db, run, src, entry, topic)
                db.execute(
                    """INSERT INTO feeds VALUES (?,?,NULL,?) ON CONFLICT(key)
                              DO UPDATE SET checked=excluded.checked,error=NULL""",
                    (src.key, now.isoformat(), origin.isoformat()),
                )
        except Exception as exc:
            logging.warning("Source %s failed: %s", src.key, short_error(exc))
            with self.db() as db:
                db.execute(
                    """INSERT INTO feeds VALUES (?,NULL,?,?) ON CONFLICT(key)
                              DO UPDATE SET error=excluded.error""",
                    (src.key, short_error(exc), origin.isoformat()),
                )
                db.execute("UPDATE runs SET errors=errors+1 WHERE id=?", (run,))

    def save_file(self, url):
        raw = sources.fetch(url, pdf=True)
        if not raw.startswith(b"%PDF-") or b"%%EOF" not in raw[-2048:]:
            raise ValueError("Invalid or truncated PDF")
        digest = sha256(raw).hexdigest()
        target = self.path(digest)
        with tempfile.NamedTemporaryFile(dir=self.files, delete=False) as handle:
            tmp = Path(handle.name)
            try:
                handle.write(raw)
                handle.flush()
                os.fsync(handle.fileno())
            except Exception:
                tmp.unlink(missing_ok=True)
                raise
        try:
            tmp.replace(target)
        finally:
            tmp.unlink(missing_ok=True)
        return digest, len(raw)

    def download(self, run):
        with self.db() as db:
            for row in db.execute(
                "SELECT DISTINCT digest,size FROM entries WHERE digest IS NOT NULL"
            ):
                file = self.path(row["digest"])
                if not file.exists() or file.stat().st_size != row["size"]:
                    db.execute(
                        "UPDATE entries SET digest=NULL,size=NULL WHERE digest=?", (row["digest"],)
                    )
            targets = db.execute("""SELECT pdf FROM entries WHERE pdf!='' AND digest IS NULL
                                   GROUP BY pdf ORDER BY MAX(kind='papers') DESC, MIN(last_try), MAX(dated) DESC""").fetchall()
        for idx, (url,) in enumerate(targets, 1):
            with self.db() as db:
                db.execute("UPDATE runs SET phase=? WHERE id=?", (f"PDF {idx}/{len(targets)}", run))
                cached = db.execute(
                    "SELECT digest,size FROM entries WHERE pdf=? AND digest IS NOT NULL", (url,)
                ).fetchone()
            try:
                digest, size = cached or self.save_file(url)
                with self.db() as db:
                    db.execute(
                        "UPDATE runs SET changed=changed+(SELECT count(*) FROM entries WHERE pdf=? AND digest IS NULL AND touched!=?) WHERE id=?",
                        (url, run, run),
                    )
                    db.execute(
                        "UPDATE entries SET digest=?,size=?,issue=NULL,last_try=?,touched=? WHERE pdf=? AND digest IS NULL",
                        (digest, size, run, run, url),
                    )
                    db.execute("UPDATE runs SET saved=saved+1 WHERE id=?", (run,))
            except Exception as exc:
                logging.warning("PDF unavailable: %s %s", url, short_error(exc))
                with self.db() as db:
                    db.execute(
                        "UPDATE entries SET issue=?,last_try=? WHERE pdf=?",
                        (short_error(exc), run, url),
                    )

    def update(self, mode, now=None):
        now = now or utcnow()
        with self.db() as db:
            run = db.execute(
                "INSERT INTO runs (started,mode) VALUES (?,?)", (now.isoformat(), mode)
            ).lastrowid
        for src in sources.catalog(now.astimezone(BERLIN).year):
            with self.db() as db:
                db.execute("UPDATE runs SET phase=? WHERE id=?", (src.lab, run))
            self.sync(run, src, now)
        self.download(run)
        with self.db() as db:
            db.execute(
                "UPDATE runs SET phase='',finished=? WHERE id=?", (utcnow().isoformat(), run)
            )
        return run
