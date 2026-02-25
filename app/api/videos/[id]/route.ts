import { nowIso } from "@/lib/helpers";
import { fail, ok, parseJson } from "@/lib/http";
import { updateStore } from "@/lib/store";
import { VideoAsset } from "@/types/studio";

interface RouteParams {
  params: Promise<{ id: string }>;
}

interface Payload {
  tags?: string[];
  prompt?: string;
}

export async function GET(_: Request, context: RouteParams) {
  const { id } = await context.params;
  let video: VideoAsset | undefined;

  updateStore((store) => {
    video = store.videos.find((entry) => entry.id === id);
  });

  if (!video) {
    return fail("Video not found", 404);
  }

  return ok({ video });
}

export async function PATCH(request: Request, context: RouteParams) {
  const { id } = await context.params;
  const payload = await parseJson<Payload>(request);

  let video: VideoAsset | undefined;

  updateStore((store) => {
    const target = store.videos.find((entry) => entry.id === id);
    if (!target) {
      return;
    }

    if (payload.tags) {
      target.tags = payload.tags;
    }

    if (payload.prompt) {
      target.prompt = payload.prompt;
    }

    target.updatedAt = nowIso();
    video = target;
  });

  if (!video) {
    return fail("Video not found", 404);
  }

  return ok({ video });
}
