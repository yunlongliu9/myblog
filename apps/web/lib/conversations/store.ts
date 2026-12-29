import "server-only";
import { db } from "@/lib/db";
import { settings } from "./config";
import { horizon, notice, type Booking, type Config, type Detail, type Language, type Message } from "./model";

export type RecordData = Booking & {
  reader: string; locale: Language; email: string; note: string; response: string;
  created: number; ai: number; summary: string; join_url: string; meeting: string;
  checkout: string; checkout_url: string; intent: string; refund_id: string; event: string;
};

export class RequestError extends Error {
  constructor(public key: string, public code = 400) { super(key); }
}

let ready = false;
export function store() {
  const sql = db();
  if (!ready) {
    sql.exec(`
      CREATE TABLE IF NOT EXISTS chat_slots (starts INTEGER PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS chat_preferences (
        id INTEGER PRIMARY KEY CHECK(id = 1), proposals INTEGER NOT NULL, enabled INTEGER NOT NULL
      );
      INSERT OR IGNORE INTO chat_preferences VALUES (1,1,1);
      CREATE TABLE IF NOT EXISTS bookings (
        id TEXT PRIMARY KEY, reader TEXT NOT NULL, created INTEGER NOT NULL, starts INTEGER NOT NULL,
        topic TEXT NOT NULL, language TEXT NOT NULL, locale TEXT NOT NULL, email TEXT NOT NULL,
        note TEXT NOT NULL, response TEXT NOT NULL DEFAULT '', status TEXT NOT NULL,
        deadline INTEGER NOT NULL, cents INTEGER NOT NULL, ai INTEGER NOT NULL, summary TEXT NOT NULL DEFAULT '',
        meeting TEXT NOT NULL DEFAULT '', join_url TEXT NOT NULL DEFAULT '', event TEXT NOT NULL DEFAULT '',
        checkout TEXT NOT NULL DEFAULT '', checkout_url TEXT NOT NULL DEFAULT '', intent TEXT NOT NULL DEFAULT '',
        refund TEXT NOT NULL DEFAULT '', refund_id TEXT NOT NULL DEFAULT ''
      );
      CREATE UNIQUE INDEX IF NOT EXISTS booking_active_time ON bookings(starts)
        WHERE status IN ('pending','payment','confirmed');
      CREATE INDEX IF NOT EXISTS booking_reader ON bookings(reader,created);
      CREATE TABLE IF NOT EXISTS chat_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT, booking TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
        sender TEXT NOT NULL, body TEXT NOT NULL, created INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS chat_thread ON chat_messages(booking,id);
      CREATE TABLE IF NOT EXISTS chat_jobs (
        booking TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE, kind TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0, due INTEGER NOT NULL DEFAULT 0, lease INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY(booking,kind)
      );
    `);
    ready = true;
  }
  return sql;
}

// Keep time checks, state transitions and their follow-up work in the same commit.
// Callers perform network I/O outside this synchronous section.
export function transaction<T>(fn: () => T) {
  const sql = store();
  sql.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    sql.exec("COMMIT");
    return result;
  } catch (error) {
    sql.exec("ROLLBACK");
    throw error;
  }
}

export function record(id: string) {
  return store().prepare("SELECT * FROM bookings WHERE id=?").get(id) as RecordData | undefined;
}

export function authorized(id: string, user: string) {
  const item = record(id);
  if (!item || (user !== "owner" && item.reader !== user)) throw new RequestError("notFound", 404);
  return item;
}

export function config(): Config {
  const options = settings();
  const sql = store();
  const prefs = sql.prepare("SELECT enabled,proposals FROM chat_preferences").get()!;
  const now = Date.now();
  const rows = sql.prepare(`SELECT starts FROM chat_slots WHERE starts BETWEEN ? AND ?
    AND NOT EXISTS (SELECT 1 FROM bookings WHERE bookings.starts=chat_slots.starts
      AND status IN ('pending','payment','confirmed')) ORDER BY starts`).all(now + notice, now + horizon);
  return { ...options, enabled: Boolean(prefs.enabled), accepting: options.accepting && Boolean(prefs.enabled),
    proposals: Boolean(prefs.proposals), slots: rows.map(row => Number(row.starts)) };
}

export function list(user: string) {
  const filter = user === "owner" ? "" : "WHERE reader=?";
  const attention = user === "owner" ? "EXISTS(SELECT 1 FROM chat_jobs WHERE booking=bookings.id AND attempts>=3)" : "0";
  const rows = store().prepare(`SELECT id,starts,topic,language,status,cents,deadline,refund,
    ${attention} AS attention FROM bookings
    ${filter} ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'payment' THEN 1 WHEN 'confirmed' THEN 2
    ELSE 3 END, CASE WHEN status IN ('pending','payment','confirmed') THEN starts ELSE -starts END`)
    .all(...(user === "owner" ? [] : [user])) as (Booking & { attention: number })[];
  // Node SQLite gives rows a null prototype, which React Server Components reject.
  return rows.map(row => ({ ...row, attention: Boolean(row.attention) }));
}

