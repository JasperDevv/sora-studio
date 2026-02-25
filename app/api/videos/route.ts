import { isMockModeEnabled, resolveApiKey } from "@/lib/api-key";
import { fail, ok } from "@/lib/http";
import { listProviderVideos } from "@/lib/sora-client";
import { readStore } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const source = searchParams.get("source") ?? "local";
  const projectId = searchParams.get("projectId");

  const store = readStore();
  const localVideos = projectId
    ? store.videos.filter((video) => video.projectId === projectId)
    : store.videos;

  if (source === "provider") {
    try {
      const apiKey = await resolveApiKey();
      if (!isMockModeEnabled() && !apiKey) {
        return fail("No API key configured. Add an API key from the UI to view provider videos.", 401, {
          videos: localVideos
        });
      }
      const provider = await listProviderVideos(
        Number(searchParams.get("limit") ?? 20),
        searchParams.get("after") ?? undefined,
        apiKey
      );
      return ok({ videos: localVideos, provider });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to list provider videos";
      return fail(message, 500, { videos: localVideos });
    }
  }

  return ok({ videos: localVideos });
}
