import "server-only";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

let connection: DatabaseSync | undefined;

export function db() {
  if (connection) return connection;
  const dir = process.env.BLOG_DATA_DIR || ".blog-data";
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const sql = new DatabaseSync(join(dir, "blog.sqlite"));
  sql.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS readers (
      name TEXT PRIMARY KEY CHECK(name <> 'owner'), salt TEXT NOT NULL, hash BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      digest TEXT PRIMARY KEY, name TEXT NOT NULL, expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS attempts (
      bucket TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS knowledge_topics (
      id INTEGER PRIMARY KEY, category TEXT NOT NULL, name TEXT NOT NULL,
      normalized TEXT NOT NULL, UNIQUE(category, normalized)
    );
    CREATE TABLE IF NOT EXISTS posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT, category TEXT NOT NULL, title TEXT NOT NULL,
      published INTEGER NOT NULL, revision INTEGER NOT NULL DEFAULT 1, content TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS posts_category ON posts(category, id);
    CREATE TABLE IF NOT EXISTS notebook (
      id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL CHECK(kind IN ('score','swim','tip')),
      day TEXT NOT NULL, title TEXT NOT NULL, tag TEXT NOT NULL, body TEXT NOT NULL,
      meters INTEGER, minutes INTEGER, visible INTEGER NOT NULL DEFAULT 0,
      format TEXT, attachment BLOB, revision INTEGER NOT NULL DEFAULT 1
    );
    CREATE INDEX IF NOT EXISTS notebook_by_kind ON notebook(kind, day DESC, id DESC);
    CREATE TABLE IF NOT EXISTS destinations (
      slug TEXT PRIMARY KEY, name TEXT NOT NULL, country TEXT NOT NULL,
      lat REAL NOT NULL, lng REAL NOT NULL, UNIQUE(lat, lng)
    );
    CREATE TABLE IF NOT EXISTS notes (
      slug TEXT PRIMARY KEY, body TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS photos (
      id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT NOT NULL, image BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS portfolio (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      photo_id INTEGER NOT NULL UNIQUE REFERENCES photos(id) ON DELETE CASCADE,
      caption TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS photo_places ON photos(slug);
  `);
  // Old posts and bookmarks refer to custom-<id>. Copy those IDs once, leaving
  // the original table intact so a rollback can still read Life Tips.
  if (sql.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='life_topics'").get()) {
    sql.exec(`INSERT INTO knowledge_topics(id, category, name, normalized)
      SELECT id, 'life', name, normalized FROM life_topics
      WHERE NOT EXISTS (SELECT 1 FROM knowledge_topics)`);
  }
  connection = sql;
  return sql;
}
