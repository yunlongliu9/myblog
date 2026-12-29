import type { CSSProperties, ReactNode } from "react";
import Image from "next/image";
import { useLocale } from "next-intl";
import s from "./knowledge.module.css";

export function PublicationDate({ value }: { value: number }) {
  const locale = useLocale();
  const date = new Date(value);
  return <time dateTime={date.toISOString()}>
    {date.toLocaleDateString(locale === "cn" ? "zh-CN" : locale,
      { year: "numeric", month: "short", day: "numeric", timeZone: "Europe/Berlin" })}
  </time>;
}

export function Pen() {
  return <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden="true">
    <path d="m3 21 5-1L21 7l-4-4L4 16zM14 6l4 4"/>
  </svg>;
}

export function Paper({ background, children }: {
  background?: { src: string; opacity: number }; children: ReactNode;
}) {
  return <div className={background ? s.paper : undefined}>
    {background && <div aria-hidden="true" className={s.backdrop}
      style={{ "--photo-opacity": background.opacity / 100 } as CSSProperties}>
      <div>
        <Image unoptimized fill loading="eager" src={background.src} alt="" draggable={false} />
      </div>
    </div>}
    {children}
  </div>;
}

export type Picture = { src: string; caption: string };
export function Reading({ paragraphs, images, title }: {
  paragraphs: string[]; images: Picture[]; title: string;
}) {
  return <div className={s.prose}>
    {paragraphs.map((text, index) => {
      const photo = images[index];
      return <div key={index}>
        {text.trim() && <p>{text}</p>}
        {photo && <figure>
          <Image unoptimized src={photo.src} alt={photo.caption || title + " · " + (index + 1)}
            width={900} height={600} />
          {photo.caption && <figcaption>{photo.caption}</figcaption>}
        </figure>}
      </div>;
    })}
  </div>;
}
