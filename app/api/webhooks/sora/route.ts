import { timingSafeEqual } from "node:crypto";
import { nowIso } from "@/lib/helpers";
import { addNotification, dispatchExternalNotifications } from "@/lib/notifications";
import { fail, ok, parseJson } from "@/lib/http";
import { updateStore } from "@/lib/store";

interface WebhookEvent {
  id: string;
  object: string;
  created_at: number;
  type: "video.completed" | "video.failed";
  data: {
    id: string;
  };
}

function secureEquals(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }
  return timingSafeEqual(leftBuffer, rightBuffer);
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const expectedSecret = process.env.SORA_WEBHOOK_SECRET;
  const receivedSecret = request.headers.get("x-sora-webhook-secret");

  if (expectedSecret && !receivedSecret) {
    return fail("Unauthorized webhook", 401);
  }

  if (expectedSecret && receivedSecret && !secureEquals(receivedSecret, expectedSecret)) {
    return fail("Unauthorized webhook", 401);
  }

  const event = await parseJson<WebhookEvent>(request);

  if (!event?.type || !event.data?.id) {
    return fail("Invalid event payload", 400);
  }

  updateStore((store) => {
    const video = store.videos.find((entry) => entry.openaiVideoId === event.data.id);

    if (video) {
      video.status = event.type === "video.completed" ? "completed" : "failed";
      video.updatedAt = nowIso();
    }

    const matchingJob = store.jobs.find(
      (job) =>
        job.result?.openaiVideoId === event.data.id ||
        (job.status === "processing" && job.request.remixVideoId === event.data.id)
    );

    if (matchingJob) {
      matchingJob.status = event.type === "video.completed" ? "completed" : "failed";
      matchingJob.updatedAt = nowIso();
      matchingJob.completedAt = nowIso();
      matchingJob.progress = event.type === "video.completed" ? 100 : matchingJob.progress;
      matchingJob.etaSeconds = 0;
    }
  });

  if (event.type === "video.completed") {
    addNotification("success", "Webhook: video completed", `Provider video ${event.data.id} completed.`);
    await dispatchExternalNotifications("Webhook: video completed", `Provider video ${event.data.id} completed.`);
  } else {
    addNotification("error", "Webhook: video failed", `Provider video ${event.data.id} failed.`);
    await dispatchExternalNotifications("Webhook: video failed", `Provider video ${event.data.id} failed.`);
  }

  return ok({ received: true });
}
