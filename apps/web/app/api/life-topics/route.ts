import { submitTopic } from "../topics/submit";

// Older open Life Tips pages still use this address.
export function POST(request: Request) {
  return submitTopic(request, "life");
}
