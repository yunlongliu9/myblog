import "server-only";
import { after } from "next/server";
import { settings } from "./config";
import { checkSession, createCheckout, refundPayment } from "./payments";
import { sendUpdate, summarize, syncCalendar, syncZoom } from "./providers";
import { maintenance, record, store, transaction, type RecordData } from "./store";

type Job = { booking: string; kind: string; attempts: number };

function claim(): Job | undefined {
  return transaction(() => {
    const sql = store();
    const now = Date.now();
    // Serialize work for each booking, including cleanup racing with creation.
    const job = sql.prepare(`SELECT booking, kind, attempts FROM chat_jobs j
      WHERE attempts < 3 AND due<=? AND NOT EXISTS (
        SELECT 1 FROM chat_jobs busy WHERE busy.booking=j.booking AND lease>?
      ) ORDER BY rowid LIMIT 1`).get(now, now) as Job | undefined;
    if (job) sql.prepare("UPDATE chat_jobs SET lease=? WHERE booking=? AND kind=?")
      .run(now + 120000, job.booking, job.kind);
    return job;
  });
}

function requireConfig(ready: boolean) {
  if (!ready) throw new Error("Missing integration settings");
}

async function perform(item: RecordData, kind: string) {
  const options = settings();
  switch (kind) {
    case "checkout":
      if (item.status === "payment") {
        requireConfig(options.stripe);
        await createCheckout(item);
      }
      break;
    case "expire":
      if (item.checkout && !item.intent) await checkSession(item, true);
      break;
    case "refund":
      await refundPayment(item);
      break;
    case "calendar":
      if (item.status === "confirmed" && !item.event) {
        requireConfig(options.calendar);
        await syncCalendar(item, false);
      }
      break;
    case "unschedule":
      if (item.event) await syncCalendar(item, true);
      break;
    case "zoom":
      if (item.status === "confirmed" && !item.join_url) {
        requireConfig(options.zoom);
        await syncZoom(item, false);
      }
      break;
    case "unzoom":
      if (item.meeting) await syncZoom(item, true);
      break;
    case "summary":
      if (["pending","payment","confirmed"].includes(item.status)) {
        requireConfig(options.summary);
        await summarize(item);
      }
      break;
    default:
      if (kind.endsWith("-" + item.status)) {
        requireConfig(options.mail);
        await sendUpdate(item, kind);
      }
  }
}

async function drain() {
  for (let n = 0; n < 20; n++) {
    const job = claim();
    if (!job) return;
    const { booking, kind } = job;
    try {
      const row = record(booking);
      if (row) await perform(row, kind);
      store().prepare("DELETE FROM chat_jobs WHERE booking=? AND kind=?").run(booking, kind);
    } catch {
      // Zoom POST has no idempotency key. Ask the owner to check before retrying.
      const attempts = kind === "zoom" ? 3 : job.attempts + 1;
      store().prepare("UPDATE chat_jobs SET attempts=?,due=?,lease=0 WHERE booking=? AND kind=?")
        .run(attempts, Date.now() + attempts * 30000, booking, kind);
      console.warn("Conversation integration needs attention", kind, attempts);
    }
  }
}

export function wake() {
  after(async () => { await drain(); });
}

// Docker runs a long-lived Next server. Persisted leases allow recovery after a restart.
export function startWorker() {
  const timer = setInterval(async () => {
    try {
      maintenance();
      await drain();
    } catch {
      console.error("Could not run appointment maintenance");
    }
  }, 30000);
  timer.unref();
}
