import { nowIso, uid } from "@/lib/helpers";
import { fail, ok, parseJson } from "@/lib/http";
import { splitScriptIntoPrompts } from "@/lib/prompt-tools";
import { updateStore } from "@/lib/store";

interface Payload {
  projectId: string;
  script: string;
  secondsPerSegment?: number;
}

export async function POST(request: Request) {
  const payload = await parseJson<Payload>(request);

  if (!payload.projectId) {
    return fail("projectId is required");
  }

  if (!payload.script?.trim()) {
    return fail("script is required");
  }

  const prompts = splitScriptIntoPrompts(payload.script);
  const secondsPerSegment = Math.max(4, Math.min(12, payload.secondsPerSegment ?? 8));

  let segmentsCount = 0;

  updateStore((store) => {
    const project = store.projects.find((entry) => entry.id === payload.projectId);
    if (!project) {
      return;
    }

    project.longVideo.promptMode = "progressive";
    project.longVideo.progressivePrompts = prompts.map((entry) => entry.prompt);
    project.longVideo.chunkSeconds = secondsPerSegment;
    project.longVideo.targetTotalSeconds = secondsPerSegment * prompts.length;

    project.segments = prompts.map((entry, index) => ({
      id: uid("seg"),
      projectId: project.id,
      orderIndex: index,
      promptOverride: entry.prompt,
      status: "queued",
      startOffsetSeconds: index * secondsPerSegment,
      endOffsetSeconds: (index + 1) * secondsPerSegment,
      name: entry.title
    }));

    project.timeline = project.segments.map((segment) => ({
      id: uid("clip"),
      projectId: project.id,
      segmentId: segment.id,
      orderIndex: segment.orderIndex,
      label: segment.name,
      trimStart: 0,
      trimEnd: 0
    }));

    project.updatedAt = nowIso();
    project.autosavedAt = nowIso();

    segmentsCount = project.segments.length;
  });

  if (segmentsCount === 0) {
    return fail("Project not found", 404);
  }

  return ok({ prompts, segmentsCount });
}
