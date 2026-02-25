import { readFile } from "node:fs/promises";
import mime from "mime-types";
import { setTimeout as sleep } from "node:timers/promises";
import { ModelId, VideoStatus } from "@/types/studio";

const OPENAI_BASE_URL = process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1";

interface CreateVideoInput {
  model: ModelId;
  prompt: string;
  seconds: number;
  size: string;
  inputReferencePath?: string;
  remixVideoId?: string;
  apiKey?: string;
}

interface PollCallbacks {
  onProgress?: (status: VideoStatus, progress: number) => void;
  signal?: AbortSignal;
}

interface SoraRenderResult {
  providerVideoId: string;
  status: VideoStatus;
  progress: number;
  videoBuffer?: Buffer;
  thumbnailBuffer?: Buffer;
  spritesheetBuffer?: Buffer;
}

interface RetryOptions {
  attempts: number;
  initialDelayMs: number;
  maxDelayMs: number;
}

function normalizeApiKey(value?: string) {
  return value?.trim() || "";
}

function isMockMode() {
  return process.env.SORA_MODE === "mock";
}

async function parseError(response: Response) {
  const text = await response.text();
  return text || `HTTP ${response.status}`;
}

async function openAiRequest(path: string, apiKey: string, init: RequestInit = {}) {
  if (!apiKey) {
    throw new Error("Missing OPENAI_API_KEY");
  }

  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${apiKey}`);

  const response = await fetch(`${OPENAI_BASE_URL}${path}`, {
    ...init,
    headers
  });

  if (!response.ok) {
    throw new Error(await parseError(response));
  }

  return response;
}

async function withRetries<T>(
  operation: () => Promise<T>,
  options: RetryOptions
) {
  let attempt = 0;
  let delay = options.initialDelayMs;
  let lastError: unknown;

  while (attempt < options.attempts) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      attempt += 1;

      if (attempt >= options.attempts) {
        break;
      }

      await sleep(delay);
      delay = Math.min(options.maxDelayMs, delay * 2);
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Operation failed");
}

async function createVideo(input: CreateVideoInput) {
  if (input.remixVideoId) {
    const response = await openAiRequest(`/videos/${input.remixVideoId}/remix`, normalizeApiKey(input.apiKey), {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ prompt: input.prompt })
    });

    return response.json();
  }

  if (input.inputReferencePath) {
    const fileBuffer = await readFile(input.inputReferencePath);
    const fileType = mime.lookup(input.inputReferencePath) || "image/jpeg";
    const fileName = input.inputReferencePath.split("/").pop() || "reference.jpg";

    const form = new FormData();
    form.append("prompt", input.prompt);
    form.append("model", input.model);
    form.append("seconds", String(input.seconds));
    form.append("size", input.size);
    form.append("input_reference", new Blob([fileBuffer], { type: fileType as string }), fileName);

    const response = await openAiRequest("/videos", normalizeApiKey(input.apiKey), {
      method: "POST",
      body: form
    });

    return response.json();
  }

  const response = await openAiRequest("/videos", normalizeApiKey(input.apiKey), {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: input.model,
      prompt: input.prompt,
      seconds: String(input.seconds),
      size: input.size
    })
  });

  return response.json();
}

async function retrieveVideo(videoId: string, apiKey: string) {
  const response = await openAiRequest(`/videos/${videoId}`, apiKey);
  return response.json();
}

async function downloadVariant(videoId: string, apiKey: string, variant: "video" | "thumbnail" | "spritesheet") {
  const response = await openAiRequest(`/videos/${videoId}/content?variant=${variant}`, apiKey);
  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

export async function createAndPollVideo(input: CreateVideoInput, callbacks: PollCallbacks = {}): Promise<SoraRenderResult> {
  const apiKey = normalizeApiKey(input.apiKey);

  if (isMockMode()) {
    const providerVideoId = `mock_${Date.now()}`;
    let progress = 0;

    callbacks.onProgress?.("queued", progress);
    await sleep(700, undefined, { signal: callbacks.signal }).catch(() => {
      throw new Error("Generation canceled");
    });

    for (let i = 0; i < 8; i += 1) {
      progress = Math.min(95, progress + 12);
      callbacks.onProgress?.("in_progress", progress);
      await sleep(700, undefined, { signal: callbacks.signal }).catch(() => {
        throw new Error("Generation canceled");
      });
    }

    callbacks.onProgress?.("completed", 100);

    return {
      providerVideoId,
      status: "completed",
      progress: 100
    };
  }

  const created = await createVideo({ ...input, apiKey });
  const videoId = created.id as string;
  let status = created.status as VideoStatus;
  let progress = Number(created.progress ?? 0);

  callbacks.onProgress?.(status, progress);

  while (status === "queued" || status === "in_progress") {
    await sleep(4000, undefined, { signal: callbacks.signal }).catch(() => {
      throw new Error("Generation canceled");
    });

    const state = await retrieveVideo(videoId, apiKey);
    status = state.status as VideoStatus;
    progress = Number(state.progress ?? progress);
    callbacks.onProgress?.(status, progress);
  }

  if (status !== "completed") {
    return {
      providerVideoId: videoId,
      status,
      progress
    };
  }

  const videoBuffer = await withRetries(
    () => downloadVariant(videoId, apiKey, "video"),
    {
      attempts: 6,
      initialDelayMs: 2500,
      maxDelayMs: 20_000
    }
  );

  const thumbnailBuffer = await withRetries(
    () => downloadVariant(videoId, apiKey, "thumbnail"),
    {
      attempts: 4,
      initialDelayMs: 1500,
      maxDelayMs: 10_000
    }
  ).catch(() => undefined);

  const spritesheetBuffer = await withRetries(
    () => downloadVariant(videoId, apiKey, "spritesheet"),
    {
      attempts: 4,
      initialDelayMs: 1500,
      maxDelayMs: 10_000
    }
  ).catch(() => undefined);

  return {
    providerVideoId: videoId,
    status,
    progress,
    videoBuffer,
    thumbnailBuffer,
    spritesheetBuffer
  };
}

export async function listProviderVideos(limit = 20, after?: string, apiKey?: string) {
  if (isMockMode()) {
    return { data: [] };
  }

  const query = new URLSearchParams();
  query.set("limit", String(limit));
  if (after) {
    query.set("after", after);
  }

  const response = await openAiRequest(`/videos?${query.toString()}`, normalizeApiKey(apiKey));
  return response.json();
}

export async function deleteProviderVideo(videoId: string, apiKey?: string) {
  if (isMockMode()) {
    return { id: videoId, deleted: true };
  }

  const response = await openAiRequest(`/videos/${videoId}`, normalizeApiKey(apiKey), {
    method: "DELETE"
  });

  return response.json();
}
