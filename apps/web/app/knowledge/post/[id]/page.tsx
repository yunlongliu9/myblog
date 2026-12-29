import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { currentUser } from "@/lib/session";
import { findPost, adjacentPosts } from "@/lib/posts";
import { Reading, PublicationDate, Pen } from "../../Reading";
import s from "../../knowledge.module.css";

export default async function PostPage({ params }: PageProps<"/knowledge/post/[id]">) {
  const [user, t, nav, { id }] = await Promise.all([
    currentUser(), getTranslations("Knowledge"), getTranslations("Navbar"), params,
  ]);
  const post = findPost(id);
  if (!post) notFound();
  const adjacent = adjacentPosts(post);
  return <main className={s.sheet}>
    <div className={s.actions}>
      <Link href={"/knowledge/" + post.category}>← {nav(post.category)}</Link>
      {user === "owner" &&
        <Link className={s.secondary} href={"/knowledge/write?id=" + id}><Pen />{t("edit")}</Link>}
    </div>
    <article>
      <h1>{post.title}</h1>
      <div className={s.meta}><span>Yunlong Liu</span><PublicationDate value={post.published} /></div>
      <Reading title={post.title} paragraphs={post.paragraphs}
        images={post.images.map(image => ({ src: "/api/photos/" + image.id, caption: image.caption }))} />
    </article>
    <nav className={s.adjacent} aria-label={nav(post.category)}>
      {adjacent.map(link => <Link key={link.id} href={"/knowledge/post/" + link.id}>
        <small>{t(link.direction)}</small>{link.title}
      </Link>)}
    </nav>
  </main>;
}
