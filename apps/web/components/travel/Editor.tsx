"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import styles from "./travel.module.css";

function useTravelForm(slug: string) {
  const router = useRouter();
  const t = useTranslations("Travel");
  const [status, setStatus] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    if (data.has("remove") && !confirm(t("confirm"))) return;
    const files = data.getAll("photo");
    setStatus("busy");
    try {
      for (const item of files.length ? files : [null]) {
        if (item instanceof File && item.size > 12 * 1024 * 1024) throw Error();
        if (item) data.set("photo", item);
        const response = await fetch("/api/travel/" + slug, { method: "POST", body: data });
        if (!response.ok) throw Error();
      }
      if (files.length) form.reset();
      setStatus("saved");
    } catch {
      setStatus("error");
    }
    router.refresh();
  }

  return { status, submit };
}

export function DeletePhoto({ slug, id }: { slug: string; id: number }) {
  const { status, submit } = useTravelForm(slug);
  const t = useTranslations("Travel");
  return <form onSubmit={submit}>
    <input type="hidden" name="remove" value={id} />
    <button disabled={status === "busy"}>{t("remove")}</button>
    <span role="status">{status === "error" && t("error")}</span>
  </form>;
}

export default function Editor({ slug, note }: { slug: string; note: string }) {
  const { status, submit } = useTravelForm(slug);
  const t = useTranslations("Travel");
  return <fieldset className={styles.editor} disabled={status === "busy"}>
    <form onSubmit={submit}>
      <label>{t("edit")}
        <textarea name="note" maxLength={20000} defaultValue={note} rows={6} />
      </label>
      <button>{t("save")}</button>
    </form>
    <form onSubmit={submit}>
      <label>{t("formats")}
        <input type="file" name="photo" multiple required accept="image/jpeg,image/png,image/webp" />
      </label>
      <button>{t("upload")}</button>
    </form>
    <p role="status">{status === "busy" ? "…" : status ? t(status) : ""}</p>
  </fieldset>;
}
