import Link from "next/link";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { listPosts } from "@/lib/posts";
import s from "./travel.module.css";

export default async function Guides({ slug, owner }: { slug?: string; owner: boolean }) {
  const [t, nav] = await Promise.all([getTranslations("Knowledge"), getTranslations("Navbar")]);
  const { entries } = listPosts("travel", 1, { topic: "tips", destination: slug });
  const place = slug ? "&destination=" + slug : "";
  const filter = entries.length ? place : "";
  const href = "/knowledge/travel?topic=tips";
  return <section className={s.guides}>
    <header>
      <h2><Link href={href + filter}>{t("tips")} →</Link></h2>
      {(!slug || entries.length > 0) &&
        <Link href={slug ? href : "/explore/photography"}>{slug ? t("allGuides") : nav("photography")} →</Link>}
      {owner && <Link className={s.write} href={"/knowledge/write?category=travel&topic=tips" + place}>
        ＋ {t("writeGuide")}</Link>}
    </header>
    {entries.slice(0, 3).map(post => <Link className={s.stop} key={post.id} href={"/knowledge/post/" + post.id}>
      {post.cover && <Image unoptimized width={76} height={54} alt="" src={"/api/photos/" + post.cover} />}
      <b>{post.title}</b><span>→</span>
    </Link>)}
  </section>;
}
