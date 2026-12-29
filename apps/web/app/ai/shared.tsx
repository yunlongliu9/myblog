"use client";

import { useState, useSyncExternalStore } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  duration, formattedTime, horizon, localeTag, notice, price, type Config, type Status,
} from "@/lib/conversations/model";
import s from "./chat.module.css";

export const languageNames = { cn: "中文", en: "English", de: "Deutsch" };
const berlin = "Europe/Berlin";
const subscribe = () => () => {};
const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || berlin;

export function useZone() {
  return useSyncExternalStore(subscribe, localZone, () => berlin);
}

export function When({ starts }: { starts: number }) {
  const zone = useZone();
  const locale = useLocale();
  return <time dateTime={new Date(starts).toISOString()}>
    {formattedTime(starts, locale, zone)} · {zone}
    {zone !== berlin && <small className={s.muted}>{formattedTime(starts, locale, berlin)} · Berlin</small>}
  </time>;
}

export function Cost({ cents }: { cents: number }) {
  const t = useTranslations("Chat");
  const locale = useLocale();
  return cents ? price(cents, locale) : t("free");
}

export function Badge({ status }: { status: Status }) {
  const t = useTranslations("Chat.status");
  return <span className={s.badge} data-state={status}>{t(status)}</span>;
}

export function useAction() {
  const t = useTranslations("Chat.errors");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function send(fields: Record<string, unknown>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await fetch("/api/conversations", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(fields),
      });
      const data = await result.json();
      if (result.ok) return data as { id?: string };
      setError(t(data.error || "failed"));
    } catch {
      setError(t("failed"));
    } finally {
      setBusy(false);
    }
  }
  return { busy, send, error: error && <p role="alert" className={s.alert}>{error}</p> };
}

// Generate actual instants and format them locally. This skips missing hours on
// spring-forward days and distinguishes the two autumn occurrences by offset.
export function TimePicker({ now, starts, onChange }: {
  now: number; starts: number; onChange: (starts: number) => void;
}) {
  const t = useTranslations("Chat");
  const locale = useLocale();
  const zone = useZone();
  const ymd = new Intl.DateTimeFormat("sv-SE", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" });
  const min = Math.ceil((now + notice) / duration) * duration;
  const max = now + horizon;
  const [day, setDay] = useState("");
  const date = starts ? ymd.format(starts) : day || ymd.format(min);
  const midnight = Date.parse(date + "T00:00:00Z");
  const times = [];
  const clock = new Intl.DateTimeFormat(localeTag(locale), {
    timeZone: zone, hourCycle: "h23", hour: "2-digit", minute: "2-digit", timeZoneName: "shortOffset",
  });
  for (let time = midnight - 86400000; time < midnight + 2 * 86400000; time += duration) {
    if (time >= min && time <= max && ymd.format(time) === date) {
      times.push(<option key={time} value={time}>{clock.format(time)}</option>);
    }
  }
  return <div>
    <div className={s.pair}>
      <label>{t("day")}<input type="date" min={ymd.format(min)} max={ymd.format(max)}
        value={date} onChange={event => { setDay(event.target.value); onChange(0); }} /></label>
      <label>{t("time")}<select value={starts} onChange={event => onChange(Number(event.target.value))}>
        <option value="0">{t("choose")}</option>{times}
      </select></label>
    </div>
    <small className={s.muted}>{zone} · {t("range")}</small>
    {starts > 0 && zone !== berlin && <small className={s.muted}>{formattedTime(starts, locale, berlin)} · Berlin</small>}
  </div>;
}

export function Schedule({ options, now }: { options: Config; now: number }) {
  const t = useTranslations("Chat");
  const [starts, setStarts] = useState(0);
  const { busy, send, error } = useAction();
  async function update(data: Record<string, unknown>) {
    if (await send(data)) window.location.reload();
  }
  return <section className={s.card}>
    <h2>{t("schedule")}</h2>
    <label className={s.check}><input type="checkbox" checked={options.enabled} disabled={busy}
      onChange={event => update({ action: "preferences", enabled: event.target.checked, proposals: options.proposals })} />
      {t("accepting")}</label>
    <label className={s.check}><input type="checkbox" checked={options.proposals} disabled={busy}
      onChange={event => update({ action: "preferences", enabled: options.enabled, proposals: event.target.checked })} />
      {t("proposals")}</label>
    {options.enabled && !options.accepting && <p className={s.alert}>{t("settingsError")}</p>}
    <hr />
    <TimePicker now={now} starts={starts} onChange={setStarts} />
    <button className={s.primary} disabled={busy || !starts}
      onClick={() => update({ action: "offer", starts })}>＋ {t("offer")}</button>
    {error}
    {options.slots.length > 0 && <div className={s.slots}>
      {options.slots.map(slot => <div key={slot} className={s.row}>
        <When starts={slot} />
        <button className={s.link} disabled={busy}
          onClick={() => update({ action: "withdraw", starts: slot })}>{t("withdraw")}</button>
      </div>)}
    </div>}
    <details className={s.tools}><summary>{t("settings")}</summary>
      {(["calendar", "zoom", "mail", "stripe", "summary"] as const).map((key, index) =>
        <div key={key} className={s.row}>
          {["Google Calendar", "Zoom", "Resend", "Stripe", "Gemini"][index]}
          <span>{t(options[key] ? "configured" : "off")}</span>
        </div>)}
    </details>
  </section>;
}
