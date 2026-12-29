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
import Editor from "@/components/travel/Editor";
import styles from "@/components/travel/travel.module.css";

export default async function Page({ params }: PageProps<"/explore/map/[slug]">) {
  const { slug } = await params;
  const [locale, t, user] = await Promise.all([getLocale(), getTranslations("Travel"), currentUser()]);
  const places = destinations();
  const place = places.find(p => p.slug === slug);
  if (!place) notFound();
  const descriptions = await getTranslations("Places");
  const name = label(place, locale);
  const note = String(db().prepare("SELECT body FROM notes WHERE slug = ?").get(slug)?.body ?? "");
  const photos = db().prepare(`SELECT photos.id, portfolio.caption FROM photos
    LEFT JOIN portfolio ON photos.id = portfolio.photo_id WHERE slug = ? ORDER BY photos.id`).all(slug)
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
        {place.photo && <Image src={place.photo} width={1100} height={780} alt={t("photo", { place: name })} className="mt-8 h-auto w-full rounded-xl" />}
        {photos.map(({ id, caption }, index) => <figure key={id} className="mt-7">
          <a href={"/api/photos/" + id}>
            <Image unoptimized width={1200} height={800} className="h-auto w-full rounded-xl"
              src={"/api/photos/" + id} alt={t("photo", { place: name }) + " #" + (index+1)} />
          </a>
          {caption && <figcaption className="mt-2 text-sm">{caption}</figcaption>}
          {user === "owner" && <PortfolioForm photo={{ id, slug, caption }} />}
        </figure>)}
        {user === "owner" && <Editor note={note} photos={photos.map(photo => photo.id)} slug={slug} />}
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
