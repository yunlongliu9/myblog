import "server-only";
import { ownerPassword } from "@/lib/session";

export function siteUrl() {
  const url = process.env.CHAT_SITE_URL || "";
  try {
    const site = new URL(url);
    if (site.protocol === "https:" && site.origin === url.replace(/\/$/, "")) return site.origin;
  } catch { /* No public site configured. */ }
  return "";
}

export function settings() {
  const env = process.env;
  const amount = env.CHAT_PRICE_CENTS || "0";
  const cents = /^\d+$/.test(amount) ? Number(amount) : -1;
  const stripe = Boolean(siteUrl() && env.CHAT_STRIPE_SECRET && env.CHAT_STRIPE_WEBHOOK_SECRET);
  const mail = Boolean(siteUrl() && env.CHAT_RESEND_KEY && env.CHAT_EMAIL_FROM);
  const zoom = Boolean(env.CHAT_ZOOM_ACCOUNT_ID && env.CHAT_ZOOM_CLIENT_ID &&
    env.CHAT_ZOOM_CLIENT_SECRET && env.CHAT_ZOOM_HOST);
  const calendar = Boolean(env.CHAT_GOOGLE_CLIENT_ID && env.CHAT_GOOGLE_CLIENT_SECRET &&
    env.CHAT_GOOGLE_REFRESH_TOKEN);
  const summary = Boolean(env.CHAT_GEMINI_KEY && env.CHAT_GEMINI_MODEL);
  // Never silently fall back to a free session if pricing is misconfigured.
  const accepting = Boolean(ownerPassword()) &&
    (cents === 0 || (stripe && cents >= 100 && cents <= 99999999));
  return { accepting, cents: accepting ? cents : 0, stripe, mail, calendar, zoom, summary };
}
