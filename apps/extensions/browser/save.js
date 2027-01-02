const shelf = "https://yunlongliu.tech/services/extensions/";

async function fetchJSON(url, credentials = "omit") {
  const response = await fetch(url, {credentials, redirect:"error", signal: AbortSignal.timeout(6500)});
  if (!response.ok) throw new Error("Unavailable");
  return response.json();
}

// Ask the player's API only on an explicit click. Never read or transmit cookies.
async function biliCaptions(url) {
  const match = url.pathname.match(/^\/video\/(BV[a-zA-Z0-9]{10}|av\d+)/);
  if (!match) return "";
  const id = match[1].startsWith("BV") ? "bvid="+match[1] : "aid="+match[1].slice(2);
  const api = "https://api.bilibili.com/x/";
  const info = await fetchJSON(api+"web-interface/view?"+id,"include");
  const part = Number(url.searchParams.get("p") || 1);
  const cid = info.data.pages[part-1].cid;
  const player = await fetchJSON(api+"player/v2?"+id+"&cid="+Number(cid), "include");
  const subs = player.data.subtitle.subtitles.filter(x => x.subtitle_url);
  const track = subs.find(x => x.lan.startsWith("zh")) || subs.find(x => x.lan.includes("zh")) || subs[0];
  const address = new URL(track.subtitle_url, "https://www.bilibili.com/");
  if (address.protocol !== "https:" || !address.hostname.endsWith(".hdslb.com")) return "";
  const cc = await fetchJSON(address.href);
  const clock = t => new Date(Math.round(t*1000)).toISOString().slice(11,23);
  return cc.body.map(x => clock(x.from)+" --> "+clock(x.to)+"\n"+x.content).join("\n\n");
}

function capturePage() {
  const selected = getSelection()?.toString().trim();
  if (selected) return selected;
  const host = location.hostname;
  if (/(^|\.)xiaohongshu\.com$/.test(host) && !document.querySelector("video")) {
    return document.querySelector("#detail-desc, .note-content .desc")?.innerText;
  }
  if (/(^|\.)zhihu\.com$/.test(host)) {
    return document.querySelector(".Post-RichText, .RichContent-inner .RichText")?.innerText;
  }
  if (/(^|\.)(x|twitter)\.com$/.test(host)) {
    const id = location.pathname.match(/\/status\/(\d+)/)?.[1];
    if (id) return document.querySelector('article a[href$="/status/'+id+'"] time')
      ?.closest("article")?.querySelector('[data-testid="tweetText"]')?.innerText;
  }
  return "";
}

chrome.action.onClicked.addListener(async tab => {
  if (!tab.url || !/^https?:/.test(tab.url) || tab.url.startsWith(shelf)) {
    await chrome.tabs.create({url:shelf});
    return;
  }
  const url = new URL(tab.url);
  let text = "";
  try {
    const [page] = await chrome.scripting.executeScript({target:{tabId:tab.id}, func:capturePage});
    text = page?.result || "";
    if (!text && /(^|\.)bilibili\.com$/.test(url.hostname)) text = await biliCaptions(url);
  } catch { /* The server can still process the original link. */ }
  const key = crypto.randomUUID();
  const draft = {name:tab.title || "", url:tab.url, text:text.length <= 2000000 ? text : ""};
  await chrome.storage.session.set({[key]:draft});
  await chrome.tabs.create({url:shelf + "#capture=" + key});
});

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!sender.url?.startsWith(shelf) || !/^[a-f0-9-]{36}$/.test(message.key)) return;
  chrome.storage.session.get(message.key).then(async data => {
    await chrome.storage.session.remove(message.key);
    respond(data[message.key]);
  });
  return true;
});
