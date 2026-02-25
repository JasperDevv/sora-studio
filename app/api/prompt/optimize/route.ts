import { ok, parseJson } from "@/lib/http";
import { optimizePrompt, validatePrompt } from "@/lib/prompt-tools";

interface Payload {
  prompt: string;
}

export async function POST(request: Request) {
  const payload = await parseJson<Payload>(request);

  const optimizedPrompt = optimizePrompt(payload.prompt ?? "");
  const validation = validatePrompt(payload.prompt ?? "");

  return ok({
    optimizedPrompt,
    validation
  });
}
