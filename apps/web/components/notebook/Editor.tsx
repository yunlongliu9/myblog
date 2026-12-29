"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { maxAttachment, type Entry, type Kind } from "@/lib/notebook";
import s from "./notebook.module.css";

export default function Editor({ kind, entry }: { kind: Kind; entry?: Entry }) {
  const router = useRouter();
  const t = useTranslations("Notebook");
  const dialog = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const heading = useId();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const label = entry ? t("edit") : t("add." + kind);

  function open() {
    setError("");
    form.current!.reset();
    if (!entry) {
      const now = new Date();
      form.current!.day.value = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    }
    dialog.current!.showModal();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const remove = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "delete";
    if (remove && !confirm(t("confirm"))) return;
    const data = remove ? new FormData() : new FormData(event.currentTarget);
    const file = data.get("file");
    if (file instanceof File && file.size > maxAttachment) return setError("large");
    data.set("kind", kind);
    data.set("action", remove ? "delete" : entry ? "update" : "create");
    if (entry) {
      data.set("id", String(entry.id));
      data.set("revision", String(entry.revision));
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/notebook", { method: "POST", body: data });
      if (!response.ok) {
        const errors: Record<number, string> = { 400: "invalid", 403: "login", 409: "stale", 413: "large", 415: "badFile" };
        return setError(errors[response.status] || "failed");
      }
      dialog.current!.close();
      router.refresh();
    } catch {
      setError("failed");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button className={entry ? s.edit : s.primary} onClick={open}>{!entry && "＋ "}{label}</button>
    <dialog ref={dialog} aria-labelledby={heading} className={s.dialog} onCancel={e => { if (busy) e.preventDefault(); }}>
      <form ref={form} onSubmit={submit}>
        <fieldset disabled={busy}>
          <h2 id={heading}>{label}</h2>
          <label>{t(kind === "score" ? "piece" : "title")}
            <input name="title" defaultValue={entry?.title} maxLength={150} required />
          </label>
          <div className={s.fields}>
            <label>{t("date")}<input type="date" name="day" required defaultValue={entry?.day} /></label>
            <label>{t(kind === "score" ? "key" : "stroke")}
              <input name="tag" maxLength={80} defaultValue={entry?.tag} />
            </label>
          </div>
          {kind === "swim" && <div className={s.fields}>
            <label>{t("distance")}<input type="number" name="meters" min="1" max="999999" defaultValue={entry?.meters ?? ""} /></label>
            <label>{t("duration")}<input type="number" name="minutes" min="1" max="1440" defaultValue={entry?.minutes ?? ""} /></label>
          </div>}
          {kind === "score" && <label>{t(entry?.format ? "replace" : "file")}
            <input name="file" type="file" accept=".pdf,.jpeg,.jpg,.png,.webp" />
            <small>PDF · JPG · PNG · WebP · 12 MB</small>
          </label>}
          <label>{t("body." + kind)}
            <textarea name="body" maxLength={20000} rows={5} defaultValue={entry?.body} required={kind === "tip"} />
          </label>
          <label className={s.check}><input name="visible" type="checkbox" value="1" defaultChecked={!!entry?.visible} />
            {t(kind === "score" ? "shareScore" : "share")}
          </label>
          {error && <p role="alert">{t(error)}</p>}
          <div className={s.actions}>
            <button type="submit" className={s.primary}>{t(busy ? "saving" : "save")}</button>
            <button type="button" onClick={() => dialog.current!.close()}>{t("cancel")}</button>
            {entry && <button type="submit" value="delete" formNoValidate className={s.remove}>{t("remove")}</button>}
          </div>
        </fieldset>
      </form>
    </dialog>
  </>;
}
