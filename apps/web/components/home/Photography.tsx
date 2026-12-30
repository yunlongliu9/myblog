import Image from "next/image";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { db } from "@/lib/db";
import { destinations } from "@/lib/destinations";
import { countryName, label } from "@/lib/places";
import s from "./home.module.css";

export default async function Photography({ preview = false }: { preview?: boolean }) {
  const [locale, t] = await Promise.all([getLocale(), getTranslations("Home")]);
  const places = new Map(destinations().map(place => [place.slug, place]));
  const rows = db().prepare(`SELECT photo_id, slug, caption FROM portfolio JOIN photos ON photo_id = photos.id
    ORDER BY portfolio.id DESC LIMIT ?`).all(preview ? 3 : -1);
  const works = rows.flatMap(row => {
    const place = places.get(String(row.slug));
    if (!place) return [];
    return [{
      src: "/api/photos/" + row.photo_id,
      href: "/explore/map/" + place.slug,
      name: String(row.caption) || label(place, locale),
      location: (row.caption ? label(place, locale) + ", " : "") + countryName(place.country, locale),
    }];
  });
  const iceland = countryName("IS", locale);
  works.push(
    { src: "/images/travel/church.jpeg", href: "/explore/map/vik", name: t("church"),
      location: label(places.get("vik")!, locale) + ", " + iceland },
    { src: "/images/travel/plant.JPG", href: "/explore/map?country=IS", name: t("plant"), location: iceland },
    { src: "/images/travel/fish.JPG", href: "/explore/map?country=IS", name: t("fish"), location: iceland },
  );

  return <div className={s.grid}>
    {(preview ? works.slice(0, 3) : works).map(work =>
      <figure key={work.src}>
        <a className={s.photo} href={preview ? work.href : work.src} aria-label={
          preview ? work.name + " · " + work.location : t("enlarge", { name: work.name })}>
          <Image fill src={work.src} alt={work.name} unoptimized={work.src.startsWith("/api/")}
            sizes="(max-width: 700px) 100vw, (max-width: 1280px) 33vw, 406px" />
        </a>
        <figcaption>
          <Link href={work.href}>
            <span>{work.name}</span>
            <small><svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" strokeWidth="1.8">
              <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.6"/>
            </svg>{work.location} →</small>
          </Link>
        </figcaption>
      </figure>)}
  </div>;
}
