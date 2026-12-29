import Link from "next/link";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { categories, type Category } from "@/lib/knowledge";
import { currentUser } from "@/lib/session";
import { listPosts } from "@/lib/posts";
import { PublicationDate, Pen } from "./Reading";
import s from "./knowledge.module.css";

export default async function PostList({ category, page }: {
  category?: Category;
  page?: string | string[];
}) {
  const [user, t, nav] = await Promise.all([currentUser(), getTranslations("Knowledge"), getTranslations("Navbar")]);
  const number = typeof page === "string" && /^[1-9]\d{0,6}$/.test(page) ? Number(page) : 1;
  const { entries, more } = listPosts(category, number);
  const base = category ? "/knowledge/" + category : "/knowledge";
  return (
    <main className={s.shell}>
      <div className={s.heading}>
        <h1>{nav("knowledge")}</h1>
        {user === "owner" &&
          <Link className={s.primary} href={"/knowledge/write" + (category ? "?category=" + category : "")}>
            <Pen />{t("new")}
          </Link>}
      </div>
      <nav className={s.tabs} aria-label={t("category")}>
        <Link aria-current={!category ? "page" : undefined} href="/knowledge">{t("all")}</Link>
        {categories.map(key => <Link key={key} href={"/knowledge/" + key}
          aria-current={key === category ? "page" : undefined}>{nav(key)}</Link>)}
      </nav>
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
              <div className={s.meta}><span>{nav(entry.category)}</span><PublicationDate value={entry.published} /></div>
              <h2>{entry.title}</h2>
              {entry.excerpt && <p>{entry.excerpt}</p>}
            </div>
            {entry.cover && <Image alt="" unoptimized src={"/api/photos/" + entry.cover} width={220} height={150} />}
          </Link>
        </article>
      ))}
      <div className={s.paging}>
        {number > 1 && <Link href={base + "?page=" + (number - 1)}>← {t("newer")}</Link>}
        {more && <Link className="ml-auto" href={base + "?page=" + (number + 1)}>{t("older")} →</Link>}
      </div>
    </main>
  );
}
