import { submitTopic } from "../submit";

export async function POST(request: Request, context: RouteContext<"/api/topics/[category]">) {
  const { category } = await context.params;
  return submitTopic(request, category);
}
