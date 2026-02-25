import { cancelQueuedOrRunningJob } from "@/lib/queue";
import { fail, ok } from "@/lib/http";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function POST(_: Request, context: RouteParams) {
  const { id } = await context.params;
  const canceled = cancelQueuedOrRunningJob(id);

  if (!canceled) {
    return fail("Job not found or cannot be canceled", 404);
  }

  return ok({ canceled: true });
}
