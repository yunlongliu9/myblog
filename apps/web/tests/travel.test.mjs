// Run after a standalone production build. Uses a throwaway SQLite database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import sharp from "sharp";

test("public reading, reserved owner, journal writes, session revocation and persistence", async t => {
  const dir = await mkdtemp(join(tmpdir(), "travel-test-"));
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
  await t.test("Knowledge posts enforce ownership, preserve order and clean up images", async () => {
    const submit = (data, cookie = owner) => post("/api/posts", data, cookie);
    const read = async path => (await fetch(base + path)).text();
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

  const remove = new FormData();
  remove.set("remove", "1");
  assert.equal((await post(path, remove, reader)).status, 403);
  assert.equal((await post(path, remove, owner)).status, 204);
  assert.equal((await fetch(base + "/api/photos/1")).status, 404);
  assert.equal((await post("/api/account", { action: "logout" }, owner)).status, 204);
  assert.equal((await post(path, note, owner)).status, 403);
  const beforeRotation = session(await account("login", "owner", secret));
  await start("");
  assert.equal((await post(path, note, beforeRotation)).status, 403);
  assert.equal((await account("login", "owner", secret)).status, 401);
  session(await account("login", "reader", "reader-password"));
});
