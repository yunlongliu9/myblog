import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { db } from "@/lib/db";
import type { Kind, Entry } from "@/lib/notebook";
import { currentUser } from "@/lib/session";
import Editor from "./Editor";
import s from "./notebook.module.css";

function Illustration({ score }: { score: boolean }) {
  return <svg className={s.art} viewBox="0 0 310 140" aria-hidden="true" fill="none" stroke="currentColor">
    {score ? <>
      {Array.from({ length: 5 }, (_, i) =>
        <path key={i} opacity=".35" transform={`translate(0 ${i * 8})`} d="M1 73 Q70 -8 146 50 T310 29" />)}
      <g transform="rotate(-12 152 80)" strokeWidth="2" strokeLinejoin="round">
        <path fill="var(--paper)" d="M48 51h193l20 18v41H66L48 92Z"/>
        <path d="M48 51l18 18h195M66 69v41M48 77l18 17h195M48 70l18 18h195"/>
        <path d="M85 76h155" opacity=".4"/>
        {Array.from({ length: 10 }, (_, i) =>
          <rect key={i} x={73+i*19} y="98" width="11" height="7" rx="1" fill="currentColor" />)}
      </g>
    </> : <>
      {[0, 1, 2, 3, 4].map(i => <path key={i} strokeWidth="2" opacity={1-i*.17}
        transform={`translate(0 ${i * 11})`} d="M1 79q25-15 51 0t51 0t51 0t51 0t51 0t51 0"/>)}
      <g strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="206" cy="51" r="13" />
        <path d="M58 67l64-45 54 37 22 10 69-12M90 73l34-25 34 25M131 55l14-17" />
      </g>
    </>}
  </svg>;
}

function pace(meters: number, minutes: number) {
  const seconds = Math.round(minutes * 6000 / meters);
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0") + " / 100 m";
}

type Query = Record<string, string | string[] | undefined>;
export default async function Notebook({ kind, query }: { kind: Kind; query: Query }) {
  const [user, t, home, locale] = await Promise.all([
    currentUser(), getTranslations("Notebook"), getTranslations("Home"), getLocale(),
  ]);
  const owner = user === "owner";
  const score = kind === "score";
  const section = score ? "harmonica" : "swimming";
  const path = "/explore/" + section;
  const search = typeof query.q === "string" ? query.q.trim().slice(0, 100) : "";
  const filter = `FROM notebook WHERE kind=? AND (visible=1 OR ?=1)
    AND instr(lower(title || ' ' || tag || ' ' || body), lower(?)) > 0`;
  const values = [kind, Number(owner), search];
  const count = Number(db().prepare("SELECT count(*) AS n " + filter).get(...values)?.n);
  const pages = Math.max(1, Math.ceil(count / 10));
  const page = typeof query.page === "string" && /^[1-9]\d*$/.test(query.page)
    ? Math.min(Number(query.page), pages) : 1;
  const entries = db().prepare(`SELECT id,day,title,tag,body,meters,minutes,visible,format,revision
    ${filter} ORDER BY day DESC,id DESC LIMIT 10 OFFSET ?`).all(...values, (page - 1) * 10) as Entry[];
  const formatDate = new Intl.DateTimeFormat(locale === "cn" ? "zh-CN" : locale, { dateStyle: "medium", timeZone: "UTC" });
  function href(n: number) {
    const params = new URLSearchParams();
    if (kind === "tip") params.set("tab", "tips");
    if (search) params.set("q", search);
    params.set("page", String(n));
    return path + "?" + params + "#entries";
  }

  return <main className={s.shell} data-section={section}>
    <header className={s.hero}>
      <div>
        <Link href="/#interests">← {home("interests")}</Link>
        <h1>{home(section)}</h1>
        <p>{t(section)}</p>
      </div>
      <Illustration score={score} />
    </header>
    <div className={s.bar}>
      {score ? <h2>{t("scores")}</h2> :
        <nav aria-label={home(section)}>
          <Link href={path} aria-current={kind === "swim" ? "page" : undefined}>{t("log")}</Link>
          <Link href={path + "?tab=tips"} aria-current={kind === "tip" ? "page" : undefined}>{t("tips")}</Link>
        </nav>}
      {owner && <Editor key={kind} kind={kind} />}
    </div>
    <section className={s.entries} id="entries">
      {(search || count > 0) && <form className={s.search} action={path} role="search">
        {kind === "tip" && <input type="hidden" name="tab" value="tips" />}
        <input key={search} name="q" type="search" defaultValue={search} maxLength={100}
          aria-label={t("search")} placeholder={t("search")} />
        <button>{t("find")}</button>
        {search && <Link href={path + (kind === "tip" ? "?tab=tips" : "")}>{t("clear")}</Link>}
      </form>}
      {!count && <p className={s.empty}>{search ? t("noMatches") : t("empty." + kind)}</p>}
      {entries.map(entry => <article key={entry.id} className={s.entry}>
        <div className={s.meta}>
          <time dateTime={entry.day}>{formatDate.format(new Date(entry.day))}</time>
          {owner && <small>{t(entry.visible ? "public" : "private")}</small>}
        </div>
        <div className={s.content}>
          <h3>{entry.title}</h3>
          {(entry.tag || entry.meters || entry.minutes) && <div className={s.metrics}>
            {entry.tag && <span>{entry.tag}</span>}
            {entry.meters && <span>{entry.meters} m</span>}
            {entry.minutes && <span>{entry.minutes} min</span>}
            {entry.meters && entry.minutes && <span>{pace(entry.meters, entry.minutes)}</span>}
          </div>}
          {entry.body && <p>{entry.body}</p>}
          {entry.format && <div className={s.links}>
            <a href={"/api/notebook/" + entry.id} target="_blank" rel="noopener">{t("open")} · {entry.format.toUpperCase()} ↗︎</a>
            <a href={`/api/notebook/${entry.id}?download=1`} download>{t("download")} ↓</a>
          </div>}
        </div>
        {owner && <Editor key={entry.revision} kind={kind} entry={{ ...entry }} />}
      </article>)}
      {pages > 1 && <nav className={s.pages}>
        {page > 1 && <Link href={href(page-1)} rel="prev">← {t("prev")}</Link>}
        <span>{page} / {pages}</span>
        {page < pages && <Link href={href(page+1)} rel="next">{t("next")} →</Link>}
      </nav>}
    </section>
  </main>;
}
