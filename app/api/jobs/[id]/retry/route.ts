import { retryJob } from "@/lib/queue";
import { fail, ok } from "@/lib/http";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function POST(_: Request, context: RouteParams) {
  const { id } = await context.params;

  try {
    const job = retryJob(id);
    return ok({ job }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to retry job";
    return fail(message, 400);
  }
}
