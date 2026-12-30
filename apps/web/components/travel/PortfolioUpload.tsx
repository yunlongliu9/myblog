"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { Option } from "@/lib/knowledge";
import s from "./upload.module.css";

type Status = "ready" | "uploading" | "saved" | "tooLarge" | "invalid" | "failed" | "unknown" | "session";
type Item = { file: File; title: string; status: Status };

function initialStatus(file: File): Status {
  if (file.size > 12 * 1024 * 1024) return "tooLarge";
  if (!file.size || (file.type && !/^image\/(jpeg|png|webp)$/.test(file.type))) return "invalid";
  return "ready";
}

function Preview({ file }: { file: File }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    if (ref.current) ref.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  // Local files are previewed before they have a server URL.
  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={ref} alt="" width={60} height={60} loading="lazy" />;
}

async function upload(slug: string, item: Item): Promise<Status> {
  const data = new FormData();
  data.set("photo", item.file);
  data.set("feature", "new");
  data.set("caption", item.title);
  try {
    const response = await fetch("/api/travel/" + encodeURIComponent(slug), {
      method: "POST", body: data, redirect: "error", signal: AbortSignal.timeout(120000),
    });
    if (response.status === 204) return "saved";
    if (response.status === 413) return "tooLarge";
    if (response.status === 400) return "invalid";
    if (response.status === 403) return "session";
    return "failed";
  } catch {
    // A lost response may follow a successful write. Never retry it automatically.
    return "unknown";
  }
}

export default function PortfolioUpload({ places }: { places: Option[] }) {
  const router = useRouter();
  const t = useTranslations("Home");
  const travel = useTranslations("Travel");
  const [place, setPlace] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const saved = items.filter(item => item.status === "saved").length;
  const pending = items.filter(item => ["ready", "failed", "session"].includes(item.status));

  function add(files: FileList) {
    if (busy) return;
    const additions = Array.from(files, file => ({ file, title: "", status: initialStatus(file) }));
    setItems(current => [...current, ...additions]);
  }

  function update(file: File, changes: Partial<Pick<Item, "title" | "status">>) {
    setItems(current => current.map(item => item.file === file ? { ...item, ...changes } : item));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!place || busy || !pending.length) return;
    setBusy(true);
    let changed = false;
    try {
      // One photo per request keeps the existing proxy and Sharp limits per file.
      for (const item of pending) {
        update(item.file, { status: "uploading" });
        const status = await upload(place, item);
        update(item.file, { status });
        if (status === "saved") changed = true;
        if (status === "session") break;
      }
    } finally {
      setBusy(false);
      if (changed) router.refresh();
    }
  }

  return <form className={s.form} onSubmit={submit}>
    <label className={s.place}>{t("location")}
      <select name="place" required disabled={busy || saved > 0} value={place}
        onChange={event => setPlace(event.target.value)}>
        <option value="" disabled>{t("choose")}</option>
        {places.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
      </select>
    </label>
    <label className={s.drop} data-active={dragging}
      onDragOver={event => { event.preventDefault(); if (!busy) setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={event => {
        event.preventDefault();
        setDragging(false);
        add(event.dataTransfer.files);
      }}>
      <input type="file" name="photo" multiple disabled={busy} accept="image/jpeg,image/png,image/webp"
        onChange={event => {
          if (event.target.files) add(event.target.files);
          event.target.value = "";
        }} />
      <strong>＋ {t("pick")}</strong>
      <small>{travel("formats")}</small>
    </label>
    {items.length > 0 && <>
      <ul className={s.list}>
        {items.map(({ file, status, title }, index) => {
          const invalid = status === "tooLarge" || status === "invalid";
          return <li key={index}>
            {invalid ? <b aria-hidden="true">!</b> : <Preview file={file} />}
            <div className={s.info}>
              <div>{file.name} · {(file.size / 1048576).toFixed(1)} MB</div>
              {status !== "saved" && !invalid && <input placeholder={t("caption")} value={title}
                aria-label={t("caption") + " · " + file.name} maxLength={150} disabled={busy}
                onChange={event => update(file, { title: event.target.value })} />}
              {status !== "ready" && <small data-state={status}>{t(status)}</small>}
            </div>
            {status !== "saved" && <button type="button" disabled={busy}
              aria-label={t("discard", { name: file.name })}
              onClick={() => setItems(current => current.filter(item => item.file !== file))}>×</button>}
          </li>;
        })}
      </ul>
      <div className={s.actions}>
        <div role="status">{t("progress", { saved, total: items.length })}
          <progress value={saved} max={items.length} aria-label={t("upload")} />
        </div>
        <button type="button" disabled={busy} onClick={() => { setItems([]); setPlace(""); }}>{t("reset")}</button>
        {(busy || pending.length > 0) && <button type="submit" disabled={!place || busy}>
          {busy ? t("uploading") : t(pending.every(item => item.status !== "ready") ? "retry" : "publish",
            { count: pending.length })}
        </button>}
      </div>
    </>}
  </form>;
}
