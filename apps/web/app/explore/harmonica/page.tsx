import Notebook from "@/components/notebook/Notebook";

export const metadata = { title: "Harmonica · Yunlong Liu" };

export default async function Harmonica({ searchParams }: PageProps<"/explore/harmonica">) {
  return <Notebook kind="score" query={await searchParams} />;
}
