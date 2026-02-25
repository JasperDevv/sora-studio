import { enqueueJob } from "@/lib/queue";
import { fail, ok, parseJson } from "@/lib/http";
import { readStore } from "@/lib/store";

interface Payload {
  projectId: string;
}

export async function POST(request: Request) {
  const payload = await parseJson<Payload>(request);

  if (!payload.projectId) {
    return fail("projectId is required");
  }

  const store = readStore();
  const project = store.projects.find((entry) => entry.id === payload.projectId);

  if (!project) {
    return fail("Project not found", 404);
  }

  const job = enqueueJob({
    projectId: payload.projectId,
    type: "stitch",
    prompt: `Stitch timeline for ${project.name}`,
    model: project.videoSettings.model,
    seconds: project.longVideo.targetTotalSeconds,
    size: `${project.videoSettings.width}x${project.videoSettings.height}`,
    width: project.videoSettings.width,
    height: project.videoSettings.height,
    fps: project.videoSettings.fps
  });

  return ok({ job }, { status: 201 });
}
