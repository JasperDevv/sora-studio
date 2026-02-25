import { nowIso, uid } from "@/lib/helpers";
import { fail, ok } from "@/lib/http";
import { updateStore } from "@/lib/store";
import { Project } from "@/types/studio";

interface RouteParams {
  params: Promise<{
    id: string;
  }>;
}

export async function POST(_: Request, context: RouteParams) {
  const { id } = await context.params;

  let duplicated: Project | undefined;

  updateStore((store) => {
    const source = store.projects.find((project) => project.id === id);
    if (!source) {
      return;
    }

    const now = nowIso();

    duplicated = {
      ...source,
      id: uid("proj"),
      name: `${source.name} Copy`,
      createdAt: now,
      updatedAt: now,
      autosavedAt: now,
      versions: source.versions.map((version) => ({
        ...version,
        id: uid("ver"),
        projectId: ""
      })),
      segments: source.segments.map((segment) => ({
        ...segment,
        id: uid("seg"),
        projectId: "",
        status: "queued",
        videoId: undefined,
        sourceJobId: undefined,
        previousFrameVideoId: undefined
      })),
      timeline: source.timeline.map((clip) => ({
        ...clip,
        id: uid("clip"),
        projectId: "",
        videoId: undefined
      })),
      referenceImages: source.referenceImages.map((reference) => ({
        ...reference,
        id: uid("ref")
      }))
    };

    duplicated.versions = duplicated.versions.map((version) => ({
      ...version,
      projectId: duplicated!.id
    }));

    duplicated.segments = duplicated.segments.map((segment) => ({
      ...segment,
      projectId: duplicated!.id
    }));

    duplicated.timeline = duplicated.timeline.map((clip) => ({
      ...clip,
      projectId: duplicated!.id,
      segmentId: duplicated!.segments.find((segment) => segment.orderIndex === clip.orderIndex)?.id ?? clip.segmentId
    }));

    store.projects.unshift(duplicated);
  });

  if (!duplicated) {
    return fail("Project not found", 404);
  }

  return ok({ project: duplicated }, { status: 201 });
}
