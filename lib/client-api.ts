import { AppSettings, Job, Project, StoreData, VideoAsset } from "@/types/studio";

interface ApiKeyStatus {
  mode: "mock" | "live";
  hasKey: boolean;
  source: "session" | "environment" | "none";
  maskedKey: string | null;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {})
    }
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => ({ error: "Request failed" }));
    throw new Error(payload.error || `Request failed with ${response.status}`);
  }

  return (await response.json()) as T;
}

export const api = {
  getApiKeyStatus: () => request<ApiKeyStatus>("/api/auth/api-key"),
  setApiKey: (apiKey: string) =>
    request<ApiKeyStatus>("/api/auth/api-key", {
      method: "POST",
      body: JSON.stringify({ apiKey })
    }),
  clearApiKey: () =>
    request<ApiKeyStatus>("/api/auth/api-key", {
      method: "DELETE"
    }),
  loadState: () => request<StoreData>("/api/state"),
  createProject: (payload: { name: string; folder: string; tags: string }) => request<{ project: Project }>("/api/projects", {
    method: "POST",
    body: JSON.stringify(payload)
  }),
  updateProject: (id: string, payload: Record<string, unknown>) =>
    request<{ project: Project }>(`/api/projects/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload)
    }),
  duplicateProject: (id: string) => request<{ project: Project }>(`/api/projects/${id}/duplicate`, { method: "POST" }),
  archiveProject: (id: string, archived: boolean) =>
    request<{ project: Project }>(`/api/projects/${id}/archive`, {
      method: "POST",
      body: JSON.stringify({ archived })
    }),
  deleteProject: (id: string) => request<{ deleted: boolean }>(`/api/projects/${id}`, { method: "DELETE" }),
  snapshotProject: (id: string, label?: string) =>
    request<{ created: string }>(`/api/projects/${id}/versions`, {
      method: "POST",
      body: JSON.stringify({ action: "create", label })
    }),
  restoreProjectVersion: (id: string, versionId: string) =>
    request<{ restored: string }>(`/api/projects/${id}/versions`, {
      method: "POST",
      body: JSON.stringify({ action: "restore", versionId })
    }),
  enqueueBatch: (projectId: string, variants: number) =>
    request<{ jobs: Job[] }>("/api/jobs", {
      method: "POST",
      body: JSON.stringify({ action: "batch", projectId, variants })
    }),
  enqueueGenerate: (projectId: string) =>
    request<{ job: Job }>("/api/jobs", {
      method: "POST",
      body: JSON.stringify({ action: "generate", projectId })
    }),
  enqueueLongVideo: (projectId: string) =>
    request<{ jobs: Job[] }>("/api/long-video/generate", {
      method: "POST",
      body: JSON.stringify({ projectId })
    }),
  enqueueStitch: (projectId: string) =>
    request<{ job: Job }>("/api/timeline/stitch", {
      method: "POST",
      body: JSON.stringify({ projectId })
    }),
  cancelJob: (jobId: string) => request(`/api/jobs/${jobId}/cancel`, { method: "POST" }),
  retryJob: (jobId: string) => request<{ job: Job }>(`/api/jobs/${jobId}/retry`, { method: "POST" }),
  remixVideo: (videoId: string, payload: { projectId: string; prompt: string; changeType: string }) =>
    request<{ job: Job }>(`/api/videos/${videoId}/remix`, {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  deleteVideo: (videoId: string, removeProvider = false) =>
    request(`/api/videos/${videoId}/delete?provider=${removeProvider ? "1" : "0"}`, {
      method: "DELETE"
    }),
  optimizePrompt: (prompt: string) =>
    request<{ optimizedPrompt: string; validation: { valid: boolean; reason: string } }>("/api/prompt/optimize", {
      method: "POST",
      body: JSON.stringify({ prompt })
    }),
  updateSettings: (settings: Partial<AppSettings>) =>
    request("/api/settings", {
      method: "PATCH",
      body: JSON.stringify({ settings })
    }),
  uploadReference: async (projectId: string, role: string, file: File) => {
    const form = new FormData();
    form.append("projectId", projectId);
    form.append("role", role);
    form.append("file", file);

    const response = await fetch("/api/upload", {
      method: "POST",
      body: form
    });

    if (!response.ok) {
      const payload = await response.json().catch(() => ({ error: "Upload failed" }));
      throw new Error(payload.error || "Upload failed");
    }

    return response.json() as Promise<{ reference: Project["referenceImages"][number] }>;
  },
  archiveVideos: (videoIds: string[]) =>
    request("/api/storage/archive", {
      method: "POST",
      body: JSON.stringify({ videoIds })
    }),
  pruneStorage: (payload: { removeFromProvider: boolean; onlyUnused: boolean }) =>
    request("/api/storage/prune", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  storyboard: (script: string, secondsPerScene: number) =>
    request<{ scenes: { title: string; prompt: string; seconds: number }[] }>("/api/storyboard", {
      method: "POST",
      body: JSON.stringify({ script, secondsPerScene })
    }),
  scriptPipeline: (projectId: string, script: string, secondsPerSegment: number) =>
    request("/api/script-pipeline", {
      method: "POST",
      body: JSON.stringify({ projectId, script, secondsPerSegment })
    }),
  estimateCost: (model: string, seconds: number, variants: number) =>
    request<{ estimate: { perSecondUsd: number; estimatedTotalUsd: number } }>("/api/cost-estimate", {
      method: "POST",
      body: JSON.stringify({ model, seconds, variants })
    }),
  saveTimeline: (projectId: string, segments: Project["segments"], timeline: Project["timeline"]) =>
    request(`/api/projects/${projectId}/segments`, {
      method: "PATCH",
      body: JSON.stringify({ segments, timeline })
    }),
  updateVideo: (videoId: string, payload: { tags?: string[]; prompt?: string }) =>
    request<{ video: VideoAsset }>(`/api/videos/${videoId}`, {
      method: "PATCH",
      body: JSON.stringify(payload)
    })
};
