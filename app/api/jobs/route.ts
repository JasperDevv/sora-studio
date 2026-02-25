import { enqueueBatch, enqueueJob, enqueueLongVideoGeneration, startQueue } from "@/lib/queue";
import { fail, ok, parseJson } from "@/lib/http";
import { readStore } from "@/lib/store";
import { JobRequest } from "@/types/studio";

interface CreateJobPayload {
  action?: "generate" | "batch" | "remix" | "stitch" | "long_video";
  projectId: string;
  variants?: number;
  request?: Partial<JobRequest>;
}

export async function GET(request: Request) {
  startQueue();

  const { searchParams } = new URL(request.url);
  const projectId = searchParams.get("projectId");

  const store = readStore();

  const jobs = projectId ? store.jobs.filter((job) => job.projectId === projectId) : store.jobs;

  return ok({ jobs });
}

export async function POST(request: Request) {
  const payload = await parseJson<CreateJobPayload>(request);

  if (!payload.projectId) {
    return fail("projectId is required");
  }

  const store = readStore();
  const project = store.projects.find((entry) => entry.id === payload.projectId);

  if (!project) {
    return fail("Project not found", 404);
  }

  if (payload.action === "batch") {
    const variants = Math.max(1, Math.min(20, payload.variants ?? project.batchSettings.variants));
    const jobs = enqueueBatch(payload.projectId, variants, payload.request);
    return ok({ jobs }, { status: 201 });
  }

  if (payload.action === "long_video") {
    const result = enqueueLongVideoGeneration(payload.projectId);
    return ok(result, { status: 201 });
  }

  const requestPayload: JobRequest = {
    projectId: payload.projectId,
    type: payload.request?.type ?? "generate",
    prompt: payload.request?.prompt ?? project.promptConfig.mainPrompt,
    negativePrompt: payload.request?.negativePrompt ?? project.promptConfig.negativePrompt,
    model: payload.request?.model ?? project.videoSettings.model,
    seconds: payload.request?.seconds ?? project.videoSettings.seconds,
    size: payload.request?.size ?? `${project.videoSettings.width}x${project.videoSettings.height}`,
    width: payload.request?.width ?? project.videoSettings.width,
    height: payload.request?.height ?? project.videoSettings.height,
    fps: payload.request?.fps ?? project.videoSettings.fps,
    seed: payload.request?.seed,
    referenceImageIds: payload.request?.referenceImageIds,
    remixVideoId: payload.request?.remixVideoId,
    segmentId: payload.request?.segmentId
  };

  const job = enqueueJob(requestPayload);
  return ok({ job }, { status: 201 });
}
