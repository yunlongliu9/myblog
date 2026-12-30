import { currentUser, sameOrigin } from "@/lib/session";
import { act } from "@/lib/conversations/actions";
import { maintenance, RequestError } from "@/lib/conversations/store";
import { wake } from "@/lib/conversations/worker";

export async function POST(request: Request) {
  const fail = (error: string, status: number) => Response.json({ error }, { status });
  if (!sameOrigin(request)) return fail("forbidden", 403);
  const user = await currentUser();
  if (!user) return fail("login", 401);
  if (!request.headers.get("content-type")?.startsWith("application/json") ||
      Number(request.headers.get("content-length")) > 12288) return fail("invalid", 400);
  const data = await request.json().catch(() => null);
  if (!data || typeof data.action !== "string") return fail("invalid", 400);
  try {
    maintenance();
    const result = await act(user, data);
    if (data.action !== "message") wake();
    return Response.json(result);
  } catch (error) {
    if (error instanceof RequestError) return fail(error.key, error.code);
    return fail("failed", 503);
  }
}
