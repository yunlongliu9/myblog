import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { currentUser } from "@/lib/session";
import { destinations } from "@/lib/destinations";
import { label } from "@/lib/places";
import { topicOptions } from "@/lib/topics";
import { findPost, adjacentPosts } from "@/lib/posts";
import { Paper, Reading, PublicationDate, Pen } from "../../Reading";
import s from "../../knowledge.module.css";

export default async function PostPage({ params }: PageProps<"/knowledge/post/[id]">) {
  const [user, t, nav, { id }] = await Promise.all([
    currentUser(), getTranslations("Knowledge"), getTranslations("Navbar"), params,
  ]);
  const post = findPost(id);
  if (!post) notFound();
  const topic = post.topic && (await topicOptions()).find(item =>
    item.category === post.category && item.value === post.topic);
  const place = post.destination && destinations().find(p => p.slug === post.destination);
  const adjacent = adjacentPosts(post);
  return <main className={s.sheet}>
    <div className={s.actions}>
      <Link href={"/knowledge/" + post.category + (topic ? "?topic=" + topic.value : "")}>← {topic ? topic.label : nav(post.category)}</Link>
      {user === "owner" &&
        <Link className={s.secondary} href={"/knowledge/write?id=" + id}><Pen />{t("edit")}</Link>}
    </div>
    <Paper background={post.background && { src: "/api/photos/" + post.background.id, opacity: post.background.opacity }}>
      <article>
        <h1>{post.title}</h1>
        <div className={s.meta}><span>Yunlong Liu</span><PublicationDate value={post.published} /></div>
        {post.topic === "tips" && <Link className={s.mapLink} href={"/explore/map" + (place ? "/" + place.slug : "")}>
          {nav("map")}{place && " · " + label(place, await getLocale())} →</Link>}
        <Reading title={post.title} paragraphs={post.paragraphs}
          images={post.images.map(image => ({ src: "/api/photos/" + image.id, caption: image.caption }))} />
      </article>
    </Paper>
    <nav className={s.adjacent} aria-label={nav(post.category)}>
      {adjacent.map(link => <Link key={link.id} href={"/knowledge/post/" + link.id}>
        <small>{t(link.direction)}</small>{link.title}
      </Link>)}
    </nav>
  </main>;
}
