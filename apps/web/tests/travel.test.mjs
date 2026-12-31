// Run after a standalone production build. Uses a throwaway SQLite database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:net";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import sharp from "sharp";

test("public reading, reserved owner, journal writes, session revocation and persistence", async t => {
  const dir = await mkdtemp(join(tmpdir(), "travel-test-"));
  // Two nonconsecutive IDs from a deployment before category-specific topics.
  const legacy = new DatabaseSync(join(dir, "blog.sqlite"));
  legacy.exec(`CREATE TABLE life_topics(id INTEGER PRIMARY KEY, name TEXT NOT NULL, normalized TEXT NOT NULL UNIQUE);
    INSERT INTO life_topics VALUES (3,'Cooking','cooking'),(17,'Housing','housing')`);
  legacy.close();
  const secret = randomUUID().slice(0, 10);
  const host = "127.0.0.1";
  let server, base;

  async function stop() {
    if (server?.exitCode === null && !server.signalCode) {
      const exited = once(server, "exit");
      server.kill();
      await exited;
    }
  }
  t.after(async () => { await stop(); await rm(dir, { recursive: true, force: true }); });

  async function start(password) {
    await stop();
    const probe = createServer().listen(0, host);
    await once(probe, "listening");
    const { port } = probe.address();
    await new Promise(resolve => probe.close(resolve));
    base = "http://" + host + ":" + port;
    server = spawn(process.execPath, [".next/standalone/apps/web/server.js"], {
      env: { ...process.env, HOSTNAME: host, PORT: String(port), BLOG_DATA_DIR: dir, BLOG_OWNER_PASSWORD: password },
      stdio: ["ignore", "pipe", "inherit"],
    });
    let logs = "";
    server.stdout.on("data", chunk => { logs += chunk; });
    for (let n = 0; n < 100; n++) {
      if (logs.includes("Ready")) return;
      await wait(100);
    }
    assert.fail(logs);
  }
  function post(path, body, cookie = "", origin = base.replace("http:", "https:")) {
    const headers = { origin, cookie };
    if (!(body instanceof FormData)) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(body);
    }
    return fetch(base + path, { method: "POST", body, headers });
  }
  const account = (action, name, password) => post("/api/account", { action, name, password, role: "owner" });
  const session = response => {
    assert.equal(response.status, 204);
    const header = response.headers.get("set-cookie");
    assert.match(header, /HttpOnly/i);
    assert.match(header, /Secure/i);
    return header.split(";")[0];
  };

  const short = secret.slice(0, 9);
  await start(short);
  assert.equal((await account("login", "owner", short)).status, 400);
  await start(secret);
  const local = session(await post("/api/account", {
    action: "login", name: "owner", password: secret,
  }, "", base));
  const path = "/api/travel/berlin";
  const note = new FormData();
  note.set("note", "Berlin in winter");
  assert.equal((await post(path, note, local, base)).status, 204);
  assert.equal((await post(path, note, local, "http://localhost")).status, 403);
  assert.equal((await post("/api/account", { action: "logout" }, local, base)).status, 204);
  assert.equal((await post(path, note, local, base)).status, 403);
  assert.equal((await post(path, note)).status, 403);
  assert.equal((await account("register", "OWNER", secret)).status, 409);
  const reader = session(await account("register", "reader", "reader-password"));
  assert.equal((await post(path, note, reader)).status, 403);
  assert.equal((await account("login", "owner", "reader-password")).status, 401);
  const owner = session(await account("login", "owner", secret));
  assert.equal((await post(path, note, owner, "https://example.org")).status, 403);
  assert.equal((await post("/api/travel/unknown", note, owner)).status, 404);
  assert.equal((await post(path, note, owner)).status, 204);

  const upload = new FormData();
  upload.set("photo", new Blob(["invalid"], { type: "image/png" }), "photo.png");
  assert.equal((await post(path, upload, owner)).status, 400);
  const image = await sharp({ create: { width: 20, height: 15, channels: 3, background: "blue" } }).png().toBuffer();
  upload.set("photo", new Blob([image]), "photo.png");
  assert.equal((await post(path, upload)).status, 403);
  assert.equal((await post(path, upload, reader)).status, 403);
  assert.equal((await post(path, upload, owner)).status, 204);

  await start(secret);
  const publicPage = await fetch(base + "/explore/map/berlin");
  assert.match(await publicPage.text(), /Berlin in winter/);
  const photo = await fetch(base + "/api/photos/1");
  assert.equal(photo.headers.get("content-type"), "image/webp");
  await t.test("only the owner can pin a place, then publish notes and photos that survive restart", async () => {
    const endpoint = "/api/travel";
    const lookup = endpoint + "/lookup";
    assert.equal((await post(lookup, { query: "Sydney" }, reader)).status, 403);
    assert.equal((await post(lookup, { query: "Sydney" }, owner, "https://example.org")).status, 403);
    assert.equal((await post(lookup, { query: "" }, owner)).status, 400);
    const place = { name: "Sydney", lat: -33.8688, lng: 151.2093, country: "AU" };
    assert.equal((await post(endpoint, place)).status, 403);
    assert.equal((await post(endpoint, place, reader)).status, 403);
    assert.equal((await post(endpoint, place, owner, "https://example.org")).status, 403);
    for (const bad of [{ name: " " }, { country: "ZZ" }, { lat: null }, { lng: 200 }, { lat: 91 }]) {
      assert.equal((await post(endpoint, { ...place, ...bad }, owner)).status, 400);
    }
    const original = await post(endpoint, { name: "Berlin", country: "DE", lat: 52.52, lng: 13.405 }, owner);
    assert.equal(original.status, 409);
    assert.equal((await original.json()).slug, "berlin");

    const added = await post(endpoint, place, owner);
    assert.equal(added.status, 201);
    const { slug } = await added.json();
    assert.match(slug, /^place-[a-f0-9-]+$/);
    const repeated = await post(endpoint, place, owner);
    assert.equal(repeated.status, 409);
    assert.equal((await repeated.json()).slug, slug);
    const entry = endpoint + "/" + slug;
    const text = new FormData();
    text.set("note", "Sydney Harbour");
    assert.equal((await post(entry, text, reader)).status, 403);
    assert.equal((await post(entry, text, owner)).status, 204);
    assert.equal((await post(entry, upload, owner)).status, 204);
    await start(secret);
    const map = await (await fetch(base + "/explore/map")).text();
    assert.match(map, /Australia/);
    assert.match(map, new RegExp(slug));
    const page = await (await fetch(base + "/explore/map/" + slug)).text();
    assert.match(page, /Sydney Harbour/);
    assert.match(page, /33.869° S/);
    assert.match(page, /[\/]api[\/]photos[\/]\d+/);
  });

  const read = async route => {
    const response = await fetch(base + route);
    assert.equal(response.status, 200);
    return response.text();
  };

  await t.test("scores and original files stay private until shared by the owner", async () => {
    const path = "/api/notebook";
    const page = "/explore/harmonica";
    const form = new FormData();
    for (const [k,v] of Object.entries({ action:"create", kind:"score", day:"2026-12-29", title:"Winter practice" })) {
      form.set(k, v);
    }
    assert.equal((await post(path, form)).status, 403);
    assert.equal((await post(path, form, reader)).status, 403);
    assert.equal((await post(path, form, owner, "https://example.org")).status, 403);
    assert.equal((await post(path, form, owner)).status, 400);
    form.set("file", new Blob(["not a score"], { type:"application/pdf" }), "score.pdf");
    assert.equal((await post(path, form, owner)).status, 415);
    form.set("file", new Blob([image]), "score.png");
    const result = await post(path, form, owner);
    assert.equal(result.status, 201);
    const { id } = await result.json();
    await start(secret);
    const url = base + path + "/" + id;
    const own = { headers: { cookie: owner } };
    assert.doesNotMatch(await read(page), /Winter practice/);
    assert.match(await (await fetch(base + page, own)).text(), /Winter practice/);
    assert.equal((await fetch(url)).status, 404);
    assert.equal((await fetch(url + "?download", { headers: { cookie: reader } })).status, 404);
    assert.deepEqual(Buffer.from(await (await fetch(url, own)).arrayBuffer()), image);
    form.delete("file");
    form.set("revision", "1");
    form.set("id", String(id));
    form.set("action", "update");
    form.set("visible", "1");
    assert.equal((await post(path, form, owner)).status, 204);
    assert.equal((await post(path, form, owner)).status, 409);
    assert.match(await read(page), /Winter practice/);
    const download = await fetch(url + "?download=1");
    assert.match(download.headers.get("content-disposition"), /^attachment/);
    assert.deepEqual(Buffer.from(await download.arrayBuffer()), image);
    form.set("revision", "2");
    form.set("file", new Blob(["%PDF-1.7\n%%EOF"]), "sheet.pdf");
    assert.equal((await post(path, form, owner)).status, 204);
    assert.equal((await fetch(url)).headers.get("content-type"), "application/pdf");
    form.set("revision", "3");
    form.set("action", "delete");
    assert.equal((await post(path, form, reader)).status, 403);
    assert.equal((await post(path, form, owner)).status, 204);
    assert.equal((await fetch(url, own)).status, 404);
  });

  await t.test("swims and technique notes are separate, searchable and validated", async () => {
    const path = "/api/notebook";
    const page = "/explore/swimming";
    const form = new FormData();
    for (const [k,v] of Object.entries({ action:"create", kind:"swim", day:"2026-02-29", title:"Winter laps",
        meters:"2000", minutes:"60", visible:"1" })) form.set(k, v);
    assert.equal((await post(path, form, owner)).status, 400);
    form.set("day", "2026-12-29");
    form.set("meters", "-5");
    assert.equal((await post(path, form, owner)).status, 400);
    form.set("meters", "2000");
    assert.equal((await post(path, form, owner)).status, 201);
    form.set("kind", "tip");
    form.set("title", "Streamline drill");
    form.set("body", "Glide after the turn");
    assert.equal((await post(path, form, owner)).status, 400);
    form.delete("meters");
    form.delete("minutes");
    assert.equal((await post(path, form, owner)).status, 201);
    const log = await read(page);
    assert.match(log, /Winter laps/);
    assert.match(log, /3:00 \/ 100 m/);
    assert.doesNotMatch(log, /Streamline drill/);
    const tips = await read(page + "?tab=tips&q=glide");
    assert.match(tips, /Streamline drill/);
    assert.doesNotMatch(tips, /Winter laps/);
    assert.doesNotMatch(await read(page + "?tab=tips&q=other"), /Streamline drill/);
    assert.doesNotMatch(await read("/explore/harmonica"), /Winter laps|Streamline drill/);
  });

  await t.test("Knowledge posts enforce ownership, preserve order and clean up images", async () => {
    const submit = (data, cookie = owner) => post("/api/posts", data, cookie);
    const form = new FormData();
    form.set("action", "create");
    form.set("title", "A test entry");
    form.set("category", "travel");
    form.append("paragraph", "Above the photo");
    form.append("image", new Blob([image]), "blue.png");
    form.append("caption", "A blue square");
    form.append("paragraph", "Below the photo");
    assert.equal((await submit(form, "")).status, 403);
    assert.equal((await submit(form, reader)).status, 403);
    assert.equal((await post("/api/posts", form, owner, "https://example.org")).status, 403);
    form.set("category", "unknown");
    assert.equal((await submit(form)).status, 400);
    form.set("category", "travel");
    const created = await submit(form);
    assert.equal(created.status, 201);
    const { id } = await created.json();
    await start(secret);
    const path = "/knowledge/post/" + id;
    const body = await read(path);
    assert.match(body, /Above the photo.*A blue square.*Below the photo/s);
    const photo = body.match(/\/api\/photos\/\d+/)[0];
    assert.equal((await fetch(base + photo)).headers.get("content-type"), "image/webp");
    assert.match(await read("/knowledge/travel"), /A test entry/);
    assert.doesNotMatch(await read("/knowledge/it"), /A test entry/);
    form.set("action", "update");
    form.set("id", String(id));
    form.set("revision", "1");
    form.set("category", "life");
    form.set("image", "1"); // Another entry's photo must not be reusable.
    assert.equal((await submit(form)).status, 400);
    form.set("image", photo.split("/").pop());
    assert.equal((await submit(form, reader)).status, 403);
    assert.equal((await submit(form)).status, 200);
    assert.equal((await submit(form)).status, 409);
    assert.match(await read("/knowledge/life"), /A test entry/);
    assert.doesNotMatch(await read("/knowledge/travel"), /A test entry/);
    form.set("revision", "2");
    form.set("action", "delete");
    assert.equal((await submit(form, reader)).status, 403);
    assert.equal((await submit(form)).status, 204);
    assert.equal((await fetch(base + photo)).status, 404);
    assert.doesNotMatch(await read("/knowledge"), /A test entry/);
  });

  await t.test("post backdrops stay behind the text, preserve inline photos and follow the post lifecycle", async () => {
    const form = new FormData();
    const submit = (user = owner) => post("/api/posts", form, user);
    form.set("action", "create");
    form.set("category", "it");
    form.set("title", "Background test");
    form.append("paragraph", "First paragraph");
    form.append("image", new Blob([image]), "inline.png");
    form.append("caption", "Diagram");
    form.append("paragraph", "Last paragraph");
    form.set("background", "1");
    assert.equal((await submit()).status, 400);
    form.set("background", new Blob(["broken"]), "broken.png");
    assert.equal((await submit()).status, 415);
    form.set("background", new Blob([image]), "paper.png");
    assert.equal((await submit(reader)).status, 403);
    for (const opacity of ["0", "29", "18.5", "20%"]) {
      form.set("opacity", opacity);
      assert.equal((await submit()).status, 400);
    }
    form.set("opacity", "18");
    const result = await submit();
    assert.equal(result.status, 201);
    const { id } = await result.json();
    const path = "/knowledge/post/" + id;
    await start(secret);
    const html = await read(path);
    assert.match(html, /--photo-opacity:0.18/);
    const [backdrop, inline] = [...new Set(html.match(/\/api\/photos\/\d+/g))];
    assert.ok(backdrop && inline && backdrop !== inline);
    assert.match(html, /<article>.*First paragraph.*<figure>.*Diagram.*Last paragraph/s);
    assert.ok(html.indexOf(backdrop) < html.indexOf("<article>"));
    form.set("action", "update");
    form.set("id", String(id));
    form.set("revision", "1");
    form.set("image", inline.split("/").pop());
    form.set("background", inline.split("/").pop());
    assert.equal((await submit()).status, 400);
    form.set("background", backdrop.split("/").pop());
    form.set("opacity", "28");
    assert.equal((await submit()).status, 200);
    assert.match(await read(path), /--photo-opacity:0.28/);
    form.set("background", new Blob([image]), "replace.png");
    assert.equal((await submit()).status, 409);
    assert.equal((await fetch(base + backdrop)).status, 200);
    form.set("revision", "2");
    assert.equal((await submit()).status, 200);
    assert.equal((await fetch(base + backdrop)).status, 404);
    const replacement = (await read(path)).match(/\/api\/photos\/\d+/)[0];
    form.set("revision", "3");
    form.set("background", "");
    assert.equal((await submit()).status, 200);
    assert.doesNotMatch(await read(path), /--photo-opacity/);
    assert.equal((await fetch(base + replacement)).status, 404);
    assert.equal((await fetch(base + inline)).status, 200);
    form.set("revision", "4");
    form.set("background", new Blob([image]), "again.png");
    assert.equal((await submit()).status, 200);
    const last = (await read(path)).match(/\/api\/photos\/\d+/)[0];
    form.set("revision", "5");
    form.set("action", "delete");
    assert.equal((await submit()).status, 204);
    assert.equal((await fetch(base + last)).status, 404);
    assert.equal((await fetch(base + inline)).status, 404);
  });

  await t.test("owner topics, standalone Society and destination-specific travel guides", async () => {
    const endpoint = "/api/life-topics";
    const topic = { name: "  Outdoors " };
    assert.equal((await post(endpoint, topic)).status, 403);
    assert.equal((await post(endpoint, topic, reader)).status, 403);
    assert.equal((await post(endpoint, topic, owner, "https://example.org")).status, 403);
    for (const name of ["", "a".repeat(41), "a\nb"]) {
      assert.equal((await post(endpoint, { name }, owner)).status, 400);
    }
    const result = await post(endpoint, topic, owner);
    assert.equal(result.status, 201);
    const { value } = await result.json();
    for (const name of ["outdoors", "养生", "Einwanderung"]) {
      assert.equal((await post(endpoint, { name }, owner)).status, 409);
    }
    const form = new FormData();
    form.set("action", "create");
    form.set("paragraph", "A paragraph");
    form.set("title", "An outdoor walk");
    form.set("category", "life");
    const submit = () => post("/api/posts", form, owner);
    form.set("topic", "custom-8888");
    assert.equal((await submit()).status, 400);
    form.set("topic", value);
    assert.equal((await submit()).status, 201);
    form.set("category", "society");
    assert.equal((await submit()).status, 400);
    form.delete("topic");
    form.set("title", "Society article");
    assert.equal((await submit()).status, 201);
    form.set("category", "travel");
    form.set("title", "Exploring Berlin");
    form.set("destination", "berlin");
    assert.equal((await submit()).status, 400);
    form.set("topic", "tips");
    form.set("destination", "unknown");
    assert.equal((await submit()).status, 400);
    form.set("destination", "berlin");
    const guide = await submit();
    assert.equal(guide.status, 201);
    const { id } = await guide.json();
    await start(secret);
    const life = await read("/knowledge/life?topic=" + value);
    assert.match(life, /Outdoors/);
    assert.match(life, /An outdoor walk/);
    assert.doesNotMatch(life, /Society article/);
    assert.doesNotMatch(await read("/knowledge/life?topic=wellness"), /An outdoor walk/);
    assert.match(await read("/knowledge/society"), /Society article/);
    assert.match(await read("/explore/map"), /Exploring Berlin/);
    assert.match(await read("/explore/map/berlin"), /Exploring Berlin/);
    assert.match(await read("/knowledge/travel?topic=tips"), /Exploring Berlin/);
    assert.doesNotMatch(await read("/knowledge/travel?topic=tips&destination=vik"), /Exploring Berlin/);
    assert.doesNotMatch(await read("/explore/map/vik"), /Exploring Berlin/);
    assert.match(await read("/knowledge/post/" + id), /href="\/explore\/map\/berlin"/);
    form.set("action", "update");
    form.set("id", String(id));
    form.set("revision", "1");
    form.set("destination", "vik");
    assert.equal((await submit()).status, 200);
    assert.doesNotMatch(await read("/explore/map/berlin"), /Exploring Berlin/);
    assert.match(await read("/explore/map/vik"), /Exploring Berlin/);
  });

  await t.test("category topics preserve old Life Tips links and isolate labels, filters and posts", async () => {
    const life = await read("/knowledge/life");
    assert.match(life, /href="\/knowledge\/life\?topic=custom-3"/);
    assert.match(life, /href="\/knowledge\/life\?topic=custom-17"/);
    const create = (category, name) => post("/api/topics/" + category, { name }, owner);
    assert.equal((await create("life", "Housing")).status, 409);
    assert.equal((await create("all", "Other")).status, 404);
    assert.equal((await create("it", "  ")).status, 400);
    assert.equal((await post("/api/topics/it", { name: "Other" }, reader)).status, 403);
    assert.equal((await post("/api/topics/it", { name: "Other" }, owner, "https://example.org")).status, 403);
    for (const name of ["旅行攻略", "Reisetipps", "Travel tips"]) {
      assert.equal((await create("travel", name)).status, 409);
    }

    const ids = new Set();
    for (const category of ["it", "travel", "investment", "society", "life"]) {
      const basePath = "/knowledge/" + category;
      const page = await (await fetch(base + basePath, { headers: { cookie: owner } })).text();
      assert.match(page, /＋ (?:<!-- -->)?Add topic/);
      assert.doesNotMatch(await read(basePath), /＋ (?:<!-- -->)?Add topic/);
      assert.equal((await create(category, "Alle Beiträge")).status, 409);
      const result = await create(category, "  Field   Notes ");
      assert.equal(result.status, 201);
      const { value } = await result.json();
      assert.equal((await create(category, "field notes")).status, 409);
      assert.ok(!ids.has(value));
      ids.add(value);
      const form = new FormData();
      form.set("action", "create");
      form.set("title", "Test article for " + category);
      form.set("paragraph", "Category-specific content");
      form.set("category", category);
      form.set("topic", value);
      const saved = await post("/api/posts", form, owner);
      assert.equal(saved.status, 201);
      const article = await read("/knowledge/post/" + (await saved.json()).id);
      assert.ok(article.includes('href="' + basePath + '?topic=' + value + '"'));
      form.set("category", category === "it" ? "travel" : "it");
      assert.equal((await post("/api/posts", form, owner)).status, 400);
      const filtered = await read(basePath + "?topic=" + value);
      assert.ok(filtered.includes("Test article for " + category));
      assert.doesNotMatch(filtered, /Exploring Berlin|Society article|An outdoor walk/);
      if (category !== "life") assert.doesNotMatch(filtered, /custom-17"/);
    }
    await start(secret);
    assert.match(await read("/knowledge/it"), /Field Notes/);
    assert.doesNotMatch(await read("/knowledge/life?topic=custom-17"), /Test article for life/);
  });

  await t.test("place pages show at most two photos including the built-in cover", async () => {
    const links = html => Array.from(html.matchAll(/<a [^>]*href="(\/(?:api\/photos\/\d+|images\/travel\/church\.jpeg))"/g), m => m[1]);
    for (const slug of ["vik", "munich"]) {
      const path = "/explore/map/" + slug;
      const endpoint = "/api/travel/" + slug;
      const cover = slug === "vik" ? ["/images/travel/church.jpeg"] : [];
      assert.deepEqual(links(await read(path)), cover);
      for (let n = cover.length; n < 5; n++) {
        assert.equal((await post(endpoint, upload, owner)).status, 204);
      }
      const first = await read(path);
      const second = await read(path + "?page=2");
      const last = await read(path + "?page=3");
      const all = [...links(first), ...links(second), ...links(last)];
      assert.deepEqual([links(first).length, links(second).length, links(last).length], [2, 2, 1]);
      assert.equal(new Set(all).size, 5);
      assert.deepEqual(all.slice(0, cover.length), cover);
      assert.match(first, /\?page=2#photos/);
      assert.doesNotMatch(last, /rel="next"/);
      assert.deepEqual(links(await read(path + "?page=-1")), links(first));
      assert.deepEqual(links(await read(path + "?page=999")), links(last));
      const remove = new FormData();
      remove.set("remove", all.at(-1).split("/").pop());
      assert.equal((await post(endpoint, remove, owner)).status, 204);
      assert.deepEqual(links(await read(path + "?page=3")), links(second));
    }
  });

  await t.test("portfolio is opt-in, place-bound and keeps the original when unlisted", async () => {
    const gallery = "/explore/photography";
    assert.doesNotMatch(await read(gallery), /\/api\/photos\/1"/);
    const feature = new FormData();
    feature.set("feature", "1");
    feature.set("caption", "View across Berlin");
    assert.equal((await post(path, feature, reader)).status, 403);
    assert.equal((await post("/api/travel/vik", feature, owner)).status, 400);
    assert.equal((await post(path, feature, owner)).status, 204);
    await start(secret);
    assert.match(await read("/"), /View across Berlin/);
    assert.match(await read(gallery), /View across Berlin/);
    feature.set("hide", "1");
    assert.equal((await post(path, feature, owner)).status, 204);
    assert.doesNotMatch(await read("/"), /View across Berlin/);
    assert.equal((await fetch(base + "/api/photos/1")).status, 200);
    feature.delete("hide");
    assert.equal((await post(path, feature, owner)).status, 204);
    upload.set("feature", "new");
    for (let n = 1; n <= 3; n++) {
      upload.set("caption", "Gallery item " + n);
      assert.equal((await post("/api/travel/vik", upload, owner)).status, 204);
    }
    const home = await read("/");
    assert.doesNotMatch(home, /View across Berlin/);
    assert.match(home, /Gallery item 3.*Gallery item 2.*Gallery item 1/s);
    assert.match(await read(gallery), /View across Berlin/);
  });

  await t.test("only owners can upload a selection to a single portfolio destination", async () => {
    const gallery = "/explore/photography";
    const view = async cookie => (await fetch(base + gallery, { headers: { cookie } })).text();
    const picker = /<input[^>]*type="file"[^>]*multiple/;
    assert.doesNotMatch(await read(gallery), picker);
    assert.doesNotMatch(await view(reader), picker);
    const form = await view(owner);
    assert.match(form, picker);
    for (const slug of ["munich", "mittenwald"]) assert.match(form, new RegExp('<option value="' + slug + '"'));
    assert.match(form, /<option value="place-[a-f0-9-]+"/);

    const path = "/api/travel/mittenwald";
    const item = new FormData();
    item.set("feature", "new");
    item.set("photo", new Blob([image]), "view.png");
    assert.equal((await post(path, item, reader)).status, 403);
    for (const caption of ["Karwendel at dusk", "Isar at dawn"]) {
      item.set("caption", caption);
      assert.equal((await post(path, item, owner)).status, 204);
    }
    for (const route of [gallery, "/explore/map/mittenwald"]) {
      const page = await read(route);
      assert.match(page, /Karwendel at dusk/);
      assert.match(page, /Isar at dawn/);
    }
    assert.doesNotMatch(await read("/explore/map/munich"), /Karwendel at dusk|Isar at dawn/);
  });

  const remove = new FormData();
  remove.set("remove", "1");
  assert.equal((await post(path, remove, reader)).status, 403);
  assert.equal((await post(path, remove, owner)).status, 204);
  assert.equal((await fetch(base + "/api/photos/1")).status, 404);
  assert.doesNotMatch(await read("/explore/photography"), /View across Berlin/);
  assert.equal((await post("/api/account", { action: "logout" }, owner)).status, 204);
  assert.equal((await post(path, note, owner)).status, 403);
  const beforeRotation = session(await account("login", "owner", secret));
  await start("");
  assert.equal((await post(path, note, beforeRotation)).status, 403);
  assert.equal((await account("login", "owner", secret)).status, 401);
  session(await account("login", "reader", "reader-password"));
});
