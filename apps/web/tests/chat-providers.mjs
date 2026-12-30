// Loaded only by the standalone test server. Keep every provider call offline.
import { appendFileSync } from "node:fs";
import { join } from "node:path";

const sessions = new Map();
const file = join(process.env.BLOG_DATA_DIR, "provider.log");
const original = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const request = new Request(input, init);
  const { hostname, pathname } = new URL(request.url);
  if (hostname === "127.0.0.1" || hostname === "localhost") return original(request);
  const body = await request.text();
  const data = body.startsWith("{") ? JSON.parse(body) : Object.fromEntries(new URLSearchParams(body));
  appendFileSync(file, JSON.stringify({ hostname, pathname, method: request.method, data }) + "\n");
  const json = Response.json.bind(Response);
  if (hostname === "oauth2.googleapis.com" || hostname === "zoom.us") return json({ access_token: "unit-test" });
  if (hostname === "www.googleapis.com") {
    if (pathname.endsWith("/freeBusy")) {
      const busy = new Date(data.timeMin).getUTCMinutes() === 30 ? [{}] : [];
      return json({ calendars: { primary: { busy } } });
    }
    return request.method === "DELETE" ? new Response(null, {status:204}) : json({ id:data.id });
  }
  if (hostname === "api.zoom.us") {
    if (pathname.includes("/unavailable/")) return new Response(null, {status:503});
    if (request.method === "DELETE") return new Response(null, { status: 204 });
    return json({ id: 12345, join_url: "https://zoom.us/j/12345", start_url: "private-host-token" });
  }
  if (hostname === "api.resend.com") return json({ id: "email" });
  if (hostname === "generativelanguage.googleapis.com") {
    return json({ candidates: [{ content: { parts: [{ text: "Owner-only summary" }] } }] });
  }
  if (hostname === "api.stripe.com") {
    if (pathname === "/v1/checkout/sessions") {
      const ref = data.client_reference_id;
      const id = "cs_test_" + ref;
      const session = {
        id, mode: data.mode, metadata: { chat_id:data["metadata[chat_id]"] }, client_reference_id:ref,
        url:"https://checkout.stripe.com/c/pay/" + id, status:"open", payment_status:"unpaid",
        amount_total:Number(data["line_items[0][price_data][unit_amount]"]),
        currency:data["line_items[0][price_data][currency]"],
      };
      sessions.set(id,session);
      return json(session);
    }
    if (pathname.startsWith("/v1/checkout/sessions/")) {
      const session = sessions.get(pathname.split("/")[4]);
      if (pathname.endsWith("/expire")) session.status = "expired";
      return json(session);
    }
    if (pathname === "/v1/refunds") {
      return json({ id:"re_test", payment_intent:data.payment_intent, amount:2500, currency:"eur",
        status:"succeeded", metadata:{ chat_id:data["metadata[chat_id]"] } });
    }
  }
  throw Error("Unexpected external request in test");
};
