import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/lib/session";
import { isCategory } from "@/lib/knowledge";
import { findPost } from "@/lib/posts";
import Editor from "./Editor";

export default async function WritePage({ searchParams }: PageProps<"/knowledge/write">) {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (user !== "owner") notFound();
  const { category, id } = await searchParams;
  const article = typeof id === "string" ? findPost(id) : null;
  if (id !== undefined && !article) notFound();
  const initial = article?.category ?? (isCategory(category) ? category : "it");
  return <Editor key={article?.id ?? initial} article={article} initial={initial} />;
}
