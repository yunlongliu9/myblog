"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { countryName, label, type Place, type Country } from "@/lib/places";
import Atlas, { type Pin } from "./Atlas";
import AddPlace from "./AddPlace";
import styles from "./travel.module.css";

function normalize(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

export default function TravelMap({ places, owner, initialCountry, children }: {
  places: Place[]; owner: boolean; initialCountry: Country | null; children: React.ReactNode;
}) {
  const countries = [...new Set(places.map(place => place.country))];
  const [adding, setAdding] = useState(false);
  const [pin, setPin] = useState<Pin>();
  const locale = useLocale();
  const t = useTranslations("Travel");
  const nav = useTranslations("Navbar");
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<Country | null>(initialCountry);
  const [highlight, setHighlight] = useState("");
  const filter = normalize(query.trim());
  const results = useMemo(() => places.filter(p => normalize([
    countryName(p.country, locale), p.country, p.local, p.en, p.cn, p.de, p.slug,
  ].join(" ")).includes(filter)), [filter, locale, places]);
  const visible = useMemo(() => active ? results.filter(p => p.country === active) : results, [active, results]);

  return (
    <main className={styles.main}>
      <div className={styles.heading}>
        <h1>{nav("map")}</h1>
        <div className={styles.stats}>
          <span><b>{countries.length}</b> {t("countries")}</span>
          <span><b>{places.length}</b> {t("places")}</span>
        </div>
      </div>
      <div className={styles.spread}>
        <Atlas points={visible} highlight={highlight} onPick={owner && adding ? setPin : undefined} pin={pin} />
        <aside className={styles.index}>
          {owner && adding ? <AddPlace pin={pin} onPick={setPin} initial={query} onCancel={() => {
            setAdding(false);
            setPin(undefined);
          }} /> : <>
            {owner && <button className={styles.add} onClick={() => setAdding(true)}>
              <span aria-hidden="true">＋</span> {t("add")}
            </button>}
            <label className={styles.search}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                <circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>
              </svg>
              <input type="search" placeholder={t("search")} aria-label={t("search")} value={query}
                onChange={event => { setQuery(event.target.value); setActive(null); }} />
            </label>
            <div className={styles.scroll}>
              {!results.length && <p className="p-5">{t("empty")}</p>}
              {countries.map(code => {
                const list = results.filter(p => p.country === code);
                if (!list.length) return null;
                const open = active === code || (!!filter && !active);
                return <section key={code}>
                  <button aria-expanded={open} className={styles.country}
                    onClick={() => setActive(active === code ? null : code)}>
                    <span>{code}</span>{countryName(code, locale)}
                    <small>{list.length}</small><i aria-hidden="true">⌄</i>
                  </button>
                  {open && list.map(p =>
                    <Link key={p.slug} href={"/explore/map/" + p.slug} prefetch={false}
                      onMouseEnter={() => setHighlight(p.slug)} onFocus={() => setHighlight(p.slug)}
                      onMouseLeave={() => setHighlight("")} onBlur={() => setHighlight("")}
                      className={styles.stop}>{label(p, locale)} <span>→</span></Link>
                  )}
                </section>;
              })}
            </div>
          </>}
        </aside>
      </div>
      {children}
    </main>
  );
}
