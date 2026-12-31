import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DailyEditionFeed, isReleased, parseDailyFeed, publicationDate } from "../build/backend/daily-edition-feed.js";

const seed = JSON.parse(readFileSync(new URL("../content/graded.json", import.meta.url), "utf8"));
const originalDate = seed[0].date;
const sample = seed.filter(edition => edition.date === originalDate);

test("18:00 publication follows Berlin time through daylight-saving changes", () => {
  assert.equal(isReleased("2026-11-28", new Date("2026-11-28T16:59:59Z")), false);
  assert.equal(isReleased("2026-11-28", new Date("2026-11-28T17:00:00Z")), true);
  assert.equal(isReleased("2027-07-01", new Date("2027-07-01T15:59:59Z")), false);
  assert.equal(isReleased("2027-07-01", new Date("2027-07-01T16:00:00Z")), true);
});

test("feed shows both complete editions at 18:00 and retains them if a later refresh fails", async () => {
  const data = sample.map((edition, index) => ({ ...edition, sourceDate: "2026-11-27", id: "2026-11-28-" + (index + 1), date: "2026-11-28" }));
  let now = new Date("2026-11-28T16:59:50Z");
  let requests = 0;
  const feed = new DailyEditionFeed("https://example.test/feed", () => now, async () => {
    requests += 1;
    return requests === 1 ? Response.json(data) : Response.json({ malformed: true });
  });
  assert.deepEqual(await feed.released(), []);
  now = new Date("2026-11-28T17:00:00Z");
  assert.deepEqual(await feed.released(), data);
  assert.equal(requests, 1);
  now = new Date("2026-11-28T17:01:00Z");
  assert.deepEqual(await feed.released(), data);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(await feed.released(), data);
  assert.equal(requests, 2);
});

test("feed rejects incomplete days and invalid translations", () => {
  assert.throws(() => parseDailyFeed([sample[0]]));
  const data = structuredClone(sample);
  data[0].sections[0].text.A1[0][2] = "";
  assert.throws(() => parseDailyFeed(data));
});

test("publication day follows the local calendar at DST changes and year boundaries", () => {
  assert.equal(publicationDate(new Date("2027-01-01T10:00:00Z")), "2026-12-31");
  assert.equal(publicationDate(new Date("2027-03-28T15:59:59Z")), "2027-03-27");
  assert.equal(publicationDate(new Date("2027-03-28T16:00:00Z")), "2027-03-28");
  assert.equal(publicationDate(new Date("2027-10-31T16:59:59Z")), "2027-10-30");
  assert.equal(publicationDate(new Date("2027-10-31T17:00:00Z")), "2027-10-31");
});

test("reject duplicate prose, missing facts, invalid marks and incomplete graded versions", () => {
  parseDailyFeed(seed);
  for (const corrupt of [
    item => item.sourceDate = "2099-12-01",
    item => delete item.headlines.B1,
    item => delete item.sections[0].text.A2,
    item => item.sections.forEach(section => section.text.B2 = section.text.C1),
    item => item.sections[0].anchors.push("nonexistent fact"),
    item => item.sections.flatMap(s => s.text.C1).find(r => r.length === 6)[4] = "absent highlight",
    item => item.sources[0].url = "javascript:alert(1)",
    item => item.sections.forEach(s => s.text.A1.forEach(r => r.splice(3)))
  ]) {
    const pair = structuredClone(sample);
    corrupt(pair[0]);
    assert.throws(() => parseDailyFeed(pair));
  }
});
