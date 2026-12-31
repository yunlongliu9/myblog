import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ScheduledFeed } from "../build/backend/daily-edition-feed.js";
import { createMorgenbriefServer } from "../build/backend/node-server.js";
import { parseVentureFeed } from "../build/backend/venture.js";


const issue = date => ({
  date,
  signals: ["first", "second"].map(name => ({
    sources: [
      { name, url: "https://example.org/" + name + "/" + date, period: date },
      { name, url: "https://ycombinator.com/companies/" + name, period: "W24" }
    ],
    copy: Object.fromEntries(["CN","DE","EN"].map(lang => [lang, {
      topic: name, title: lang + name, evidence: "event", analysis: "analysis", watch: "test"
    }]))
  }))
});
const sample = issue("2026-06-02").signals;

test("valid dated radar archive, newest issue first", () => {
  const file = new URL("../../../content/morgenbrief/venture.json", import.meta.url);
  parseVentureFeed(JSON.parse(readFileSync(file, "utf8")));
  const older = issue("2026-01-02");
  const newer = issue("2026-02-02");
  assert.deepEqual(parseVentureFeed([older, newer]), [newer, older]);
  assert.throws(() => parseVentureFeed([older, older]));
  assert.throws(() => parseVentureFeed([issue("2026-02-29")]));
  assert.throws(() => parseVentureFeed([{ date: older.date, signals: [] }]));
});

test("incomplete translations, unsafe URLs and duplicate coverage are rejected", () => {
  for (const change of [
    signal => delete signal.copy.CN,
    signal => signal.sources[0].period = "2026-06-01",
    signal => signal.sources[0].period = "W25",
    signal => signal.sources[0].event = true,
    signal => signal.sources[1].period = "2026-06-03",
    signal => signal.copy.EN.watch = " ",
    signal => signal.copy.DE.title = sample[1].copy.DE.title,
    signal => signal.sources.pop(),
    signal => signal.sources[0].url = "javascript:alert(1)",
    signal => signal.sources[0].url = "https://fake@example.org/",
    signal => signal.sources[0].url = sample[1].sources[0].url + "?utm_source=abc#title",
    signal => signal.sources[0].url = "https://ycombinator.com/companies/another"
  ]) {
    const item = issue("2026-06-02");
    change(item.signals[0]);
    assert.throws(() => parseVentureFeed([item]));
  }
});

test("Berlin release, coalesced requests and retention through failures and rollbacks", async () => {
  let now = new Date("2026-07-14T15:59:50Z");
  const today = issue("2026-07-14");
  const yesterday = issue("2026-07-13");
  const responses = [[today, yesterday], [yesterday], [issue("2026-07-15")], [{}], []];
  let calls = 0;
  const feed = new ScheduledFeed("https://example.org/feed", parseVentureFeed, () => now,
    async () => Response.json(responses[calls++]));
  await Promise.all([feed.released(), feed.released()]);
  assert.equal(calls, 1);
  assert.deepEqual(await feed.released(), [yesterday]);
  now = new Date("2026-07-14T16:00:00Z");
  assert.deepEqual(await feed.released(), [today, yesterday]);
  for (let i = 1; i < responses.length; i++) {
    now = new Date(now.getTime() + 31_000);
    await feed.released();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(await feed.released(), [today, yesterday]);
  }
  assert.equal(calls, responses.length);
});

test("news links to the radar and serves only public assets and a read-only API", async t => {
  const server = createMorgenbriefServer().listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port + "/news";
  assert.match(await (await fetch(base)).text(), /href="\/news\/venture"/);
  for (const path of ["/venture", "/venture/"]) {
    const html = await (await fetch(base + path)).text();
    assert.match(html, /<html lang="de">/);
    assert.deepEqual([...html.matchAll(/>(DE|CN|EN)<\/button>/g)].map(m => m[1]), ["DE","CN","EN"]);
  }
  for (const path of ["/venture.css", "/venture.js"]) {
    const asset = await fetch(base + path);
    assert.equal(asset.status, 200);
    assert.ok((await asset.text()).length > 100);
  }
  assert.equal((await fetch(base + "/venture-review.js")).status, 404);
  assert.equal((await fetch(base + "/api/venture", { method:"POST" })).status, 405);
  const api = await fetch(base + "/api/venture");
  assert.equal(api.headers.get("cache-control"), "no-store");
  const result = await api.json();
  assert.ok(!("review" in result));
  assert.match(result.publicationDate, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(result.issues.every(item => item.date <= result.publicationDate));
});

test("a previous headline URL cannot be recycled as new with tracking parameters", () => {
  const old = issue("2026-06-01");
  const next = issue("2026-06-02");
  next.signals[0].sources[0].url = old.signals[0].sources[0].url + "?utm_source=test";
  assert.throws(() => parseVentureFeed([old, next]));
});
