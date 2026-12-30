import { ScheduledFeed } from "./daily-edition-feed.js";
import { review } from "./venture-review.js";
import type { Issue, Signal, VentureResponse } from "../shared/venture.js";

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): value is string {
  return typeof value === "string" && !!value.trim() && value.length <= 1600;
}

function sourceKey(raw: string): string {
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.username || url.password) throw new Error("Invalid source URL");
  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_|ref$|fbclid$|gclid$)/i.test(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  return url.hostname.replace(/^www\./, "") + url.pathname.replace(/\/$/, "") + url.search;
}

function validSignal(signal: unknown, urls: Set<string>, titles: Set<string>): signal is Signal {
  if (!record(signal) || !record(signal.copy) || !Array.isArray(signal.sources) ||
      signal.sources.length < 2 || signal.sources.length > 6) return false;
  const hosts = new Set<string>();
  for (const source of signal.sources) {
    if (!record(source) || !text(source.name) || !text(source.period) || !text(source.url)) return false;
    const key = sourceKey(source.url);
    if (urls.has(key)) return false;
    urls.add(key);
    hosts.add(new URL(source.url).hostname.replace(/^www\./, ""));
  }
  if (hosts.size < 2) return false;
  for (const lang of ["DE", "CN", "EN"]) {
    const copy = signal.copy[lang];
    if (!record(copy) || !text(copy.topic) || !text(copy.title) ||
        !text(copy.evidence) || !text(copy.analysis) || !text(copy.watch)) return false;
    const title = lang + ":" + copy.title.trim().toLowerCase();
    if (titles.has(title)) return false;
    titles.add(title);
  }
  return true;
}

export function parseVentureFeed(value: unknown): readonly Issue[] {
  if (!Array.isArray(value) || value.length > 14) throw new Error("Invalid venture archive");
  const dates = new Set<string>();
  for (const issue of value) {
    const urls = new Set<string>();
    const titles = new Set<string>();
    if (!record(issue) || !text(issue.date) || !/^\d{4}-\d{2}-\d{2}$/.test(issue.date) ||
        new Date(issue.date).toJSON()?.slice(0, 10) !== issue.date || dates.has(issue.date) ||
        !Array.isArray(issue.signals) || !issue.signals.length || issue.signals.length > 3 ||
        !issue.signals.every(signal => validSignal(signal, urls, titles))) {
      throw new Error("Invalid venture issue");
    }
    dates.add(issue.date);
  }
  return [...value].sort((a, b) => b.date.localeCompare(a.date));
}

const url = process.env.VENTURE_FEED_URL;
const feed = url ? new ScheduledFeed(url, parseVentureFeed) : undefined;

export async function handleVentureRequest(method: string) {
  if (method !== "GET") return new Response(null, { status: 405, headers: { Allow: "GET" } });
  const body: VentureResponse = { issues: await feed?.released() ?? [], review };
  return Response.json(body, { headers: { "Cache-Control": "no-store" } });
}
