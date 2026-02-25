import { isMockModeEnabled, resolveApiKey } from "@/lib/api-key";
import { retryJob } from "@/lib/queue";
import { fail, ok } from "@/lib/http";
import { readStore } from "@/lib/store";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(_: Request, context: RouteParams) {
  const { id } = await context.params;
  const store = readStore();
  const previous = store.jobs.find((job) => job.id === id);
  const apiKey = await resolveApiKey();

  if (
    previous &&
    previous.request.type !== "stitch" &&
    !isMockModeEnabled() &&
    !apiKey
  ) {
    return fail("No API key configured. Add an API key from the UI before retrying.", 401);
  }

  try {
    const job = retryJob(id, { apiKey });
    return ok({ job }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to retry job";
    return fail(message, 400);
  }
}
