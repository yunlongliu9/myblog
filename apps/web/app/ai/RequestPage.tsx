"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { languages, topics, validTime, type Config, type Language, type Topic } from "@/lib/conversations/model";
import { Cost, languageNames, Schedule, TimePicker, useAction, When } from "./shared";
import s from "./chat.module.css";

const paths = {
  growth: "M12 21C9 15 2 14 2 8a5 5 0 0 1 10-1 5 5 0 0 1 10 1c0 6-7 7-10 13ZM5 12h4l2-3 2 6 2-3h4",
  abroad: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM2 12h20M12 2c-6 6-6 14 0 20 6-6 6-14 0-20Z",
  finance: "M3 3v18h18M6 15l5-6 4 3 6-7M15 5h6v6",
  career: "M4 7h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V9q0-2 2-2ZM8 7V5q0-2 2-2h4q2 0 2 2v2M2 12q10 4 20 0M12 13v3",
  open: "M22 11a10 9 0 0 1-13 8.6L3 22l1.5-5A10 9 0 1 1 22 11ZM7 11h.5m4.2 0h.6m4.2 0h.5",
};

type Props = { role: "owner" | "guest" | "reader"; options: Config; now: number };
const selectionKey = "conversation-selection";

export default function RequestPage({ role, options, now }: Props) {
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations("Chat");
  const nav = useTranslations("Navbar");
  const [topic, setTopic] = useState<Topic>("growth");
  const [language, setLanguage] = useState<Language>(locale as Language);
  const [starts, setStarts] = useState(0);
  const [note, setNote] = useState("");
  const { busy, send, error } = useAction();
  const hasSlots = options.slots.length > 0;
  const [custom, setCustom] = useState(!hasSlots);
  const owner = role === "owner";
  const guest = role === "guest";

  function remember() {
    try {
      sessionStorage.setItem(selectionKey, JSON.stringify({ topic, language, starts, until: Date.now() + 1800000 }));
    } catch { /* Sign-in still works if browser storage is disabled. */ }
  }

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        const saved = JSON.parse(sessionStorage.getItem(selectionKey) || "null");
        sessionStorage.removeItem(selectionKey);
        if (!saved || saved.until < Date.now() || role !== "reader") return;
        if (topics.includes(saved.topic)) setTopic(saved.topic);
        if (languages.includes(saved.language)) setLanguage(saved.language);
        const offered = options.slots.includes(saved.starts);
        if ((offered || options.proposals) && validTime(saved.starts, Date.now())) {
          setCustom(!offered);
          setStarts(saved.starts);
        }
      } catch { /* Nothing to restore. */ }
    });
    return () => cancelAnimationFrame(frame);
  }, [options, role]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const result = await send({ action: "request", topic, locale, language, starts, cents: options.cents,
      note, consent: data.has("consent"), ai: data.has("ai"), email: data.get("email") || "" });
    if (result?.id) router.push("/ai/bookings/" + result.id);
  }

  return <main className={s.shell}>
    <header className={s.top}>
      <div>
        <span className={s.kicker}><span />{t("online")} · 30 min{options.accepting && <> · <Cost cents={options.cents} /></>}</span>
        <h1>{nav("ai")}</h1>
        <p className={s.lead}>{t("intro")}</p>
      </div>
      {!guest && <Link className={s.secondary} href="/ai/bookings" prefetch={false}>
        {t(owner ? "manage" : "mine")} <span aria-hidden>→</span>
      </Link>}
    </header>
    <div className={s.grid}>
      <section>
        <h2 className={s.sub}>{t(owner ? "topics" : "pick")}</h2>
        <div className={s.topics}>
          {topics.map(key => <button key={key} type="button" className={s.topic}
            aria-pressed={topic === key} onClick={() => setTopic(key)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.55"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={paths[key]} /></svg>
            <span><strong>{t("topicsList." + key)}</strong><small>{t("examples." + key)}</small></span>
            <i aria-hidden />
          </button>)}
        </div>
        <p className={s.foot}>{t("scope")}</p>
      </section>
      {owner ? <Schedule options={options} now={now} /> :
        <form className={s.card} onSubmit={submit} method="post">
          <h2>{t("request")}</h2>
          {!options.accepting || (!hasSlots && !options.proposals) ? <p>{t("closed")}</p> : <>
            <p className={s.hint}>{t("review")}</p>
            {hasSlots && <div className={s.slots}>
              {options.slots.map(slot => <button key={slot} type="button" className={s.choice}
                aria-pressed={slot === starts} onClick={() => { setStarts(slot); setCustom(false); }}>
                <When starts={slot} />
              </button>)}
            </div>}
            {options.proposals && hasSlots && <label className={s.check}>
              <input type="checkbox" checked={custom}
                onChange={event => { setCustom(event.target.checked); setStarts(0); }} />{t("another")}
            </label>}
            {options.proposals && custom && <TimePicker starts={starts} now={now} onChange={setStarts} />}
            <fieldset>
              <legend>{t("language")}</legend>
              <div className={s.segment}>
                {languages.map(key => <button type="button" className={s.choice} key={key}
                  aria-pressed={language === key} onClick={() => setLanguage(key)}>{languageNames[key]}</button>)}
              </div>
            </fieldset>
            {guest ? <>
              <hr />
              <Link className={s.primary} href="/login?next=chat" onClick={remember}>{t("signIn")} →</Link>
              <Link className={s.link} href="/register?next=chat" onClick={remember}>{t("signUp")}</Link>
            </> : <>
              <label>{t("note")}<textarea rows={3} maxLength={600} value={note}
                onChange={event => setNote(event.target.value)} placeholder={t("noteHint")} /></label>
              {options.mail && <label>{t("email")}<input type="email" name="email" maxLength={254} autoComplete="email" /></label>}
              {options.summary && note.trim() && <label className={s.check}>
                <input type="checkbox" name="ai" />{t("ai")}
              </label>}
              <div className={s.hint}>{t("privacy")}{options.cents > 0 && " " + t("terms")}</div>
              <label className={s.check}><input name="consent" type="checkbox" required />{t("consent")}</label>
              {error}
              <button className={s.primary} disabled={busy || !starts}>{t("submit")} →</button>
            </>}
          </>}
        </form>}
    </div>
  </main>;
}
