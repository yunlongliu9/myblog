"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import s from "./travel.module.css";

type Props = { photo: { id: number; slug: string; caption: string | null } };

export default function PortfolioForm({ photo }: Props) {
  const router = useRouter();
  const t = useTranslations("Home");
  const travel = useTranslations("Travel");
  const [status, setStatus] = useState("");
  const featured = photo.caption !== null;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    data.set("feature", String(photo.id));
    if (featured) data.set("hide", "1");
    setStatus("busy");
    try {
      const response = await fetch("/api/travel/" + photo.slug, { method: "POST", body: data });
      if (!response.ok) throw Error();
      form.reset();
      setStatus("saved");
      router.refresh();
    } catch {
      setStatus("error");
    }
  }

  return <form className={s.portfolio} onSubmit={submit}>
    {!featured && <input name="caption" aria-label={t("caption")} placeholder={t("caption")} maxLength={150} />}
    <button disabled={status === "busy"}>{featured ? t("hide") : t("feature")}</button>
    <span role="status">{status === "busy" ? "…" : status ? travel(status) : ""}</span>
  </form>;
}
