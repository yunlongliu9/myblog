import Image from "next/image";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { currentUser } from "@/lib/session";
import Photography from "@/components/home/Photography";
import s from "@/components/home/home.module.css";

const interests = [
  ["travel", "/explore/map", "m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15m6-12v15"],
  ["harmonica", "/explore/harmonica", "M2 8h20v8H2z M2 11h20M6 11v5m4-5v5m4-5v5m4-5v5"],
  ["swimming", "/explore/swimming", "M2 15q2.5 2 5 0t5 0 5 0 5 0M2 20q2.5 2 5 0t5 0 5 0 5 0M5 13l6-6-3-2-4 1m7 1 5 6 M21 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0"],
  ["photography", "/explore/photography", "M3 7h4l2-3h6l2 3h4v13H3z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0"],
  ["wellness", "/knowledge/life?topic=wellness", "M5 18C-2 4 14 7 20 3c1 10-1 18-12 16 M3 22 15 10"],
  ["psychology", "/ai", "M21 11a9 8 0 0 1-9 8q-2 0-4-.8L3 21l1.5-5A9 8 0 1 1 21 11M8 11h.1m3.9 0h.1m3.9 0h.1"],
] as const;

export default async function HomePage() {
  const [t, nav, user] = await Promise.all([getTranslations("Home"), getTranslations("Navbar"), currentUser()]);
  return <main className={s.shell}>
    <section className={s.hero}>
      <Image src="/images/background/home.jpeg" alt="" fill preload sizes="100vw" />
      <div className={s.content}>
        <div className={s.intro}>{t("ai")}</div>
        <h1>{t("hello")} <em>{t("name")}</em></h1>
        <p className={s.fields}>{t("cloud")} <span>·</span> {t("se")}</p>
        <p className={s.bio}>{t("bio")}</p>
        <div className={s.actions}>
          <Link href="/explore/projects">{t("projects")} <span>→</span></Link>
          <Link href="/knowledge/it">{t("writing")} →</Link>
        </div>
      </div>
    </section>
    <section id="interests" className={s.interests + " scroll-mt-20"}>
      <h2>{t("interests")}</h2>
      <ul>{interests.map(([name, href, path]) => {
        const item = <><svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          aria-hidden="true" strokeWidth="1.65" strokeLinejoin="round" strokeLinecap="round"><path d={path}/></svg>{t(name)}</>;
        return <li key={name}><Link href={href}>{item}</Link></li>;
      })}</ul>
    </section>
    <section className={s.collection}>
      <header className={s.sectionHead}>
        <h2>{t("selected")}</h2>
        <Link href="/explore/photography">{user === "owner" ? t("manage") : t("gallery")} →</Link>
        <Link href="/explore/map">{nav("map")} →</Link>
      </header>
      <Photography preview />
    </section>
  </main>;
}
