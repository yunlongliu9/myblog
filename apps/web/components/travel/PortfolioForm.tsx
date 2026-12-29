"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { Option } from "@/lib/knowledge";
import s from "./travel.module.css";

type Props = { places: Option[]; photo?: never } |
  { photo: { id: number; slug: string; caption: string | null }; places?: never };

export default function PortfolioForm({ photo, places }: Props) {
  const router = useRouter();
  const t = useTranslations("Home");
  const travel = useTranslations("Travel");
  const [status, setStatus] = useState("");
  const featured = photo && photo.caption !== null;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const slug = photo?.slug || String(data.get("place"));
    data.set("feature", photo ? String(photo.id) : "new");
    if (featured) data.set("hide", "1");
    setStatus("busy");
    try {
      const file = data.get("photo");
      if (file instanceof File && file.size > 12 * 1024 * 1024) throw Error();
      const response = await fetch("/api/travel/" + slug, { method: "POST", body: data });
      if (!response.ok) throw Error();
      form.reset();
      setStatus("saved");
      router.refresh();
    } catch {
      setStatus("error");
    }
  }

  return <form className={s.portfolio} onSubmit={submit}>
    {places && <>
      <label>{t("location")}
        <select name="place" required defaultValue="">
          <option value="" disabled>{t("choose")}</option>
          {places.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
        </select>
      </label>
      <label>{travel("formats")}
        <input type="file" name="photo" accept="image/jpeg,image/png,image/webp" required />
      </label>
    </>}
    {!featured && <input name="caption" aria-label={t("caption")} placeholder={t("caption")} maxLength={150} />}
    <button disabled={status === "busy"}>{featured ? t("hide") : photo ? t("feature") : t("upload")}</button>
    <span role="status">{status === "busy" ? "…" : status ? travel(status) : ""}</span>
  </form>;
}
