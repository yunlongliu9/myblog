import { currentUser } from "@/lib/session";
import { record } from "@/lib/conversations/store";
import { duration } from "@/lib/conversations/model";

function stamp(date: number) {
  return new Date(date).toISOString().replaceAll(/[-:]/g, "").replace(".000Z", "Z").replace(/\.\d+Z$/, "Z");
}

export async function GET(_: Request, context: RouteContext<"/api/conversations/[id]/calendar">) {
  const user = await currentUser();
  const item = record((await context.params).id);
  if (!user || !item || (user !== "owner" && item.reader !== user) || item.status !== "confirmed") {
    return new Response(null, { status: 404 });
  }
  const body = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Yunlong Liu//Private Conversation//EN",
    "BEGIN:VEVENT", "UID:" + item.id + "@yunlongliu.tech", "CLASS:PRIVATE",
    "SUMMARY:Conversation with Yunlong Liu", "DTSTAMP:" + stamp(Date.now()),
    "DTSTART:" + stamp(item.starts), "DTEND:" + stamp(item.starts + duration),
    "END:VEVENT", "END:VCALENDAR", "",
  ].join("\r\n");
  return new Response(body, { headers: {
    "Content-Type":"text/calendar; charset=utf-8", "Cache-Control":"private, no-store",
    "Content-Disposition":'attachment; filename="conversation.ics"',
  }});
}
