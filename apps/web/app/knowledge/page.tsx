import PostList from "./PostList";

export default async function KnowledgePage({ searchParams }: PageProps<"/knowledge">) {
  return <PostList page={(await searchParams).page} />;
}
