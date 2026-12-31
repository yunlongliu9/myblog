"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { Category } from "@/lib/knowledge";
import s from "./knowledge.module.css";

export default function AddTopic({ category }: { category: Category }) {
  const router = useRouter();
  const t = useTranslations("Knowledge");
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = new FormData(event.currentTarget).get("name");
    setStatus("busy");
    try {
      const result = await fetch("/api/topics/" + category, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }),
      });
      if (!result.ok) return setStatus(result.status === 409 ? "duplicate" : "topicError");
      router.push("/knowledge/" + category + "?topic=" + (await result.json()).value);
      setStatus("");
      setOpen(false);
    } catch {
      setStatus("topicError");
    }
  }

  if (!open) return <button type="button" onClick={() => setOpen(true)}>＋ {t("addTopic")}</button>;
  return <form className={s.addTopic} onSubmit={submit}>
    <input required autoFocus name="name" maxLength={40} aria-label={t("topic")} placeholder={t("topic")} />
    <button className={s.primary} disabled={status === "busy"}>{t("addTopic")}</button>
    <button type="button" disabled={status === "busy"} onClick={() => {
      setOpen(false);
      setStatus("");
    }}>{t("cancel")}</button>
    {status && status !== "busy" && <span role="alert">{t(status)}</span>}
  </form>;
}
