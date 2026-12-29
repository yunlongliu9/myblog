"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { duration, localeTag, type Detail } from "@/lib/conversations/model";
import { Badge, Cost, languageNames, useAction, useZone, When } from "../../shared";
import s from "../../chat.module.css";

function Conversation({ item, owner, busy, onSend }: {
  item: Detail; owner: boolean; busy: boolean; onSend: (body: string) => Promise<boolean>;
}) {
  const t = useTranslations("Chat");
  const locale = useLocale();
  const zone = useZone();
  const [draft, setDraft] = useState("");
  const log = useRef<HTMLDivElement>(null);
  const own = owner ? "owner" : "reader";
  const scroll = useRef(true);
  useEffect(() => {
    if (scroll.current && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [item.messages.length]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (await onSend(draft)) {
      setDraft("");
      scroll.current = true;
    }
  }
  const clock = new Intl.DateTimeFormat(localeTag(locale), { timeZone: zone, dateStyle: "short", timeStyle: "short" });
  return <section className={s.card}>
    <h2>{t("thread")}</h2>
    <p className={s.hint}>{t("chatHint")}</p>
    <div role="log" aria-label={t("thread")} className={s.log} ref={log} onScroll={event => {
      const el = event.currentTarget;
      scroll.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
    }}>
      {item.messages.map(msg => <div key={msg.id} className={s.bubble} data-own={msg.sender === own}>
        <small>{msg.sender === own ? t("you") : owner ? item.reader : "Yunlong"} · {clock.format(msg.created)}</small>
        <p>{msg.body}</p>
      </div>)}
    </div>
    {item.status === "confirmed" && <form onSubmit={submit} method="post" className={s.stack}>
      <textarea required maxLength={1500} placeholder={t("write")} aria-label={t("write")}
        rows={3} value={draft} disabled={busy} onChange={event => setDraft(event.target.value)} />
      <button className={s.primary} disabled={busy || !draft.trim()}>{t("send")} ↑</button>
    </form>}
  </section>;
}

export default function Thread({ initial, owner, now }: { initial: Detail; owner: boolean; now: number }) {
  const t = useTranslations("Chat");
  const [item, setItem] = useState(initial);
  const [time, setTime] = useState(now);
  const [url, setUrl] = useState("");
  const [response, setResponse] = useState("");
  const [offline, setOffline] = useState(false);
  const { busy, send, error } = useAction();
  const generation = useRef(0);
  const cursor = useRef(initial.messages.at(-1)?.id || 0);
  const { id, status, starts, cents } = item;
  const active = ["pending", "payment", "confirmed"].includes(status);
  const refresh = useCallback(async () => {
    const current = ++generation.current;
    try {
      const res = await fetch("/api/conversations/" + id + "?after=" + cursor.current, { cache: "no-store", signal: AbortSignal.timeout(12000) });
      if ([401, 403, 404].includes(res.status)) {
        window.location.replace("/ai/bookings");
        return;
      }
      if (!res.ok) throw Error();
      const next: Detail = await res.json();
      if (current !== generation.current) return;
      cursor.current = next.messages.at(-1)?.id ?? cursor.current;
      setItem(previous => ({ ...next, messages: previous.messages.concat(next.messages) }));
      setTime(Date.now());
      setOffline(false);
    } catch {
      if (current === generation.current) setOffline(true);
    }
  }, [id]);

  useEffect(() => {
    const poll = () => { if (!document.hidden) void refresh(); };
    const timer = window.setInterval(poll, status === "confirmed" || item.waiting ? 5000 : 12000);
    window.addEventListener("focus", poll);
    document.addEventListener("visibilitychange", poll);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", poll);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [refresh, status, item.waiting]);

  async function act(action: string, fields: Record<string, unknown> = {}) {
    const result = await send({ action, id, ...fields });
    if (result) await refresh();
    return Boolean(result);
  }

  const linkField = <label>{t("meeting")}<input type="url" maxLength={1500}
    placeholder="https://…" value={url} onChange={event => setUrl(event.target.value)} />
    <small className={s.muted}>{t("allowed")}</small></label>;
  const confirmed = status === "confirmed";
  return <main className={s.shell}>
    <Link href="/ai/bookings" className={s.link} prefetch={false}>← {t(owner ? "manage" : "mine")}</Link>
    <header className={s.top}>
      <div>
        <h1>{t("topicsList." + item.topic)}</h1>
        <p className={s.lead}><When starts={starts} /></p>
        <p className={s.hint}>30 min · {languageNames[item.language]} · <Cost cents={cents} /> · {owner ? item.reader : "Yunlong Liu"}</p>
      </div>
      <Badge status={status} />
    </header>
    {offline && <div role="status" className={s.alert}>{t("offline")}</div>}
    <div className={s.grid}>
      <section className={s.stack}>
        <div className={s.card}>
          <h2>{t("details")}</h2>
          {item.deadline > 0 && <p className={s.hint}>{t(status === "payment" ? "payBy" : "reviewBy")} <When starts={item.deadline} /></p>}
          {status === "pending" && !owner && <p>{t("waiting")}</p>}
          {item.note && <div className={s.text}><strong>{t("visitorNote")}</strong><p>{item.note}</p></div>}
          {owner && item.summary && <div className={s.text}><strong>{t("summary")}</strong><p>{item.summary}</p></div>}
          {item.response && <div className={s.text}><strong>{t("reply")}</strong><p>{item.response}</p></div>}
          {status === "payment" && (owner ? <p>{t("awaiting")}</p> : <>
            <p>{t("terms")}</p>
            {item.checkoutUrl ? <>
              <a className={s.primary} rel="noreferrer" href={item.checkoutUrl}>{t("pay")} · <Cost cents={cents} /> ↗</a>
              <button className={s.link} disabled={busy} onClick={() => act("check")}>{t("check")}</button>
            </> : <p>{t("processing")}</p>}
          </>)}
          {confirmed && <>
            {item.joinUrl ? <a href={item.joinUrl} target="_blank" rel="noopener noreferrer"
              className={s.primary}>{t("join")} ↗</a> : <p>{t("onlineChat")}</p>}
            <a className={s.secondary} href={"/api/conversations/" + item.id + "/calendar"} download>{t("calendar")} ↓</a>
          </>}
          {item.refund && <p role="status">{t("refund." + item.refund)}</p>}
          {owner && item.waiting && <p className={s.hint}>{t("sync")}</p>}
          {owner && item.issues.length > 0 && <>
            <p className={s.alert}>{t("issue")} · {item.issues.join(", ")}</p>
            {item.issues.includes("zoom") && <p>{t("zoomCheck")}</p>}
            <button disabled={busy} className={s.secondary} onClick={() => act("retry")}>{t("retry")}</button>
          </>}
          {active && time < starts && <button className={s.danger} disabled={busy} onClick={() => {
            if (window.confirm(t("cancelConfirm"))) void act("cancel");
          }}>{t("cancel")}</button>}
          {owner && confirmed && time >= starts + duration && <button className={s.secondary} disabled={busy}
            onClick={() => { if (window.confirm(t("finishConfirm"))) void act("complete"); }}>{t("finish")}</button>}
        </div>
        {confirmed && owner && !item.joinUrl && <div className={s.card}>
          {linkField}<button className={s.secondary} disabled={busy || !url.trim()} onClick={() => act("link", { url })}>
            {t("saveLink")}
          </button>
        </div>}
        <p className={s.hint}>{t("retention")}</p>
      </section>
      <div className={s.stack}>
        {owner && status === "pending" && <div className={s.card}>
          <h2>{t("reviewTitle")}</h2>
          <label>{t("reply")}<textarea rows={4} maxLength={600} value={response}
            placeholder={t("optional")} onChange={event => setResponse(event.target.value)} /></label>
          {linkField}
          <p className={s.hint}>{t(cents ? "paidReview" : "freeReview")}</p>
          <button disabled={busy} className={s.primary} onClick={() => act("approve", { response, url })}>
            {t(cents ? "approvePaid" : "approve")}
          </button>
          <button disabled={busy} className={s.danger} onClick={() => {
            if (window.confirm(t("declineConfirm"))) void act("decline", { response });
          }}>{t("decline")}</button>
        </div>}
        {(confirmed || item.messages.length > 0) && <Conversation owner={owner} item={item} busy={busy}
          onSend={body => act("message", { body })} />}
        {error}
      </div>
    </div>
  </main>;
}
