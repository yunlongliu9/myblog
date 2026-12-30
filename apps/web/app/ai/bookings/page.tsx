import { getNow } from "next-intl/server";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/session";
import { config, list } from "@/lib/conversations/store";
import Bookings from "./Bookings";

export default async function Page() {
  const user = await currentUser();
  if (!user) redirect("/login?next=bookings");
  return <Bookings items={list(user)} options={user === "owner" ? config() : null} now={(await getNow()).getTime()} />;
}
