import { fail, ok, parseJson } from "@/lib/http";
import { buildStoryboardFromScript } from "@/lib/prompt-tools";

interface Payload {
  script: string;
  secondsPerScene?: number;
}

export async function POST(request: Request) {
  const payload = await parseJson<Payload>(request);

  if (!payload.script?.trim()) {
    return fail("script is required");
  }

  const scenes = buildStoryboardFromScript(payload.script, payload.secondsPerScene ?? 8);

  return ok({ scenes });
}
