import "server-only";
import { randomUUID } from "node:crypto";
import { settings } from "./config";
import { duration, languages, minute, topics, validTime, type Language, type Topic } from "./model";
import { assertFree, meetingUrl } from "./providers";
import { checkSession } from "./payments";
import {
  authorized, closeBooking, config, confirmBooking, notifyChange, queue,
  record, RequestError, store, transaction,
} from "./store";

type Input = Record<string, unknown>;

function text(value: unknown, limit: number) {
  if (value === undefined) return "";
  if (typeof value !== "string" || value.length > limit || value.includes("\0")) throw new RequestError("invalid");
  return value.trim();
}

function ownerOnly(user: string) {
  if (user !== "owner") throw new RequestError("forbidden", 403);
}

function requestSlot(user: string, data: Input) {
  if (user === "owner") throw new RequestError("forbidden", 403);
  const options = config();
  const starts = Number(data.starts);
  const topic = text(data.topic, 20) as Topic;
  const locale = text(data.locale, 2) as Language;
  const language = text(data.language, 2) as Language;
  const note = text(data.note, 600);
  const email = text(data.email, 254);
  const ai = data.ai === true;
  const now = Date.now();
  if (!options.accepting || data.cents !== options.cents) throw new RequestError("changed", 409);
  if (!validTime(starts, now) || (!options.proposals && !options.slots.includes(starts))) {
    throw new RequestError("unavailable", 409);
  }
  if (!topics.includes(topic) || !languages.includes(locale) || !languages.includes(language) ||
      data.consent !== true || (ai && (!options.summary || !note)) ||
      (email && (!options.mail || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)))) {
    throw new RequestError("invalid");
  }
  const sql = store();
  const count = sql.prepare(`SELECT count(*) AS total FROM bookings WHERE reader=? AND
    (created>? OR status IN ('pending','payment'))`).get(user, now - 86400000);
  if (Number(count?.total) >= 3) throw new RequestError("slow", 429);
  const id = randomUUID();
  const deadline = Math.min(now + 86400000, starts - 60 * minute);
  const result = sql.prepare(`INSERT OR IGNORE INTO bookings
    (id, reader, created, starts, topic, language, locale, email, note, status, deadline, cents, ai)
    VALUES (?,?,?,?,?,?,?,?,?,'pending',?,?,?)`).run(id, user, now, starts, topic, language,
      locale, email, note, deadline, options.cents, Number(ai));
  if (!result.changes) throw new RequestError("unavailable", 409);
  notifyChange(record(id)!);
  if (ai) queue(id, "summary");
  return id;
}

async function calendarCheck(starts: number) {
  if (!settings().calendar) return;
  try { await assertFree(starts); }
  catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError("calendar", 503);
  }
}

export async function act(user: string, data: Input) {
  const sql = store();
  const action = data.action;
  if (action === "request") return { id: transaction(() => requestSlot(user, data)) };
  if (action === "preferences") {
    ownerOnly(user);
    if (typeof data.enabled !== "boolean" || typeof data.proposals !== "boolean") throw new RequestError("invalid");
    sql.prepare("UPDATE chat_preferences SET enabled=?,proposals=? WHERE id=1")
      .run(Number(data.enabled), Number(data.proposals));
    return {};
  }
  if (action === "offer" || action === "withdraw") {
    ownerOnly(user);
    const starts = Number(data.starts);
    if (!validTime(starts, Date.now())) throw new RequestError("unavailable", 409);
    if (action === "offer") {
      await calendarCheck(starts);
      const result = sql.prepare(`INSERT OR IGNORE INTO chat_slots SELECT ? WHERE NOT EXISTS
        (SELECT 1 FROM bookings WHERE starts=? AND status IN ('pending','payment','confirmed'))`).run(starts, starts);
      if (!result.changes) throw new RequestError("unavailable", 409);
    } else {
      sql.prepare("DELETE FROM chat_slots WHERE starts=?").run(starts);
    }
    return {};
  }

  const id = text(data.id, 36);
  const current = authorized(id, user);
  if (action === "check") {
    if (current.status !== "payment" || !current.checkout) throw new RequestError("changed", 409);
    await checkSession(current, false);
    return { id };
  }
  if (action === "approve") {
    ownerOnly(user);
    if (current.status !== "pending") throw new RequestError("changed", 409);
    await calendarCheck(current.starts);
  }
  transaction(() => {
    const row = authorized(id, user);
    const now = Date.now();
    const stale = () => new RequestError("changed", 409);
    if (action === "message") {
      const body = text(data.body, 1500);
      if (!body || row.status !== "confirmed") throw new RequestError("invalid");
      const sender = user === "owner" ? "owner" : "reader";
      const sent = sql.prepare(`SELECT count(*) AS total FROM chat_messages
        WHERE booking=? AND sender=? AND created>?`).get(id, sender, now - minute);
      if (Number(sent?.total) >= 25) throw new RequestError("slow", 429);
      sql.prepare("INSERT INTO chat_messages (booking,sender,body,created) VALUES (?,?,?,?)")
        .run(id, sender, body, now);
      return;
    }
    if (action === "cancel") {
      if (!["pending","payment","confirmed"].includes(row.status) || row.starts <= now) throw stale();
      closeBooking(row, "cancelled");
      return;
    }
    ownerOnly(user);
    if (action === "retry") {
      sql.prepare("UPDATE chat_jobs SET attempts=0, due=0 WHERE booking=? AND attempts>=3").run(id);
    } else if (action === "complete") {
      if (row.status !== "confirmed" || now < row.starts + duration) throw stale();
      closeBooking(row, "completed");
    } else if (action === "link") {
      if (row.status !== "confirmed" || row.meeting) throw stale();
      const link = meetingUrl(text(data.url, 1500));
      if (!link) throw new RequestError("url");
      const creating = sql.prepare("SELECT lease FROM chat_jobs WHERE booking=? AND kind='zoom'").get(id);
      if (Number(creating?.lease) > now) throw stale();
      sql.prepare("DELETE FROM chat_jobs WHERE booking=? AND kind='zoom'").run(id);
      sql.prepare("UPDATE bookings SET join_url=? WHERE id=?").run(link, id);
    } else if (action === "approve" || action === "decline") {
      if (row.status !== "pending" || now >= row.deadline) throw stale();
      const response = text(data.response, 600);
      if (action === "decline") return closeBooking(row, "declined", response);
      const link = meetingUrl(text(data.url, 1500));
      sql.prepare("UPDATE bookings SET response=?,join_url=? WHERE id=?").run(response, link, id);
      if (!row.cents) confirmBooking(id);
      else {
        if (!settings().stripe) throw new RequestError("payment", 503);
        sql.prepare("UPDATE bookings SET status='payment',deadline=? WHERE id=?").run(now + 60 * minute, id);
        queue(id, "checkout");
        notifyChange(record(id)!);
      }
    } else throw new RequestError("invalid");
  });
  return { id };
}
