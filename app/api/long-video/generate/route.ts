import { enqueueLongVideoGeneration } from "@/lib/queue";
import { isMockModeEnabled, resolveApiKey } from "@/lib/api-key";
import { fail, ok, parseJson } from "@/lib/http";

interface Payload {
  projectId: string;
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const payload = await parseJson<Payload>(request);

  if (!payload.projectId) {
    return fail("projectId is required");
  }

  const apiKey = await resolveApiKey();
  if (!isMockModeEnabled() && !apiKey) {
    return fail("No API key configured. Add an API key from the UI before rendering.", 401);
  }

  try {
    const result = enqueueLongVideoGeneration(payload.projectId, { apiKey });
    return ok(result, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to start long video generation";
    return fail(message, 400);
  }
}
