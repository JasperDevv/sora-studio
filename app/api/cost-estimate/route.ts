import { fail, ok, parseJson } from "@/lib/http";
import { estimateCost } from "@/lib/prompt-tools";

interface Payload {
  model: string;
  seconds: number;
  variants: number;
}

export async function POST(request: Request) {
  const payload = await parseJson<Payload>(request);

  if (!payload.model || !payload.seconds || !payload.variants) {
    return fail("model, seconds and variants are required");
  }

  const estimate = estimateCost(payload.model, payload.seconds, payload.variants);
  return ok({ estimate });
}
