import { notFound } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { currentUser } from "@/lib/session";
import { db } from "@/lib/db";
import { destinations } from "@/lib/destinations";
import { label, coordinates, countryName, type Place } from "@/lib/places";
import Atlas from "@/components/travel/Atlas";
import Guides from "@/components/travel/Guides";
import PortfolioForm from "@/components/travel/PortfolioForm";
import Editor, { DeletePhoto } from "@/components/travel/Editor";
import styles from "@/components/travel/travel.module.css";

const pageSize = 2;

export default async function Page({ params, searchParams }: PageProps<"/explore/map/[slug]">) {
  const { slug } = await params;
  const [locale, t, user] = await Promise.all([getLocale(), getTranslations("Travel"), currentUser()]);
  const places = destinations();
  const place = places.find(p => p.slug === slug);
  if (!place) notFound();
  const descriptions = await getTranslations("Places");
  const name = label(place, locale);
  const note = String(db().prepare("SELECT body FROM notes WHERE slug = ?").get(slug)?.body ?? "");
  // The built-in image occupies the first slot, but has no SQLite row.
  const cover = place.photo ? 1 : 0;
  const total = cover + Number(db().prepare("SELECT COUNT(*) AS n FROM photos WHERE slug = ?").get(slug)?.n);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const requested = (await searchParams).page;
  const page = typeof requested === "string" && /^[1-9]\d*$/.test(requested)
    ? Math.min(Number(requested), pages) : 1;
  const start = (page - 1) * pageSize;
  const href = (n: number) => `/explore/map/${slug}${n === 1 ? "" : "?page=" + n}#photos`;
  const photos = db().prepare(`SELECT photos.id, portfolio.caption FROM photos
    LEFT JOIN portfolio ON photos.id = portfolio.photo_id WHERE slug = ? ORDER BY photos.id LIMIT ? OFFSET ?`)
    .all(slug, pageSize - (page === 1 ? cover : 0), Math.max(0, start - cover))
    .map(row => ({ id: Number(row.id), caption: row.caption === null ? null : String(row.caption) }));
  const distance = (p: Place) => Math.hypot(place.lat - p.lat,
    (place.lng - p.lng) * Math.cos(place.lat * Math.PI / 180));
  const nearby = places.filter(p => p !== place).sort((a,b) => distance(a) - distance(b)).slice(0,3);

  return <main className={styles.main}>
    <Link href="/explore/map" className={styles.back}>← {t("back")}</Link>
    <article className={styles.article}>
      <div>
        <p className={styles.kicker}>{place.country === "IS" && !slug.startsWith("place-") ? t("iceland") : countryName(place.country, locale)}</p>
        <h1>{name}</h1>
        <p className={styles.coords}>{name !== place.local && <>{place.local} · </>}{coordinates(place)}</p>
        {(note || descriptions.has(slug)) && <p className={styles.story}>{note || descriptions(slug)}</p>}
        {total > 0 && <section id="photos" className={styles.album} aria-label={t("photos")}>
          <div className={styles.albumHead}>
            <h2>{t("photos")} <span>{total}</span></h2>
            {pages > 1 && <nav aria-label={t("photos")}>
              {page > 1
                ? <Link href={href(page - 1)} rel="prev" aria-label={t("previousPage")} prefetch={false}>←</Link>
                : <span aria-hidden="true">←</span>}
              <strong aria-current="page">{page} / {pages}</strong>
              {page < pages
                ? <Link href={href(page + 1)} rel="next" aria-label={t("nextPage")} prefetch={false}>→</Link>
                : <span aria-hidden="true">→</span>}
            </nav>}
          </div>
          <div className={styles.pair}>
            {page === 1 && place.photo && <figure>
              <a className={styles.print} href={place.photo}>
                <Image fill sizes="(max-width: 600px) 100vw, 430px" src={place.photo}
                  alt={t("photo", { place: name }) + " #1"} />
              </a>
            </figure>}
            {photos.map(({ id, caption }, index) => {
              const number = Math.max(start, cover) + index + 1;
              return <figure key={id}>
                <a className={styles.print} href={"/api/photos/" + id}>
                  <Image unoptimized fill src={"/api/photos/" + id}
                    alt={t("photo", { place: name }) + " #" + number} />
                </a>
                {caption && <figcaption>{caption}</figcaption>}
                {user === "owner" && <details className={styles.editPhoto}>
                  <summary>{t("managePhoto")} #{number}</summary>
                  <PortfolioForm photo={{ id, slug, caption }} />
                  <DeletePhoto id={id} slug={slug} />
                </details>}
              </figure>;
            })}
          </div>
        </section>}
        {user === "owner" && <details className={styles.editJournal}>
          <summary>{t("edit")} · {t("upload")}</summary>
          <Editor note={note} slug={slug} />
        </details>}
      </div>
      <aside>
        <Atlas points={[place]} detail />
        <a className={styles.external} href={`https://www.openstreetmap.org/?mlat=${place.lat}&mlon=${place.lng}#map=13/${place.lat}/${place.lng}`} target="_blank" rel="noreferrer">{t("open")} →</a>
        <h2>{t("nearby")}</h2>
        {nearby.map(p => <Link className={styles.stop} key={p.slug} href={"/explore/map/" + p.slug}>{label(p,locale)} <span>→</span></Link>)}
      </aside>
    </article>
    <Guides owner={user === "owner"} slug={slug} />
  </main>;
}
