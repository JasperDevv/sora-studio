import { rmSync } from "node:fs";
import { isMockModeEnabled, resolveApiKey } from "@/lib/api-key";
import { deleteProviderVideo } from "@/lib/sora-client";
import { fail, ok, parseJson } from "@/lib/http";
import { updateStore } from "@/lib/store";

interface Payload {
  removeFromProvider?: boolean;
  onlyUnused?: boolean;
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const payload = await parseJson<Payload>(request).catch(
    () => ({} as Payload)
  );
  const apiKey = await resolveApiKey();

  if (payload.removeFromProvider && !isMockModeEnabled() && !apiKey) {
    return fail("No API key configured. Add an API key from the UI before provider deletion.", 401);
  }

  const removed: string[] = [];

  let providerDeletes = 0;

  updateStore((store) => {
    const usedVideoIds = new Set(
      store.projects.flatMap((project) => project.timeline.map((clip) => clip.videoId).filter(Boolean))
    );

    const candidates = store.videos.filter((video) => {
      if (!payload.onlyUnused) {
        return true;
      }
      return !usedVideoIds.has(video.id);
    });

    candidates.forEach((video) => {
      removed.push(video.id);
      [video.localPath, video.thumbnailPath, video.spritesheetPath, video.lastFramePath]
        .filter(Boolean)
        .forEach((path) => {
          try {
            rmSync(path as string, { force: true });
          } catch {
            // ignore
          }
        });

      if (payload.removeFromProvider && video.openaiVideoId) {
        providerDeletes += 1;
        void deleteProviderVideo(video.openaiVideoId, apiKey).catch(() => undefined);
      }
    });

    store.videos = store.videos.filter((video) => !removed.includes(video.id));

    store.projects.forEach((project) => {
      project.timeline.forEach((clip) => {
        if (clip.videoId && removed.includes(clip.videoId)) {
          clip.videoId = undefined;
        }
      });

      project.segments.forEach((segment) => {
        if (segment.videoId && removed.includes(segment.videoId)) {
          segment.videoId = undefined;
          segment.status = "queued";
        }
      });
    });
  });

  return ok({ removedCount: removed.length, providerDeletes });
}
