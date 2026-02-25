import { nowIso } from "@/lib/helpers";
import { fail, ok, parseJson } from "@/lib/http";
import { updateStore } from "@/lib/store";
import { Project } from "@/types/studio";

interface RouteParams {
  params: Promise<{
    id: string;
  }>;
}

interface SegmentsPayload {
  segments: Project["segments"];
  timeline?: Project["timeline"];
}

export async function PATCH(request: Request, context: RouteParams) {
  const { id } = await context.params;
  const payload = await parseJson<SegmentsPayload>(request);

  let project: Project | undefined;

  updateStore((store) => {
    const target = store.projects.find((entry) => entry.id === id);
    if (!target) {
      return;
    }

    target.segments = payload.segments;

    if (payload.timeline) {
      target.timeline = payload.timeline;
    }

    target.updatedAt = nowIso();
    target.autosavedAt = nowIso();
    project = target;
  });

  if (!project) {
    return fail("Project not found", 404);
  }

  return ok({ project });
}
