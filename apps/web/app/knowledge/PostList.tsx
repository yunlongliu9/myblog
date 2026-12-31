import Link from "next/link";
import Image from "next/image";
import { getLocale, getTranslations } from "next-intl/server";
import { categories, type Category } from "@/lib/knowledge";
import { currentUser } from "@/lib/session";
import { destinations } from "@/lib/destinations";
import { label } from "@/lib/places";
import { topicOptions } from "@/lib/topics";
import AddTopic from "./AddTopic";
import { listPosts } from "@/lib/posts";
import { PublicationDate, Pen } from "./Reading";
import s from "./knowledge.module.css";

export default async function PostList({ category, page, topic: requested, destination }: {
  topic?: string | string[];
  destination?: string | string[];
  category?: Category;
  page?: string | string[];
}) {
  const [user, t, nav] = await Promise.all([currentUser(), getTranslations("Knowledge"), getTranslations("Navbar")]);
  const number = typeof page === "string" && /^[1-9]\d{0,6}$/.test(page) ? Number(page) : 1;
  const topics = await topicOptions();
  const choices = topics.filter(item => item.category === category);
  const topic = choices.find(item => item.value === requested)?.value;
  const place = topic === "tips" && destination ? destinations().find(p => p.slug === destination) : undefined;
  const filter = (topic ? "&topic=" + topic : "") + (place ? "&destination=" + place.slug : "");
  const { entries, more } = listPosts(category, number, { topic, destination: place?.slug });
  const base = category ? "/knowledge/" + category : "/knowledge";
  return (
    <main className={s.shell}>
      <div className={s.heading}>
        <h1>{nav("knowledge")}</h1>
        {user === "owner" &&
          <Link className={s.primary} href={"/knowledge/write" + (category ? "?category=" + category + filter : "")}>
            <Pen />{t("new")}
          </Link>}
      </div>
      <nav className={s.tabs} aria-label={t("category")}>
        <Link aria-current={!category ? "page" : undefined} href="/knowledge">{t("all")}</Link>
        {categories.map(key => <Link key={key} href={"/knowledge/" + key}
          aria-current={key === category ? "page" : undefined}>{nav(key)}</Link>)}
      </nav>
      {category && (user === "owner" || choices.length > 0) && <nav className={s.topics} aria-label={t("topic")}>
        <Link aria-current={!topic ? "page" : undefined} href={base}>{t("all")}</Link>
        {choices.map(({ value, label }) => <Link key={value} href={base + "?topic=" + value}
          aria-current={topic === value ? "page" : undefined}>{label}</Link>)}
        {user === "owner" && <AddTopic key={category} category={category} />}
        {category === "travel" && <Link className="ml-auto" href={"/explore/map" + (place ? "/" + place.slug : "")}>
          {place ? label(place, await getLocale()) : nav("map")} →</Link>}
      </nav>}
      {!entries.length && <div className={s.empty}>
        <svg width="66" height="52" viewBox="0 0 66 52" fill="none" stroke="currentColor"
          strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M33 44Q21 36 4 39V8Q20 5 33 13Q46 5 62 8V39Q45 36 33 44V13" />
          <path d="M11 16Q20 15 26 19M11 23Q20 22 26 26M40 19Q46 15 55 16M40 26Q46 22 55 23" />
        </svg>
        <p>{t("empty")}</p>
      </div>}
      {entries.map(entry => (
        <article key={entry.id}>
          <Link className={s.row} href={"/knowledge/post/" + entry.id} prefetch={false}>
            <div>
              <div className={s.meta}>
                <span>{[nav(entry.category), topics.find(item => item.category === entry.category && item.value === entry.topic)?.label]
                  .filter(Boolean).join(" · ")}</span>
                <PublicationDate value={entry.published} />
              </div>
              <h2>{entry.title}</h2>
              {entry.excerpt && <p>{entry.excerpt}</p>}
            </div>
            {entry.cover && <Image alt="" unoptimized src={"/api/photos/" + entry.cover} width={220} height={150} />}
          </Link>
        </article>
      ))}
      <div className={s.paging}>
        {number > 1 && <Link href={base + "?page=" + (number - 1) + filter}>← {t("newer")}</Link>}
        {more && <Link className="ml-auto" href={base + "?page=" + (number + 1) + filter}>{t("older")} →</Link>}
      </div>
    </main>
  );
}
