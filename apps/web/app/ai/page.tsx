import { getNow } from "next-intl/server";
import { currentUser } from "@/lib/session";
import { config } from "@/lib/conversations/store";
import RequestPage from "./RequestPage";

export default async function Page() {
  const user = await currentUser();
  return <RequestPage role={!user ? "guest" : user === "owner" ? "owner" : "reader"}
    options={config()} now={(await getNow()).getTime()} />;
}
