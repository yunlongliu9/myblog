"""Private, single-owner study shelf. All paths also work behind a prefix."""

import json
import os
import re
import secrets
import sqlite3
import threading
import time
from collections import deque
from datetime import timedelta
from pathlib import Path
from urllib.parse import urlsplit

from flask import Flask, abort, jsonify, request, send_file, session

import jobs
from reader import MAX_FILE, MAX_TEXT, ReaderError
from sources import classify, share_link

WEB = Path(__file__).parent.resolve() / "web"
SUMMARY = "id, created, name, url, filename, bytes, kind, site, status, done, error, result IS NOT NULL AS cached"


def owner_key(root):
    """Provision on the host. A visitor can never claim an unconfigured service."""
    override = os.getenv("EXTENSIONS_PASSWORD")
    if override:
        return override
    root.mkdir(exist_ok=True, parents=True)
    target = root / "owner-key"
    if not target.exists():
        with os.fdopen(os.open(target, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "w") as file:
            file.write(secrets.token_urlsafe(24) + "\n")
    return target.read_text(encoding="utf-8").strip()


def safe_name(raw):
    return re.sub(r"[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]", "", raw).strip()[:180]


def upload(name):
    part = request.files.get(name)
    if not part or not part.filename:
        return "", b""
    filename = safe_name(part.filename.replace("\\", "/").rsplit("/", 1)[-1])
    data = part.stream.read(MAX_FILE + 1)
    if not filename or filename in (".", "..") or not data:
        raise ReaderError("请选择非空文件。")
    if len(data) > MAX_FILE:
        abort(413)
    return filename, data


def supplement():
    text = request.form.get("text", "").strip()
    if len(text) > MAX_TEXT:
        raise ReaderError("请分段粘贴，每段最多 200 万字。")
    name, data = upload("extra")
    if name and text:
        raise ReaderError("请只选一种补充方式。")
    if text:
        is_sub = re.search(r"\d{1,2}:\d\d(?:[.,]\d+)?\s+-->", text)
        return ("capture.vtt" if is_sub else "capture.txt"), text.encode()
    return name, data


def write_blob(path, data):
    temp = path.with_suffix(".pending")
    try:
        temp.write_bytes(data)
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)


