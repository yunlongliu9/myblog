"""Research reader and in-process daily worker. Run one instance per archive."""

import logging
import os
import secrets
import threading
import time
from datetime import datetime, timedelta

from flask import (
    Flask,
    abort,
    jsonify,
    render_template,
    request,
    send_file,
    session,
    url_for,
)
from flask.sessions import SecureCookieSessionInterface
from waitress import serve

from archive import BERLIN, Archive, local_day, utcnow
from labels import LANGUAGES
from sources import catalog

ROOT = "/research"
PAGE_SIZE = 12


class OwnerSession(SecureCookieSessionInterface):
    def get_cookie_secure(self, app):
        # TLS terminates outside Compose. Only a loopback test may use plain HTTP.
        return request.is_secure or request.host.partition(":")[0] not in {"localhost", "127.0.0.1"}


class Worker:
    def __init__(self, archive, hour):
        self.archive = archive
        self.hour = hour
        self.lock = threading.Lock()
        self.failed = False

    def start(self, mode="manual"):
        if not self.lock.acquire(blocking=False):
            return False

        def job():
            try:
                self.archive.update(mode)
                self.failed = False
            except Exception:
                logging.exception("Research update interrupted")
                self.failed = True
            finally:
                self.lock.release()

        threading.Thread(target=job, daemon=True).start()
        return True

    def schedule(self):
        # A stopped manual job also needs recovery, even when today's daily run finished.
        with self.archive.db() as db:
            last = db.execute("SELECT mode,finished FROM runs ORDER BY id DESC LIMIT 1").fetchone()
        if (
            last
            and not last["finished"]
            and last["mode"] == "manual"
            and not self.archive.due(utcnow(), self.hour)
        ):
            self.start()
        while True:
            try:
                now = utcnow()
                if self.archive.due(now, self.hour):
                    self.start(local_day(now, self.hour))
            except Exception:
                logging.exception("Scheduler error")
            time.sleep(120 if self.failed else 30)


def owner_key(archive):
    password = os.getenv("RESEARCH_PASSWORD")
    if password:
        return password
    path = archive.home / "owner-key"
    if not path.exists():
        with path.open("x") as out:
            path.chmod(0o600)
            out.write(secrets.token_urlsafe(27) + "\n")
    return path.read_text().strip()


def local_time(stamp):
    return (
        datetime.fromisoformat(stamp).astimezone(BERLIN).strftime("%Y-%m-%d %H:%M")
        if stamp
        else "—"
    )


