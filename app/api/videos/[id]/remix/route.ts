import { enqueueJob } from "@/lib/queue";
import { isMockModeEnabled, resolveApiKey } from "@/lib/api-key";
import { fail, ok, parseJson } from "@/lib/http";
import { readStore } from "@/lib/store";

interface RouteParams {
  params: Promise<{ id: string }>;
}

interface Payload {
  prompt: string;
  projectId?: string;
  changeType?: "color palette" | "lighting" | "object" | "environment" | "mood";
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: RouteParams) {
  const { id } = await context.params;
  const payload = await parseJson<Payload>(request);
  const apiKey = await resolveApiKey();

  if (!payload.prompt?.trim()) {
    return fail("prompt is required");
  }

  if (!isMockModeEnabled() && !apiKey) {
    return fail("No API key configured. Add an API key from the UI before rendering.", 401);
  }

  const store = readStore();
  const sourceVideo = store.videos.find((video) => video.id === id);

  if (!sourceVideo) {
    return fail("Source video not found", 404);
  }

  const projectId = payload.projectId ?? sourceVideo.projectId;
  const project = store.projects.find((entry) => entry.id === projectId);

  if (!project) {
    return fail("Project not found", 404);
  }

  const remixPrompt = payload.changeType
    ? `${payload.prompt.trim()}\n\nMake only this focused change: ${payload.changeType}.`
    : payload.prompt.trim();

  const job = enqueueJob({
    projectId,
    type: "remix",
    prompt: remixPrompt,
    negativePrompt: project.promptConfig.negativePrompt,
    model: project.videoSettings.model,
    seconds: project.videoSettings.seconds,
    size: `${project.videoSettings.width}x${project.videoSettings.height}`,
    width: project.videoSettings.width,
    height: project.videoSettings.height,
    fps: project.videoSettings.fps,
    remixVideoId: sourceVideo.openaiVideoId ?? sourceVideo.id
  }, { apiKey });

  return ok({ job }, { status: 201 });
}
