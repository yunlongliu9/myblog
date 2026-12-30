"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { countryCodes, validPoint } from "@/lib/places";
import type { Pin } from "./Atlas";
import s from "./travel.module.css";

type Candidate = Pin & { name: string; country: string; area: string };

type Props = {
  pin?: Pin;
  onPick: (pin: Pin) => void;
  initial: string;
  onCancel: () => void;
};

export default function AddPlace({ pin, onPick, initial, onCancel }: Props) {
  const t = useTranslations("Travel");
  const locale = useLocale();
  const [query, setQuery] = useState(initial);
  const [results, setResults] = useState<Candidate[]>([]);
  const [name, setName] = useState("");
  const [country, setCountry] = useState("");
  const [lookup, setLookup] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [duplicate, setDuplicate] = useState("");
  const options = useMemo(() => {
    const lang = locale === "cn" ? "zh-CN" : locale;
    const names = new Intl.DisplayNames(lang, { type: "region" });
    return countryCodes.map(code => ({ code, label: names.of(code) || code }))
      .sort((a,b) => a.label.localeCompare(b.label, lang));
  }, [locale]);

  function select(point: Pin) {
    onPick({ ...point, focus: true });
    setDuplicate("");
    setResults([]);
    setLookup("");
    setError("");
  }

  async function search(event: FormEvent) {
    event.preventDefault();
    const text = query.trim();
    if (!text || lookup === "busy") return;
    setResults([]);
    const pair = text.match(/^([+-]?\d+(?:\.\d+)?)\s*[,，]\s*([+-]?\d+(?:\.\d+)?)$/);
    if (pair) {
      const lat = Number(pair[1]), lng = Number(pair[2]);
      if (validPoint(lat, lng)) select({ lat, lng });
      else setLookup("badCoordinates");
      return;
    }
    setLookup("busy");
    try {
      const response = await fetch("/api/travel/lookup", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: text, locale }),
      });
      if (!response.ok) throw Error();
      const matches: Candidate[] = await response.json();
      setResults(matches);
      setLookup(matches.length ? "" : "noMatch");
    } catch {
      setLookup("lookupFailed");
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!pin || saving || !name.trim() || !country) return;
    setSaving(true);
    setError("");
    setDuplicate("");
    try {
      const response = await fetch("/api/travel", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, country, lat: pin.lat, lng: pin.lng }),
      });
      if (response.status === 409) setDuplicate((await response.json()).slug);
      else if (!response.ok) setError(response.status === 403 ? "loginAgain" : "saveFailed");
      else return window.location.replace("/explore/map/" + (await response.json()).slug);
    } catch {
      setError("saveFailed");
    }
    setSaving(false);
  }

  return <div className={s.create}>
    <header>
      <h2>{t("add")}</h2>
      <button type="button" disabled={saving} onClick={onCancel}>{t("cancel")}</button>
    </header>
    <p>{t("pickHint")}</p>
    <form className={s.find} onSubmit={search}>
      <input type="search" value={query} disabled={lookup === "busy" || saving}
        placeholder={t("lookup")} aria-label={t("lookup")} maxLength={150} required
        onChange={event => { setQuery(event.target.value); setLookup(""); setResults([]); }} />
      <button disabled={!query.trim() || lookup === "busy" || saving}>
        {lookup === "busy" ? "…" : t("find")}
      </button>
    </form>
    <small><a href="https://photon.komoot.io/" target="_blank" rel="noreferrer">Photon</a>
      {" · "}<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a></small>
    {lookup && lookup !== "busy" && <p role="status">{t(lookup)}</p>}
    {results.length > 0 && <div className={s.matches}>
      {results.map((point,i) => <button key={i} type="button" onClick={() => {
        setName(point.name);
        setCountry(point.country);
        setQuery(point.name);
        select({ lat: point.lat, lng: point.lng });
      }}>{point.name}<small>{point.area}</small></button>)}
    </div>}
    <form onSubmit={save} className={s.publish}>
      <label>{t("placeName")}
        <input required value={name} onChange={event => setName(event.target.value)} maxLength={100} />
      </label>
      <label>{t("country")}
        <select required value={country} onChange={event => setCountry(event.target.value)}>
          <option value="">{t("chooseCountry")}</option>
          {options.map(item => <option key={item.code} value={item.code}>{item.label}</option>)}
        </select>
      </label>
      <output aria-live="polite">{pin ? pin.lat.toFixed(5) + ", " + pin.lng.toFixed(5) : t("noPin")}</output>
      {duplicate && <Link className={s.external} href={"/explore/map/" + duplicate}>{t("existing")} →</Link>}
      {error && <p role="alert">{t(error)}</p>}
      <button type="submit" className={s.add} disabled={saving || !pin || !name.trim() || !country || lookup === "busy"}>
        {saving ? "…" : t("publish")}
      </button>
    </form>
  </div>;
}
