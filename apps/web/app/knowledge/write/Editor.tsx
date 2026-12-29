"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import Image from "next/image";
import { backdropOpacity, articleLimits as limits, categories, type Article, type Category, type Option, type Topic } from "@/lib/knowledge";
import { Paper, Reading, type Picture } from "../Reading";
import s from "../knowledge.module.css";

type Photo = { source: File | number; src: string };
type Illustration = Picture & Photo;

export default function Editor({ article, initial, initialTopic, initialPlace, topics, places }: {
  article: Article | null; initial: Category; initialTopic: string; initialPlace: string;
  topics: Topic[]; places: Option[];
}) {
  const t = useTranslations("Knowledge");
  const nav = useTranslations("Navbar");
  const [title, setTitle] = useState(article?.title ?? "");
  const [category, setCategory] = useState(initial);
  const [topic, setTopic] = useState(initialTopic);
  const [destination, setDestination] = useState(initialPlace);
  const choices = topics.filter(item => item.category === category);
  const [paragraphs, setParagraphs] = useState(article?.paragraphs ?? [""]);
  const [images, setImages] = useState<Illustration[]>(() => article?.images.map(photo => ({
    source: photo.id, caption: photo.caption, src: "/api/photos/" + photo.id,
  })) ?? []);
  const [background, setBackground] = useState<Photo | undefined>(() => article?.background && ({
    source: article.background.id, src: "/api/photos/" + article.background.id,
  }));
  const [opacity, setOpacity] = useState(article?.background?.opacity ?? backdropOpacity.initial);
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [changed, setChanged] = useState(false);
  const cursor = useRef({ index: 0, offset: paragraphs[0].length });
  const fields = useRef<(HTMLTextAreaElement | null)[]>([]);
  const backgroundPicker = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const urls = useRef(new Set<string>());

  useEffect(() => {
    const active = urls.current;
    return () => { active.forEach(url => URL.revokeObjectURL(url)); };
  }, []);

  useEffect(() => {
    if (!changed || busy) return;
    function warn(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = true; }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy, changed]);

  function focus(index: number, offset: number) {
    cursor.current = { index, offset };
    requestAnimationFrame(() => {
      const field = fields.current[index];
      field?.focus();
      field?.setSelectionRange(offset, offset);
    });
  }

  function changeBackground(photo?: Photo) {
    if (background && urls.current.delete(background.src)) URL.revokeObjectURL(background.src);
    setBackground(photo);
    if (!photo) setOpacity(backdropOpacity.initial);
    setChanged(true);
    setError("");
  }

  function insert(file: File, behindText = false) {
    const kept = background && !behindText ? [...images, background] : images;
    const total = kept.reduce((sum, image) => sum + (image.source instanceof File ? image.source.size : 0), 0);
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return setError("format");
    if (kept.length >= limits.images || file.size > 12 * 1024 * 1024 || total + file.size > limits.upload) {
      return setError("size");
    }
    const src = URL.createObjectURL(file);
    urls.current.add(src);
    if (behindText) return changeBackground({ source: file, src });
    const { index, offset } = cursor.current;
    const text = paragraphs[index];
    const next = [...paragraphs];
    next.splice(index, 1, text.slice(0, offset), text.slice(offset));
    const pictures = [...images];
    pictures.splice(index, 0, { source: file, src, caption: "" });
    setParagraphs(next);
    setImages(pictures);
    setChanged(true);
    setError("");
    focus(index + 1, 0);
  }

  function remove(index: number) {
    const { src } = images[index];
    if (urls.current.delete(src)) URL.revokeObjectURL(src);
    const next = [...paragraphs];
    next.splice(index, 2, paragraphs[index] + paragraphs[index + 1]);
    setParagraphs(next);
    setImages(images.filter((_, i) => i !== index));
    setChanged(true);
    focus(index, paragraphs[index].length);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const button = (event.nativeEvent as SubmitEvent).submitter;
    const deleting = button?.getAttribute("value") === "delete";
    if (deleting && !confirm(t("confirm"))) return;
    if (!deleting && (!title.trim() || (!background && !images.length && !paragraphs.join("").trim()))) return setError("missing");
    if (!deleting && paragraphs.join("").length > limits.text) return setError("long");
    const form = new FormData();
    form.set("action", deleting ? "delete" : article ? "update" : "create");
    if (article) {
      form.set("id", String(article.id));
      form.set("revision", String(article.revision));
    }
    if (!deleting) {
      form.set("category", category);
      form.set("topic", topic);
      if (topic === "tips") form.set("destination", destination);
      form.set("title", title);
      form.set("background", typeof background?.source === "number" ? String(background.source) : background?.source ?? "");
      if (background) form.set("opacity", String(opacity));
      for (const text of paragraphs) form.append("paragraph", text);
      for (const photo of images) {
        form.append("image", typeof photo.source === "number" ? String(photo.source) : photo.source);
        form.append("caption", photo.caption);
      }
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/posts", { method: "POST", body: form });
      if (response.ok) {
        const path = deleting ? article?.category : "post/" + (await response.json()).id;
        window.location.replace("/knowledge/" + path);
        return;
      }
      const errors: Record<number, string> = { 403: "login", 409: "conflict", 413: "size", 415: "format" };
      setError(errors[response.status] || "failed");
    } catch {
      setError("failed");
    }
    setBusy(false);
  }

  const back = article ? "/knowledge/post/" + article.id : "/knowledge/" + initial;
  return <main className={s.sheet}>
    <form onSubmit={submit} onChange={() => setChanged(true)}>
      <fieldset disabled={busy} className={s.editor}>
        <div className={s.actions}>
          <a href={back}>← {t("cancel")}</a>
          <button type="button" className={s.secondary} onClick={() => setPreview(!preview)}>
            {t(preview ? "edit" : "preview")}
          </button>
          <button type="submit" className={s.primary}>{busy ? "…" : t(article ? "save" : "publish")}</button>
        </div>
        {error && <p role="alert" className={s.error}>{t(error)}</p>}
        {!preview && <>
          <div className={s.bar}>
            <select value={category} aria-label={t("category")}
              onChange={event => {
                setCategory(event.target.value as Category);
                setTopic("");
                setDestination("");
              }}>
              {categories.map(key => <option key={key} value={key}>{nav(key)}</option>)}
            </select>
            <div className={s.tools}>
              <button type="button" className={s.secondary} onClick={() => backgroundPicker.current?.click()}>
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
                  <rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/>
                  <path d="m5 21 9-9 7 7"/>
                </svg>
                {t(background ? "replaceBackground" : "background")}
              </button>
              <input ref={backgroundPicker} hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
                const file = event.target.files?.[0];
                if (file) insert(file, true);
                event.target.value = "";
              }} />
              <button type="button" className={s.inlineButton} onClick={() => {
                const field = fields.current[cursor.current.index];
                if (field) cursor.current.offset = field.selectionStart;
                picker.current?.click();
              }}>
                {t("insert")}
              </button>
              <input ref={picker} hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
                const file = event.target.files?.[0];
                if (file) insert(file);
                event.target.value = "";
              }} />
            </div>
          </div>
          {choices.length > 0 && <div className={s.classify}>
            <label>{t("topic")}
              <select value={topic} onChange={event => setTopic(event.target.value)}>
                <option value="">{t("general")}</option>
                {choices.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </label>
            {topic === "tips" && <label>{t("destination")}
              <select value={destination} onChange={event => setDestination(event.target.value)}>
                <option value="">{t("allPlaces")}</option>
                {places.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </label>}
          </div>}
          {!background && <small>{t("hint")}</small>}
        </>}
        {background && <div className={s.adjust}>
          <label>
            {t("opacity")}
            <input type="range" min={backdropOpacity.min} max={backdropOpacity.max}
              aria-label={t("opacity")} value={opacity} onChange={event => setOpacity(event.target.valueAsNumber)} />
            <output>{opacity}%</output>
          </label>
          <button type="button" onClick={() => changeBackground()}>{t("removeBackground")}</button>
        </div>}
        <Paper background={background && { src: background.src, opacity }}>
          {preview ? <article>
            <h1>{title || t("title")}</h1>
            <div className={s.meta}><span>{nav(category)}</span></div>
            <Reading title={title} paragraphs={paragraphs} images={images} />
          </article> : <>
            <div className={s.title} data-title={title || t("title")}>
              <textarea rows={1} placeholder={t("title")} aria-label={t("title")} maxLength={limits.title}
                value={title} onChange={event => setTitle(event.target.value.replace(/[\r\n]+/g, " "))}
                onKeyDown={event => {
                  if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    fields.current[0]?.focus();
                  }
                }} />
            </div>
            {paragraphs.map((text, index) => {
              const photo = images[index];
              return <div key={index}>
                <textarea rows={2} ref={node => { fields.current[index] = node; }}
                  value={text} placeholder={t(index ? "continue" : "body")} aria-label={t("body") + " " + (index + 1)}
                  onBlur={event => { cursor.current = { index, offset: event.currentTarget.selectionStart }; }}
                  onFocus={event => { cursor.current = { index, offset: event.target.selectionStart }; }}
                  onChange={event => {
                    cursor.current = { index, offset: event.target.selectionStart };
                    setParagraphs(paragraphs.map((p, i) => i === index ? event.target.value : p));
                  }} />
                {photo && <figure className={s.illustration}>
                  <Image unoptimized src={photo.src} alt={photo.caption} width={900} height={600} />
                  <div>
                    <input aria-label={t("caption")} placeholder={t("caption")} maxLength={limits.caption}
                      value={photo.caption} onChange={event => setImages(images.map((image, i) =>
                        i === index ? { ...image, caption: event.target.value } : image))}
                      onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }} />
                    <button type="button" onClick={() => remove(index)}>{t("remove")}</button>
                  </div>
                </figure>}
              </div>;
            })}
          </>}
        </Paper>
        {article && <button className={s.danger} type="submit" value="delete">{t("delete")}</button>}
      </fieldset>
    </form>
  </main>;
}
