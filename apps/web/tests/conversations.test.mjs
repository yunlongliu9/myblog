import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as wait } from "node:timers/promises";
import Stripe from "stripe";

const path = "/api/conversations";
const slot = 3600000;
const starts = (Math.floor(Date.now() / slot) + 32) * slot;
const request = {
  action: "request", topic: "abroad", language: "de", locale: "cn",
  note: "Private note for host", starts, cents: 0, consent: true,
};

async function setup(t, config = {}) {
  const dir = await mkdtemp(join(tmpdir(), "appointment-"));
  const secret = randomUUID();
  const host = "127.0.0.1";
  const probe = createServer().listen(0, host);
  await once(probe, "listening");
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  const base = "http://" + host + ":" + port;
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("CHAT_")));
  const server = spawn(process.execPath, ["--import", "./tests/chat-providers.mjs", ".next/standalone/apps/web/server.js"], {
    env: { ...env, ...config, HOSTNAME:host, PORT:String(port), BLOG_DATA_DIR:dir, BLOG_OWNER_PASSWORD:secret },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const sql = new DatabaseSync(join(dir, "blog.sqlite"));
  t.after(async () => {
    sql.close();
    if (server.exitCode === null && !server.signalCode) {
      const exit = once(server, "exit");
      server.kill();
      await exit;
    }
    await rm(dir, { recursive:true, force:true });
  });
  let logs = "";
  server.stdout.on("data", chunk => { logs += chunk; });
  for (let i=0; i<100 && !logs.includes("Ready"); i++) await wait(100);
  assert.match(logs,/Ready/);

  async function post(cookie, fields, status = 200, url = path, origin = base) {
    const res = await fetch(base + url, {
      method: "POST", headers: { origin, cookie, "content-type":"application/json" }, body: JSON.stringify(fields),
    });
    const data = status === 204 && res.ok ? res.headers.get("set-cookie").split(";")[0] : await res.json();
    assert.equal(res.status, status, JSON.stringify(data));
    return data;
  }
  const login = name => post("", { name, password:secret, action:name === "owner" ? "login" : "register" }, 204, "/api/account");
  const owner = await login("owner"), user = await login("guest1"), other = await login("guest2");
  const read = (cookie, id) => fetch(base + path + "/" + id, { headers:{cookie} });
  async function detail(cookie, id) {
    const res = await read(cookie, id);
    assert.equal(res.status,200);
    assert.match(res.headers.get("cache-control"), /no-store/);
    return res.json();
  }
  async function drained(id) {
    for (let i=0; i<100; i++) {
      const row = await detail(owner,id);
      assert.deepEqual(row.issues, []);
      if (!row.waiting) return row;
      await wait(60);
    }
    assert.fail("Provider jobs never drained");
  }
  async function calls() {
    return (await readFile(join(dir,"provider.log"),"utf8")).trim().split("\n").map(row => JSON.parse(row));
  }
  return { owner, user, other, sql, post, read, detail, drained, base, calls };
}

test("time selection, authorization, privacy, chat and cancellation", async t => {
  const { owner,user,other,post,read,detail,base } = await setup(t);
  await post("",request,401);
  await post(user,request,403,path,"https://other.invalid");
  await post(user,{action:"offer",starts},403);
  await post(owner,request,403);
  await post(user,{...request,consent:false},400);
  await post(user,{...request,ai:true},400);
  await post(user,{...request,starts:starts+1},409);
  await post(owner,{action:"preferences",enabled:false,proposals:true});
  await post(user,request,409);
  await post(owner,{action:"preferences",enabled:true,proposals:false});
  await post(user,request,409);
  await post(owner,{action:"offer",starts});
  await post(owner,{action:"withdraw",starts});
  await post(user,request,409);
  await post(owner,{action:"offer",starts});
  const { id } = await post(user,request);
  await post(other,request,409);
  assert.equal((await read(other,id)).status,404);
  assert.equal((await read("",id)).status,401);
  await post(other,{action:"cancel",id},404);
  await post(user,{action:"approve",id},403);
  await post(user,{action:"message",id,body:"too soon"},400);
  await post(owner,{action:"approve",id,url:"https://zoom.us.example.org/meeting"},400);
  await post(owner,{action:"approve",id,response:"Welcome",url:"https://meet.google.com/test"});
  await post(owner,{action:"approve",id},409);
  await post(owner,{action:"complete",id},409);
  const item = await detail(user,id);
  assert.equal(item.status,"confirmed");
  assert.equal(item.joinUrl,"https://meet.google.com/test");
  assert.equal(item.response,"Welcome");
  assert.equal((await read(other,id+"/calendar")).status,404);
  assert.match(await (await read(user,id+"/calendar")).text(),/BEGIN:VEVENT[\s\S]*DTEND:/);
  await post(user,{action:"message",id,body:"private hello",sender:"owner"});
  await post(other,{action:"message",id,body:"hidden"},404);
  await post(owner,{action:"message",id,body:"Hi!"});
  const { messages } = await detail(user,id);
  assert.deepEqual(messages.map(m=>m.sender),["reader","owner"]);
  assert.deepEqual((await detail(user,id+"?after="+messages[0].id)).messages,[messages[1]]);
  assert.deepEqual((await detail(user,id+"?after="+messages[1].id)).messages,[]);
  async function html(cookie,suffix) {
    return (await fetch(base+"/ai/bookings"+suffix,{headers:{cookie}})).text();
  }
  assert.match(await html(owner,""),new RegExp(id));
  assert.doesNotMatch(await html(other,""),new RegExp(id));
  assert.match(await html(owner,"/"+id),/private hello/);
  assert.doesNotMatch(await html(other,"/"+id),/private hello|Private note for host/);
  await post(user,{action:"cancel",id});
  assert.equal((await detail(user,id)).joinUrl,"");
  assert.equal((await read(owner,id+"/calendar")).status,404);
  await post(user,{action:"message",id,body:"late"},400);
  const next = await post(other,request);
  await post(owner,{action:"decline",id:next.id,response:"Unavailable"});
  assert.equal((await detail(other,next.id)).status,"declined");
});

test("expiry releases the time, completed chats become read-only and old messages are purged", async t => {
  const {owner,user,post,detail,sql} = await setup(t);
  const first = await post(user,request);
  sql.prepare("UPDATE bookings SET deadline=1 WHERE id=?").run(first.id);
  const {id} = await post(user,request);
  assert.equal((await detail(user,first.id)).status,"expired");
  await post(owner,{action:"approve",id});
  await post(user,{action:"message",id,body:"delete after retention"});
  sql.prepare("UPDATE bookings SET starts=? WHERE id=?").run(Date.now()-slot,id);
  await post(owner,{action:"complete",id});
  assert.equal((await detail(user,id)).status,"completed");
  await post(user,{action:"message",id,body:"late"},400);
  sql.prepare("UPDATE bookings SET starts=1 WHERE id=?").run(id);
  await post(owner,{action:"offer",starts:starts+slot});
  assert.equal(sql.prepare("SELECT count(*) AS n FROM chat_messages").get().n,0);
  assert.equal(sql.prepare("SELECT id FROM bookings WHERE id=?").get(id),undefined);
});

test("pricing requires a complete Stripe setup", async t => {
  const {user,post} = await setup(t,{CHAT_PRICE_CENTS:"2500"});
  await post(user,request,409);
  await post(user,{...request,cents:2500},409);
});

test("simulated providers, signed payment, duplicate and late callbacks, cancellation and refund", async t => {
  const secret = randomUUID();
  const { owner,user,post,detail,drained,base,calls } = await setup(t,{
    CHAT_SITE_URL:"https://example.org", CHAT_STRIPE_SECRET:"sk_test_fixture",
    CHAT_STRIPE_WEBHOOK_SECRET:secret, CHAT_PRICE_CENTS:"2500",
    CHAT_GOOGLE_CLIENT_ID:"test", CHAT_GOOGLE_CLIENT_SECRET:"test", CHAT_GOOGLE_REFRESH_TOKEN:"test",
    CHAT_GEMINI_KEY:"test", CHAT_GEMINI_MODEL:"test",
    CHAT_RESEND_KEY:"test", CHAT_EMAIL_FROM:"mail@example.org", CHAT_OWNER_EMAIL:"host@example.org",
    CHAT_ZOOM_ACCOUNT_ID:"test", CHAT_ZOOM_CLIENT_ID:"test", CHAT_ZOOM_CLIENT_SECRET:"test", CHAT_ZOOM_HOST:"test",
  });
  const stripe = new Stripe("sk_test_fixture");
  async function paid(id, signed=true, amount=2500) {
    const session = {
      id:"cs_test_"+id, client_reference_id:id, mode:"payment", payment_status:"paid",
      currency:"eur", amount_total:amount, metadata:{chat_id:id}, payment_intent:"pi_"+id,
    };
    const payload = JSON.stringify({object:"event",type:"checkout.session.completed",data:{object:session}});
    const signature = stripe.webhooks.generateTestHeaderString({payload,secret:signed?secret:"wrong"});
    return fetch(base+path+"/webhook",{method:"POST",headers:{"stripe-signature":signature},body:payload});
  }
  await post(owner,{action:"offer",starts:starts+slot/2},409);
  await post(user,request,409);
  const {id} = await post(user,{...request,cents:2500,email:"guest@example.org",ai:true});
  assert.equal((await drained(id)).summary,"Owner-only summary");
  assert.equal((await detail(user,id)).summary,"");
  await post(owner,{action:"approve",id});
  const approved = await drained(id);
  assert.equal(approved.status,"payment");
  assert.equal(approved.checkoutUrl,"");
  assert.match((await detail(user,id)).checkoutUrl,/checkout\.stripe\.com/);
  await post(user,{action:"check",id});
  assert.equal((await paid(id,false)).status,400);
  assert.equal((await paid(id,true,100)).status,400);
  assert.equal((await detail(user,id)).status,"payment");
  assert.equal((await paid(id)).status,204);
  assert.equal((await paid(id)).status,204);
  const confirmed = await drained(id);
  assert.equal(confirmed.status,"confirmed");
  assert.equal(confirmed.joinUrl,"https://zoom.us/j/12345");
  assert.doesNotMatch(JSON.stringify(confirmed),/private-host-token/);
  await post(user,{action:"cancel",id});
  assert.equal((await drained(id)).refund,"done");
  const late = await post(user,{...request,cents:2500});
  await post(owner,{action:"approve",id:late.id});
  await drained(late.id);
  await post(owner,{action:"cancel",id:late.id});
  await drained(late.id);
  assert.equal((await paid(late.id)).status,204);
  assert.equal((await drained(late.id)).refund,"done");
  assert.equal((await detail(user,late.id)).status,"cancelled");
  const requests = await calls();
  const sent = host => requests.filter(row=>row.hostname===host);
  assert.equal(sent("generativelanguage.googleapis.com").length,1);
  assert.equal(sent("api.zoom.us").filter(r=>r.method==="POST").length,1);
  assert.equal(sent("api.zoom.us").filter(r=>r.method==="DELETE").length,1);
  assert.equal(requests.filter(r=>r.pathname.endsWith("/events") && r.method==="POST").length,1);
  assert.equal(sent("www.googleapis.com").filter(r=>r.method==="DELETE").length,1);
  assert.equal(requests.filter(r=>r.pathname==="/v1/refunds").length,2);
  assert.ok(sent("api.resend.com").some(r=>r.data.to[0]==="guest@example.org"));
  assert.ok(sent("api.resend.com").some(r=>r.data.to[0]==="host@example.org"));
  assert.doesNotMatch(JSON.stringify(requests.filter(r=>r.hostname!=="generativelanguage.googleapis.com")),/Private note/);
});

test("a failed Zoom job is owner-only and a manual link restores the meeting", async t => {
  const { owner,user,post,detail,base,calls } = await setup(t,{
    CHAT_ZOOM_ACCOUNT_ID:"test", CHAT_ZOOM_CLIENT_ID:"test", CHAT_ZOOM_CLIENT_SECRET:"test", CHAT_ZOOM_HOST:"unavailable",
  });
  const {id} = await post(user,request);
  await post(owner,{action:"approve",id});
  for (let i=0; i<50 && (await detail(owner,id)).waiting; i++) await wait(60);
  assert.deepEqual((await detail(owner,id)).issues,["zoom"]);
  assert.deepEqual((await detail(user,id)).issues,[]);
  assert.equal((await calls()).filter(c=>c.hostname==="api.zoom.us").length,1);
  const admin = await fetch(base+"/ai/bookings",{headers:{cookie:owner}});
  assert.match(await admin.text(),/Check failed tasks/);
  const url = "https://meet.jit.si/appointment";
  await post(user,{action:"link",id,url},403);
  await post(owner,{action:"link",id,url});
  assert.equal((await detail(user,id)).joinUrl,url);
  assert.deepEqual((await detail(owner,id)).issues,[]);
});
