"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { Project } from "./github";
import Arrow from "./Arrow";
import s from "./projects.module.css";

export default function Repositories({ repos, profile }: { repos: Project[]; profile: string }) {
  const t = useTranslations("Projects");
  const locale = useLocale();
  const dates = new Intl.DateTimeFormat(locale === "cn" ? "zh-CN" : locale === "de" ? "de-DE" : "en-GB",
    { timeZone: "UTC", dateStyle: "medium" });
  const [query, setQuery] = useState("");
  const [language, setLanguage] = useState("");
  const languages = [...new Set(repos.map(repo => repo.language).filter(Boolean))].sort();
  const term = query.trim().toLowerCase();
  const matches = repos.filter(repo => (!language || repo.language === language) &&
    [repo.name, repo.description, repo.language].some(value => value.toLowerCase().includes(term)));

  return <section className={s.index}>
    <div className={s.toolbar}>
      <h2 aria-live="polite">{t("repositories")} <span>{matches.length}</span></h2>
      <div className={s.filters}>
        <label>
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>
          </svg>
          <input type="search" aria-label={t("search")} placeholder={t("search")}
            value={query} onChange={event => setQuery(event.target.value)} />
        </label>
        <select aria-label={t("languages")} value={language} onChange={event => setLanguage(event.target.value)}>
          <option value="">{t("languages")}</option>
          {languages.map(lang => <option key={lang}>{lang}</option>)}
        </select>
      </div>
    </div>
    {matches.map(repo => <a key={repo.name} className={s.row} href={profile + "/" + repo.name}
      target="_blank" rel="noopener noreferrer">
      <div className={s.info}>
        <strong>{repo.name}</strong>
        {repo.description && <p>{repo.description}</p>}
      </div>
      <span className={s.language} data-code={repo.language}>{repo.language}</span>
      <time dateTime={repo.pushed || undefined} title={t("pushed")}>
        {repo.pushed && dates.format(new Date(repo.pushed))}
      </time>
      <span className={s.arrow} aria-hidden="true"><Arrow /></span>
    </a>)}
    {!matches.length && <p className={s.notice}>{t("empty")}{" "}
      {(language || query) && <button onClick={() => { setLanguage(""); setQuery(""); }}>{t("reset")}</button>}
    </p>}
    <a className={s.more} href={profile + "?tab=repositories"} target="_blank" rel="noopener noreferrer">
      {t("all")} <Arrow />
    </a>
  </section>;
}
