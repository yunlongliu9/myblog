import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/lib/session";
import { isCategory } from "@/lib/knowledge";
import { findPost } from "@/lib/posts";
import { getLocale } from "next-intl/server";
import { topicOptions } from "@/lib/topics";
import { placeOptions } from "@/lib/destinations";
import Editor from "./Editor";

export default async function WritePage({ searchParams }: PageProps<"/knowledge/write">) {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (user !== "owner") notFound();
  const { category, id, topic, destination } = await searchParams;
  const article = typeof id === "string" ? findPost(id) : null;
  if (id !== undefined && !article) notFound();
  const initial = article?.category ?? (isCategory(category) ? category : "it");
  const topics = await topicOptions();
  const places = placeOptions(await getLocale());
  const selected = article ? article.topic : topics.find(item =>
    item.value === topic && item.category === initial)?.value;
  const place = article ? article.destination : places.find(p => p.value === destination)?.value;
  return <Editor key={[article?.id, initial, selected, place].join(":")} article={article} initial={initial}
    topics={topics} places={places} initialTopic={selected ?? ""} initialPlace={selected === "tips" ? place ?? "" : ""} />;
}
