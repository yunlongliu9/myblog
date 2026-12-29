import { notFound } from "next/navigation";
import { isCategory } from "@/lib/knowledge";
import PostList from "../PostList";

export default async function CategoryPage({ params, searchParams }: PageProps<"/knowledge/[category]">) {
  const { category } = await params;
  if (!isCategory(category)) notFound();
  return <PostList category={category} page={(await searchParams).page} />;
}
