import { fail, ok } from "@/lib/http";
import { listProviderVideos } from "@/lib/sora-client";
import { readStore } from "@/lib/store";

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
      const provider = await listProviderVideos(Number(searchParams.get("limit") ?? 20), searchParams.get("after") ?? undefined);
      return ok({ videos: localVideos, provider });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to list provider videos";
      return fail(message, 500, { videos: localVideos });
    }
  }

  return ok({ videos: localVideos });
}
