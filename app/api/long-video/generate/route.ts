import { enqueueLongVideoGeneration } from "@/lib/queue";
import { fail, ok, parseJson } from "@/lib/http";

interface Payload {
  projectId: string;
}

export async function POST(request: Request) {
  const payload = await parseJson<Payload>(request);

  if (!payload.projectId) {
    return fail("projectId is required");
  }

  try {
    const result = enqueueLongVideoGeneration(payload.projectId);
    return ok(result, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to start long video generation";
    return fail(message, 400);
  }
}
