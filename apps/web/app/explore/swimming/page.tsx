import Notebook from "@/components/notebook/Notebook";

export const metadata = { title: "Swimming · Yunlong Liu" };

export default async function Swimming({ searchParams }: PageProps<"/explore/swimming">) {
  const query = await searchParams;
  return <Notebook kind={query.tab === "tips" ? "tip" : "swim"} query={query} />;
}
