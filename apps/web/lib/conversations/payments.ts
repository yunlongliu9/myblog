import "server-only";
import Stripe from "stripe";
import { siteUrl } from "./config";
import { RequestError, closeBooking, confirmBooking, queue, record, store, transaction, type RecordData } from "./store";

export function stripe() {
  return new Stripe(process.env.CHAT_STRIPE_SECRET!, {
    timeout: 10000, maxNetworkRetries: 1, httpClient: Stripe.createFetchHttpClient(),
  });
}

export async function createCheckout(item: RecordData) {
  if (item.checkout || item.status !== "payment" || item.deadline <= Date.now()) return;
  const url = siteUrl() + "/ai/bookings/" + item.id;
  const session = await stripe().checkout.sessions.create({
    mode: "payment", client_reference_id: item.id, allowed_payment_method_types: ["card"],
    metadata: { chat_id: item.id }, payment_intent_data: { metadata: { chat_id: item.id } },
    expires_at: Math.floor(item.deadline / 1000),
    line_items: [{ quantity: 1, price_data: {
      currency: "eur", unit_amount: item.cents, product_data: { name: "30 min · Yunlong Liu" },
    } }],
    success_url: url, cancel_url: url,
  }, { idempotencyKey: "chat-session-" + item.id });
  if (!session.url?.startsWith("https://checkout.stripe.com/")) throw new Error("Missing checkout link");
  store().prepare("UPDATE bookings SET checkout=?,checkout_url=? WHERE id=?")
    .run(session.id, session.url, item.id);
}

// This entry point receives only signed events or objects retrieved with the server SDK.
// A browser redirect never proves payment. Late payments are refunded, never rebooked.
export function reconcile(session: Stripe.Checkout.Session) {
  const id = session.metadata?.chat_id;
  if (!id) return;
  transaction(() => {
    const item = record(id);
    if (!item) return;
    if (item.checkout !== session.id || session.client_reference_id !== id ||
        session.mode !== "payment" || session.currency !== "eur" || !item.cents || session.amount_total !== item.cents) {
      throw new RequestError("payment", 400);
    }
    if (session.status === "expired" && item.status === "payment") {
      closeBooking(item, "expired");
      return;
    }
    if (session.payment_status !== "paid" || item.intent) return;
    const intent = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
    if (!intent) throw new Error("Missing payment intent");
    store().prepare("UPDATE bookings SET intent=? WHERE id=?").run(intent, id);
    if (item.status === "payment" && Date.now() < item.deadline) {
      confirmBooking(id);
    } else {
      if (item.status === "payment") closeBooking(item, "expired");
      store().prepare("UPDATE bookings SET refund='pending' WHERE id=?").run(id);
      queue(id, "refund");
    }
  });
}

export async function checkSession(item: RecordData, expire: boolean) {
  if (!item.checkout || item.intent) return;
  const api = stripe().checkout.sessions;
  let session = await api.retrieve(item.checkout);
  if (expire && session.status === "open") session = await api.expire(item.checkout);
  reconcile(session);
}

export function refundUpdate(refund: Stripe.Refund) {
  const id = refund.metadata?.chat_id;
  const item = id && record(id);
  if (!item || !item.refund || refund.payment_intent !== item.intent ||
      refund.amount !== item.cents || refund.currency !== "eur") return;
  const state = refund.status === "succeeded" ? "done" : refund.status === "pending" ? "pending" : "failed";
  store().prepare("UPDATE bookings SET refund=?, refund_id=? WHERE id=? AND refund!='done'")
    .run(state, refund.id, id);
}

export async function refundPayment(item: RecordData) {
  if (!item.intent || item.refund === "done") return;
  const refunds = stripe().refunds;
  const result = item.refund_id ? await refunds.retrieve(item.refund_id) : await refunds.create({
    payment_intent: item.intent, metadata: { chat_id: item.id },
  }, { idempotencyKey: "chat-refund-" + item.id });
  refundUpdate(result);
  if (record(item.id)?.refund === "failed") throw new Error("Review refund in Stripe");
}
