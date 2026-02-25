import { rmSync } from "node:fs";
import { isMockModeEnabled, resolveApiKey } from "@/lib/api-key";
import { deleteProviderVideo } from "@/lib/sora-client";
import { fail, ok } from "@/lib/http";
import { updateStore } from "@/lib/store";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(request: Request, context: RouteParams) {
  const { id } = await context.params;
  const { searchParams } = new URL(request.url);
  const deleteProvider = searchParams.get("provider") === "1";
  const apiKey = await resolveApiKey();

  if (deleteProvider && !isMockModeEnabled() && !apiKey) {
    return fail("No API key configured. Add an API key from the UI before provider deletion.", 401);
  }

  let found = false;
  let providerId: string | undefined;

  updateStore((store) => {
    const video = store.videos.find((entry) => entry.id === id);
    if (!video) {
      return;
    }

    found = true;
    providerId = video.openaiVideoId;

    [video.localPath, video.thumbnailPath, video.spritesheetPath, video.lastFramePath]
      .filter(Boolean)
      .forEach((path) => {
        try {
          rmSync(path as string, { force: true });
        } catch {
          // ignore cleanup failures
        }
      });

    store.videos = store.videos.filter((entry) => entry.id !== id);

    store.projects.forEach((project) => {
      project.segments.forEach((segment) => {
        if (segment.videoId === id) {
          segment.videoId = undefined;
          segment.status = "queued";
        }
      });

      project.timeline.forEach((clip) => {
        if (clip.videoId === id) {
          clip.videoId = undefined;
        }
      });
    });
  });

  if (!found) {
    return fail("Video not found", 404);
  }

  if (deleteProvider && providerId) {
    await deleteProviderVideo(providerId, apiKey).catch(() => undefined);
  }

  return ok({ deleted: true, providerDeleted: deleteProvider && Boolean(providerId) });
}
