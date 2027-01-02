import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

function harness(text, fetch) {
  const values = {};
  const urls = [];
  let click, receiver;
  const chrome = {
    action: {onClicked: {addListener(handler) {click = handler;}}},
    runtime: {onMessage: {addListener(handler) {receiver = handler;}}},
    storage: {session: {
      async get(k) {return {[k]:values[k]};},
      async remove(k) {delete values[k];},
      async set(obj) {Object.assign(values,obj);}
    }},
    scripting: {executeScript: async () => [{result:text}]},
    tabs: {create: async ({url}) => urls.push(url)}
  };
  const script = readFileSync(new URL("../browser/save.js",import.meta.url), "utf8");
  vm.runInNewContext(script,{URL,chrome,crypto,fetch,AbortSignal});
  return {values,urls,click,receiver};
}

test("selection stays in a one-use draft until the owner confirms", async () => {
  const h = harness("private selection");
  const url = "https://x.com/author/status/23";
  await h.click({url, title:"Thread",id:12});
  assert.equal(h.urls.length,1);
  assert.match(h.urls[0],/^https:\/\/yunlongliu\.tech\/services\/extensions\/#capture=[a-f0-9-]{36}$/);
  const key=h.urls[0].split("=")[1];
  assert.equal(h.receiver({key},{url:"https://another.example/"},()=>assert.fail()),undefined);
  const draft = await new Promise(resolve=>h.receiver({key},{url:h.urls[0]},resolve));
  assert.equal(draft.text, "private selection");
  assert.equal(draft.url,url);
  assert.equal(h.values[key],undefined);
});

test("Bilibili active tab captures the chosen part, without transferring credentials",async () => {
  const payloads = [{data:{pages:[{cid:1},{cid:2}]}},
    {data:{subtitle:{subtitles:[{lan:"zh-CN",subtitle_url:"//aisubtitle.hdslb.com/demo"}]}}},
    {body:[{from:0.1,to:2.4,content:"测试字幕"}]}];
  const calls = [];
  const h = harness("",async (url,options)=>{
    calls.push([url,options.credentials]);
    return {ok:true, json:async ()=>payloads.shift()};
  });
  await h.click({url:"https://www.bilibili.com/video/BV17x411w7KC/?p=2",title:"Test",id:7});
  assert.match(calls[1][0],/cid=2$/);
  assert.equal(calls[2][1],"omit");
  const draft = Object.values(h.values)[0];
  assert.match(draft.text,/00:00:00.100 --> 00:00:02.400\n测试字幕/);
  assert.deepEqual(Object.keys(draft).sort(),["name","text","url"]);
});

test("blocked subtitles preserve the bookmark and never follow a foreign subtitle URL",async () => {
  let calls = 0;
  const h=harness("",async () => {
    calls++;
    return {ok:true,json:async ()=>({data:{pages:[{cid:1}],subtitle:{subtitles:[{lan:"zh-CN",subtitle_url:"//other.example/asr"}]}}})};
  });
  await h.click({url:"https://www.bilibili.com/video/BV17x411w7KC/",id:9});
  assert.equal(calls,2);
  assert.equal(Object.values(h.values)[0].text,"");
});
