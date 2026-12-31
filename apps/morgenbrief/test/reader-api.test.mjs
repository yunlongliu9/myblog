import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import { fetchEdition, fetchNewEdition } from "../build/frontend/edition-client.js";
import { createMorgenbriefServer } from "../build/backend/node-server.js";

test("Node serves the frontend and both non-overlapping editions through the API", async t => {
  const server = createMorgenbriefServer().listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  const base = origin + "/news";

  const page = await fetch(base);
  assert.equal((await fetch(base + "/")).status, 200);
  assert.equal((await fetch(origin + "/api/editions")).status, 404);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /type="module" src="\/news\/reader-controller\.[a-f0-9]{16}\.js"/);
  const levels = ["A1", "A2", "B1", "B2", "C1"];
  assert.deepEqual([...html.matchAll(/data-level="([^"]+)"/g)].map(([, level]) => level), levels);
  for (const id of ["allEn", "allCn"]) assert.ok(html.includes('id="' + id + '"'));
  for (const file of ["reader-controller.js", "style.css", "berlin.webp"]) {
    const asset = await fetch(base + "/" + file);
    assert.equal(asset.status, 200, file);
    assert.ok((await asset.arrayBuffer()).byteLength > 0, file);
  }
  assert.equal((await fetch(base + "/editions.js")).status, 404);

  const response = await fetch(base + "/api/editions");
  assert.equal(response.status, 200);
  const first = await response.json();
  const unchanged = await fetch(base + "/api/editions?after=" + first.edition.date);
  assert.equal(unchanged.status, 204);
  assert.equal(await unchanged.text(), "");
  const second = await (await fetch(base + "/api/editions/" + first.navigation.nextId)).json();
  assert.equal(first.navigation.previousId, null);
  assert.equal(second.navigation.previousId, first.edition.id);
  assert.equal(second.navigation.nextId, null);
  assert.equal(first.edition.date, second.edition.date);
  assert.deepEqual(await (await fetch(base + "/api/editions?date=" + first.edition.date)).json(), first);

  for (const { edition } of [first, second]) {
    const versions = new Set();
    let count = 0;
    for (const level of levels) {
      assert.ok(edition.headlines[level].every(Boolean));
      const rows = edition.sections.flatMap(section => section.text[level]);
      const body = rows.map(([de]) => de).join(" ");
      const words = body.split(/\s+/).length;
      assert.ok(words > count);
      count = words;
      versions.add(body);
      for (const [de, en, zh, kind, term, note] of rows) {
        assert.ok(de && en && zh);
        if (kind) assert.ok(de.includes(term) && note);
      }
      assert.equal(new Set(rows.map(r => r[3]).filter(Boolean)).size, 4);
    }
    assert.equal(versions.size, 5);
  }

  assert.equal((await fetch(base + "/api/editions/missing")).status, 404);
  assert.equal((await fetch(base + "/api/editions?date=2026-02-31")).status, 400);
  assert.equal((await fetch(base + "/api/editions?date=2026-01-01")).status, 404);
  const post = await fetch(base + "/api/editions", { method: "POST" });
  assert.equal(post.status, 405);
  assert.equal(post.headers.get("Allow"), "GET");
});

test("reader and radar reference content-specific assets and keep HTML fresh", async t => {
  const server = createMorgenbriefServer().listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  for (const path of ["/news", "/news/venture"]) {
    const page = await fetch(origin + path);
    assert.equal(page.headers.get("cache-control"), "no-store");
    const html = await page.text();
    const urls = [...html.matchAll(/(?:src|href)="(\/news\/[\w-]+\.([a-f0-9]{16})\.(?:js|css))"/g)];
    assert.equal(urls.length, 2);
    for (const [, url, digest] of urls) {
      const asset = await fetch(origin + url);
      assert.equal(asset.status, 200);
      assert.match(asset.headers.get("cache-control"), /immutable/);
      const bytes = Buffer.from(await asset.arrayBuffer());
      assert.equal(createHash("sha256").update(bytes).digest("hex").slice(0, 16), digest);
      const legacy = await fetch(origin + url.replace("." + digest, ""));
      assert.equal(legacy.headers.get("cache-control"), "no-store");
      assert.deepEqual(Buffer.from(await legacy.arrayBuffer()), bytes);
    }
  }
  assert.equal((await fetch(origin + "/news/style.0000000000000000.css")).status, 404);
});

test("the reader can retry after an outage or an incompatible response", async t => {
  const server = createMorgenbriefServer().listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  const request = globalThis.fetch;
  const first = await (await request(origin + "/news/api/editions")).json();
  const stale = structuredClone(first);
  delete stale.edition.sections[0].text.A1;
  let attempt = 0;
  t.mock.method(globalThis, "fetch", async (path, options) => {
    assert.equal(options.cache, "no-store");
    if (++attempt === 1) return new Response(null, { status: 503 });
    if (attempt === 2) return Response.json(stale);
    return request(origin + path, options);
  });
  await assert.rejects(fetchEdition(), /HTTP 503/);
  await assert.rejects(fetchEdition(), /缺少分级正文/);
  assert.deepEqual(await fetchEdition(), first);
  assert.equal(await fetchNewEdition(first.edition.date), null);
});
