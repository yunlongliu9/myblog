import { notFound } from "next/navigation";
import { isCategory } from "@/lib/knowledge";
import PostList from "../PostList";

export default async function CategoryPage({ params, searchParams }: PageProps<"/knowledge/[category]">) {
  const { category } = await params;
  if (!isCategory(category)) notFound();
  const { page, topic, destination } = await searchParams;
  return <PostList category={category} page={page} topic={topic} destination={destination} />;
}
