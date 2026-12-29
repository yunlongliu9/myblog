import { getNow } from "next-intl/server";
import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/lib/session";
import { detail, RequestError } from "@/lib/conversations/store";
import Thread from "./Thread";

export default async function Page({ params }: PageProps<"/ai/bookings/[id]">) {
  const user = await currentUser();
  const { id } = await params;
  if (!user) redirect("/login?next=" + encodeURIComponent(id));
  let initial;
  try {
    initial = detail(id, user);
  } catch (error) {
    if (error instanceof RequestError) notFound();
    throw error;
  }
  return <Thread key={id} initial={initial} owner={user === "owner"} now={(await getNow()).getTime()} />;
}
