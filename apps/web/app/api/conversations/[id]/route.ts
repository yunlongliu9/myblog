import { currentUser } from "@/lib/session";
import { detail, RequestError } from "@/lib/conversations/store";

export async function GET(request: Request, context: RouteContext<"/api/conversations/[id]">) {
  const user = await currentUser();
  if (!user) return new Response(null, {status: 401});
  const { id } = await context.params;
  const after = Number(new URL(request.url).searchParams.get("after"));
  if (!Number.isSafeInteger(after) || after < 0) return new Response(null, {status: 400});
  try {
    return Response.json(detail(id, user, after), {headers: {"Cache-Control":"private, no-store"}});
  } catch (error) {
    if (error instanceof RequestError) return new Response(null, {status: error.code});
    throw error;
  }
}