def create_app(worker, password):
    if not password:
        raise ValueError("Owner password required")
    archive = worker.archive
    app = Flask(__name__, static_url_path=ROOT + "/static")
    app.session_interface = OwnerSession()
    app.config.update(
        SECRET_KEY=secrets.token_bytes(32),
        SESSION_COOKIE_NAME="research_session",
        SESSION_COOKIE_PATH=ROOT + "/",
        SESSION_COOKIE_SAMESITE="Strict",
        SESSION_COOKIE_HTTPONLY=True,
        PERMANENT_SESSION_LIFETIME=timedelta(hours=12),
        MAX_CONTENT_LENGTH=4096,
    )
    login_lock = threading.Lock()
    failures = []

    @app.after_request
    def headers(r):
        r.headers["X-Content-Type-Options"] = "nosniff"
        r.headers["Cache-Control"] = "private, no-store"
        r.headers["Referrer-Policy"] = "no-referrer"
        r.headers["Content-Security-Policy"] = (
            "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'"
        )
        return r

    @app.before_request
    def guard():
        if request.method == "POST" and (
            request.headers.get("X-Research") != "1" or not request.is_json
        ):
            abort(403)

    @app.post(ROOT + "/login")
    def login():
        data = request.get_json()
        key = data.get("password") if isinstance(data, dict) else None
        with login_lock:
            failures[:] = [at for at in failures if time.monotonic() - at < 60]
            if len(failures) >= 8:
                abort(429)
            if not isinstance(key, str) or not secrets.compare_digest(
                key.encode(), password.encode()
            ):
                failures.append(time.monotonic())
                abort(401)
            failures.clear()
        session.clear()
        session.permanent = True
        session["owner"] = True
        return jsonify(ok=True)

    @app.post(ROOT + "/logout")
    def logout():
        session.clear()
        return jsonify(ok=True)

    @app.post(ROOT + "/update")
    def update():
        if not session.get("owner"):
            abort(401)
        if not worker.start():
            return jsonify(running=True), 409
        return jsonify(running=True), 202

    @app.get(ROOT + "/file/<int:item>")
    def download(item):
        if not session.get("owner"):
            abort(401)
        with archive.db() as db:
            row = db.execute(
                "SELECT digest,version,size FROM entries WHERE id=?", (item,)
            ).fetchone()
        if not row or not row["digest"]:
            abort(404)
        path = archive.path(row["digest"])
        if not path.is_file() or path.stat().st_size != row["size"]:
            abort(404)
        name = "arXiv-" + row["version"] if row["version"] else f"research-{item}"
        return send_file(
            path, as_attachment=True, download_name=name + ".pdf", mimetype="application/pdf"
        )

    @app.get(ROOT + "/health")
    def health():
        with archive.db() as db:
            run = db.execute("SELECT * FROM runs ORDER BY id DESC LIMIT 1").fetchone()
            count = db.execute("SELECT COUNT(DISTINCT digest) FROM entries").fetchone()[0]
        return jsonify(
            running=worker.lock.locked(),
            failed=worker.failed,
            files=count,
            last=dict(run) if run else None,
        )

    @app.get(ROOT + "/")
    def index():
        args = request.args
        lang = args.get("lang") or request.cookies.get("locale", "de")
        if lang not in LANGUAGES:
            lang = "de"
        kinds = ("papers", "progress", "news")
        kind = args.get("kind") if args.get("kind") in kinds else kinds[0]
        topic = args.get("topic") if args.get("topic") in ("agent", "trace") else ""
        lab = args.get("lab", "")[:80]
        term = args.get("q", "").strip()[:100]
        recent = args.get("recent") == "1"
        files = args.get("files") == "1"
        page = max(1, args.get("page", 1, type=int))
        filters = dict(
            lang=lang, kind=kind, topic=topic, lab=lab, q=term, recent=int(recent), files=int(files)
        )

        def href(**changes):
            params = {**filters, **changes}
            return url_for("index", **{k: v for k, v in params.items() if v})

        with archive.db() as db:
            last = db.execute(
                "SELECT * FROM runs WHERE finished IS NOT NULL ORDER BY id DESC LIMIT 1"
            ).fetchone()
            counts = dict(db.execute("SELECT kind,count(*) FROM entries GROUP BY kind"))
            sources = catalog(utcnow().astimezone(BERLIN).year)
            labs = sorted({s.lab for s in sources if s.kind == kind})
            feeds = {row["key"]: row for row in db.execute("SELECT * FROM feeds")}
            saved = db.execute("SELECT COUNT(DISTINCT digest) FROM entries").fetchone()[0]
            pending = db.execute(
                "SELECT COUNT(*) FROM entries WHERE digest IS NULL AND (pdf!='' OR url IN (SELECT url FROM lookups WHERE issue IS NOT NULL))"
            ).fetchone()[0]
            where = ["kind=?"]
            values = [kind]
            for field, value in [("topic", topic), ("lab", lab)]:
                if value:
                    where.append(field + "=?")
                    values.append(value)
            if term:
                where.append("instr(lower(title||' '||detail||' '||lab||' '||version), lower(?))>0")
                values.append(term)
            if recent:
                where.append("touched=?")
                values.append(last["id"] if last else -1)
            if files:
                where.append("digest IS NOT NULL")
            query = " FROM entries WHERE " + " AND ".join(where)
            total = db.execute("SELECT count(*)" + query, values).fetchone()[0]
            pages = max(1, (total + PAGE_SIZE - 1) // PAGE_SIZE)
            page = min(page, pages)
            rows = db.execute(
                "SELECT *, (SELECT issue FROM lookups WHERE lookups.url=entries.url) AS lookup_error, (SELECT started FROM runs WHERE runs.id=entries.created) AS observed"
                + query
                + " ORDER BY touched DESC, dated DESC, id ASC LIMIT ? OFFSET ?",
                [*values, PAGE_SIZE, (page - 1) * PAGE_SIZE],
            ).fetchall()
        return render_template(
            "index.html",
            **filters,
            t=LANGUAGES[lang],
            labs=labs,
            hour=f"{worker.hour:02}:00",
            kinds=kinds,
            page=page,
            pages=pages,
            rows=rows,
            total=total,
            feeds=feeds,
            sources=sources,
            last=last,
            running=worker.lock.locked(),
            failed=worker.failed,
            owner=session.get("owner", False),
            counts=counts,
            pending=pending,
            saved=saved,
            href=href,
            local_time=local_time,
        )

    return app


if __name__ == "__main__":
    hour = int(os.getenv("RESEARCH_HOUR", "18"))
    if not 0 <= hour < 24:
        raise ValueError("RESEARCH_HOUR must be 0..23")
    archive = Archive(os.getenv("RESEARCH_DATA", "/data"))
    worker = Worker(archive, hour)
    app = create_app(worker, owner_key(archive))
    threading.Thread(target=worker.schedule, daemon=True).start()
    serve(app, host="0.0.0.0", port=int(os.getenv("PORT", "3000")), threads=6)
