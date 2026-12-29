import { settings } from "@/lib/conversations/config";
import { reconcile, refundUpdate, stripe } from "@/lib/conversations/payments";
import { RequestError } from "@/lib/conversations/store";
import { wake } from "@/lib/conversations/worker";

export async function POST(request: Request) {
  if (!settings().stripe) return new Response(null, { status: 503 });
  const signature = request.headers.get("stripe-signature");
  if (!signature) return new Response(null, { status: 400 });
  let event;
  try {
    event = stripe().webhooks.constructEvent(await request.text(), signature, process.env.CHAT_STRIPE_WEBHOOK_SECRET!);
  } catch {
    return new Response(null, { status: 400 });
  }
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.expired" ||
      event.type === "checkout.session.async_payment_succeeded") {
    try {
      reconcile(event.data.object);
    } catch (error) {
      if (error instanceof RequestError) return new Response(null, { status: error.code });
      throw error;
    }
  } else if (event.type === "refund.updated" || event.type === "refund.failed") {
    refundUpdate(event.data.object);
  }
  wake();
  return new Response(null, { status: 204 });
}