def create_app(root, password, *, prefix="/", secure=True, worker=True):
    app = Flask(__name__, static_folder=None)
    app.config.update(
        SECRET_KEY=secrets.token_bytes(32),
        SESSION_COOKIE_NAME="study_session",
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SECURE=secure,
        SESSION_COOKIE_SAMESITE="Lax",
        SESSION_COOKIE_PATH=prefix,
        PERMANENT_SESSION_LIFETIME=timedelta(days=14),
        SESSION_REFRESH_EACH_REQUEST=False,
        MAX_CONTENT_LENGTH=MAX_FILE + 1024 * 1024,
        MAX_FORM_MEMORY_SIZE=MAX_TEXT * 4,
        MAX_FORM_PARTS=12,
    )
    root = Path(root).resolve()
    jobs.initialize(root)
    wake = jobs.start(root) if worker else threading.Event()
    failures, lock = deque(), threading.Lock()

    @app.after_request
    def headers(response):
        response.headers.update(
            {
                "Cache-Control": "private, no-store",
                "X-Content-Type-Options": "nosniff",
                "X-Frame-Options": "DENY",
                "X-Robots-Tag": "noindex, nofollow",
                "Referrer-Policy": "no-referrer",
                "Content-Security-Policy": "default-src 'self'; base-uri 'none'; form-action 'self'; "
                "frame-ancestors 'none'; object-src 'none'; img-src 'self' data:",
            }
        )
        return response

    @app.before_request
    def guard():
        if request.method not in {"GET", "HEAD", "OPTIONS"}:
            if request.headers.get("X-Study-Shelf") != "1":
                abort(403)
            origin = request.headers.get("Origin")
            if origin and urlsplit(origin).hostname != urlsplit("//" + request.host).hostname:
                abort(403)
        if request.endpoint not in {
            "home",
            "asset",
            "health",
            "login",
            "state",
        } and not session.get("owner"):
            abort(401)

    @app.errorhandler(ReaderError)
    def invalid(exc):
        return jsonify(error=str(exc)), 400

    @app.errorhandler(413)
    def large(_):
        return jsonify(error="单次上传最大 80 MiB，请分段后再试。"), 413

    @app.get("/")
    def home():
        return send_file(WEB / "index.html")

    @app.get("/assets/<file>")
    def asset(file):
        if file not in {"app.js", "style.css"}:
            abort(404)
        return send_file(WEB / file)

    @app.get("/health")
    def health():
        return jsonify(ok=True)

    @app.get("/api/session")
    def state():
        return jsonify(signedIn=bool(session.get("owner")), configured=bool(password))

    @app.post("/api/login")
    def login():
        if not password:
            return jsonify(error="服务尚未设置访问密码。"), 503
        if (request.content_length or 0) > 4096:
            abort(413)
        attempt = request.form.get("password", "")
        with lock:
            now = time.monotonic()
            while failures and now - failures[0] > 60:
                failures.popleft()
            if len(failures) >= 10:
                return jsonify(error="尝试过于频繁，请稍后再试。"), 429
            if not secrets.compare_digest(password.encode(), attempt.encode()):
                failures.append(now)
                return jsonify(error="密码不正确。"), 401
            failures.clear()
        session.clear()
        session.permanent = True
        session["owner"] = True
        return jsonify(ok=True)

    @app.post("/api/logout")
    def logout():
        session.clear()
        return jsonify(ok=True)

    def get(db, key, *, write=False):
        if write:
            db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT * FROM items WHERE id=?", (key,)).fetchone()
        if row is None:
            abort(404)
        return row

    @app.get("/api/items")
    def items():
        with jobs.database(root) as db:
            rows = db.execute(f"SELECT {SUMMARY} FROM items ORDER BY created DESC, rowid DESC")
            return jsonify([dict(r) for r in rows])

    @app.post("/api/items")
    def add():
        raw = request.form.get("url", "").strip()
        url = share_link(raw) if raw else ""
        filename, data = upload("file")
        if bool(url) == bool(filename):
            raise ReaderError("请选择一个文件或粘贴一个链接。")
        extra, blob = supplement()
        if extra and filename:
            raise ReaderError("请先保存文件，再补充文字。")
        title = safe_name(request.form.get("name", ""))
        kind, site = classify(url, filename)
        key = secrets.token_hex(16)
        name = (
            title
            or filename
            or site + " · " + (urlsplit(url).path.strip("/") or urlsplit(url).hostname)[:100]
        )
        original, attached = root / (key + ".blob"), root / (key + ".extra.blob")
        try:
            with jobs.database(root) as db:
                db.execute("BEGIN IMMEDIATE")
                if url and (
                    prior := db.execute("SELECT id FROM items WHERE url=?", (url,)).fetchone()
                ):
                    return jsonify(id=prior[0], duplicate=True)
                if data:
                    write_blob(original, data)
                if extra:
                    write_blob(attached, blob)
                db.execute(
                    """INSERT INTO items
                    (id,created,name,named,url,filename,bytes,kind,site,supplement)
                    VALUES(?,?,?,?,?,?,?,?,?,?)""",
                    (
                        key,
                        int(time.time() * 1000),
                        name,
                        bool(title),
                        url,
                        filename,
                        len(data),
                        kind,
                        site,
                        extra,
                    ),
                )
        except (sqlite3.Error, OSError):
            original.unlink(missing_ok=True)
            attached.unlink(missing_ok=True)
            return jsonify(error="未能保存，请检查磁盘空间。"), 503
        wake.set()
        return jsonify(id=key), 201

    @app.get("/api/items/<key>")
    def detail(key):
        with jobs.database(root) as db:
            item = dict(get(db, key))
        item["result"] = json.loads(item["result"]) if item["result"] else None
        return jsonify(item)

    @app.get("/api/items/<key>/file")
    def original(key):
        with jobs.database(root) as db:
            item = get(db, key)
            if not item["filename"]:
                abort(404)
            return send_file(
                root / (item["id"] + ".blob"),
                as_attachment=True,
                mimetype="application/octet-stream",
                download_name=item["filename"],
            )

    @app.post("/api/items/<key>")
    def change(key):
        action = request.form.get("action")
        extra, blob = supplement() if action == "supplement" else ("", b"")
        with jobs.database(root) as db:
            item = get(db, key, write=True)
            if action == "rename":
                title = safe_name(request.form.get("name", ""))
                if not title:
                    raise ReaderError("请输入名称。")
                db.execute("UPDATE items SET name=?, named=1 WHERE id=?", (title, key))
            elif action == "toggle":
                db.execute("UPDATE items SET done=1-done WHERE id=?", (key,))
            elif action in {"retry", "supplement", "source"}:
                if item["status"] == "working":
                    return jsonify(error="正在处理，请稍后再试。"), 409
                language = request.form.get("language", "")
                if not re.fullmatch(r"[a-zA-Z0-9_-]{0,40}", language):
                    raise ReaderError("字幕语言无效。")
                path = root / (key + ".extra.blob")
                if action == "supplement":
                    if not extra:
                        raise ReaderError("请补充文字或选择一个文件。")
                    write_blob(path, blob)
                elif action == "retry":
                    extra = item["supplement"]
                db.execute(
                    """UPDATE items SET status='queued', error='', language=?,
                           supplement=? WHERE id=?""",
                    (language, extra, key),
                )
            else:
                abort(400)
        wake.set()
        return jsonify(ok=True)

    @app.delete("/api/items/<key>")
    def remove(key):
        with jobs.database(root) as db:
            item = get(db, key, write=True)
            db.execute("DELETE FROM items WHERE id=?", (key,))
        for suffix in (".blob", ".extra.blob"):
            (root / (item["id"] + suffix)).unlink(missing_ok=True)
        return jsonify(ok=True)

    return app


if __name__ == "__main__":
    from waitress import serve

    data = Path(os.getenv("SHELF_DATA", "data"))
    server = create_app(
        data,
        owner_key(data),
        prefix=os.getenv("SHELF_PATH", "/"),
        secure=os.getenv("SHELF_HTTPS", "1") != "0",
    )
    serve(server, host="0.0.0.0", port=3000, threads=6, max_request_body_size=82 * 1024 * 1024)