export function detail(id: string, user: string, after = 0): Detail {
  const item = authorized(id, user);
  const owner = user === "owner";
  const jobs = owner ? store().prepare("SELECT kind,attempts FROM chat_jobs WHERE booking=?").all(id) : [];
  const { starts, topic, language, status, cents, deadline, refund, reader, note, response } = item;
  const messages = store().prepare(`SELECT id,sender,body,created FROM chat_messages
    WHERE booking=? AND id>? ORDER BY id`).all(id, after) as Message[];
  return { id, starts, topic, language, status, cents, deadline, refund, reader, note, response,
    messages: messages.map(message => ({ ...message })),
    joinUrl: status === "confirmed" ? item.join_url : "",
    checkoutUrl: !owner && status === "payment" && deadline > Date.now() ? item.checkout_url : "",
    summary: owner ? item.summary : "",
    issues: jobs.filter(row => Number(row.attempts) >= 3).map(row => String(row.kind)),
    waiting: jobs.some(row => Number(row.attempts) < 3) };
}

export function queue(id: string, kind: string) {
  store().prepare("INSERT OR IGNORE INTO chat_jobs (booking,kind) VALUES (?,?)").run(id,kind);
}

export function notifyChange(item: RecordData, notifyReader = true) {
  if (!settings().mail) return;
  if (process.env.CHAT_OWNER_EMAIL) queue(item.id, "owner-" + item.status);
  if (notifyReader && item.email && item.status !== "pending") queue(item.id, "reader-" + item.status);
}

export function confirmBooking(id: string) {
  const sql = store();
  sql.prepare("UPDATE bookings SET status='confirmed',deadline=0 WHERE id=?").run(id);
  const item = record(id)!;
  const options = settings();
  if (options.calendar) queue(id, "calendar");
  if (options.zoom && !item.join_url) queue(id, "zoom");
  notifyChange(item);
}

export function closeBooking(item: RecordData, state: "cancelled" | "expired" | "declined" | "completed", reply = item.response) {
  const refund = state !== "completed" && item.intent ? "pending" : "";
  store().prepare("UPDATE bookings SET status=?, response=?, deadline=0, refund=? WHERE id=?")
    .run(state, reply, refund, item.id);
  if (item.status === "payment") queue(item.id, "expire");
  if (state !== "completed" && item.status === "confirmed") {
    queue(item.id, "unschedule");
    queue(item.id, "unzoom");
  }
  if (refund) queue(item.id, "refund");
  // An unreviewed cancellation or timeout must not be a way to send unsolicited mail.
  notifyChange(record(item.id)!, item.status !== "pending" || state === "declined");
}

export function maintenance() {
  transaction(() => {
    const sql = store();
    const now = Date.now();
    const timedOut = sql.prepare("SELECT * FROM bookings WHERE status IN ('pending','payment') AND deadline<=?")
      .all(now) as RecordData[];
    for (const row of timedOut) closeBooking(row, "expired");
    sql.prepare("DELETE FROM chat_slots WHERE starts<?").run(now);
    // Keep an appointment accessible for a day if the owner hasn't closed it.
    const finished = sql.prepare("SELECT * FROM bookings WHERE status='confirmed' AND starts<?")
      .all(now - 86400000) as RecordData[];
    for (const row of finished) closeBooking(row, "completed");
    // Discard failed jobs that are no longer applicable after a state transition.
    sql.prepare(`DELETE FROM chat_jobs WHERE attempts>=3 AND EXISTS (
      SELECT 1 FROM bookings WHERE id=booking AND (
        (kind IN ('zoom','calendar') AND status!='confirmed') OR
        (kind='checkout' AND status!='payment') OR
        (kind='summary' AND status NOT IN ('pending','payment','confirmed')) OR
        (kind LIKE 'owner-%' AND kind!='owner-'||status) OR
        (kind LIKE 'reader-%' AND kind!='reader-'||status)
      ))`).run();
    // Remove old private conversations, but never drop an unresolved external job or refund.
    sql.prepare(`DELETE FROM bookings WHERE starts<? AND status IN ('declined','cancelled','expired','completed')
      AND refund NOT IN ('pending','failed') AND NOT EXISTS (SELECT 1 FROM chat_jobs WHERE booking=bookings.id)`)
      .run(now - 30 * 86400000);
  });
}
