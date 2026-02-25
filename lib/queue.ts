import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import {
  clampNumber,
  ensureDirectory,
  GENERATED_PUBLIC_DIR,
  nowIso,
  resolveStoragePath,
  segmentPrompt,
  uid
} from "@/lib/helpers";
import { addNotification, dispatchExternalNotifications } from "@/lib/notifications";
import { createAndPollVideo } from "@/lib/sora-client";
import { readStore, updateStore } from "@/lib/store";
import {
  createMockVideo,
  createSpritesheet,
  createThumbnail,
  extractLastFrame,
  publicUrlForGenerated,
  stitchVideos
} from "@/lib/video-utils";
import { Job, JobRequest, Project, Segment, VideoAsset } from "@/types/studio";

const averageRenderSeconds = 75;

const queueState: {
  running: boolean;
  controllers: Map<string, AbortController>;
  apiKeys: Map<string, string>;
} = {
  running: false,
  controllers: new Map(),
  apiKeys: new Map()
};

function parseSize(size: string) {
  const [widthStr, heightStr] = size.split("x");
  return {
    width: Number(widthStr) || 1280,
    height: Number(heightStr) || 720
  };
}

function estimateEta(queuePosition: number, seconds: number) {
  return Math.max(10, queuePosition * averageRenderSeconds + Math.round(seconds * 1.8));
}

function refreshQueuePositions() {
  updateStore((store) => {
    const queued = store.jobs
      .filter((job) => job.status === "queued")
      .sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt));

    queued.forEach((job, index) => {
      const current = store.jobs.find((entry) => entry.id === job.id);
      if (current) {
        current.queuePosition = index + 1;
        current.etaSeconds = estimateEta(index + 1, current.request.seconds);
      }
    });
  });
}

function findNextQueuedJob() {
  const store = readStore();
  const queued = store.jobs
    .filter((job) => job.status === "queued")
    .sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt));
  return queued[0];
}

function withProject(store: ReturnType<typeof readStore>, projectId: string) {
  return store.projects.find((project) => project.id === projectId);
}

function pickSegmentPrompt(project: Project, segment: Segment) {
  if (segment.promptOverride?.trim()) {
    return segment.promptOverride;
  }

  if (project.longVideo.promptMode === "progressive") {
    const value = project.longVideo.progressivePrompts[segment.orderIndex];
    if (value?.trim()) {
      return value;
    }
  }

  const total = Math.max(1, project.segments.length);
  return segmentPrompt(project.promptConfig.mainPrompt, segment.orderIndex, total);
}

function updateProjectAfterJob(projectId: string) {
  updateStore((store) => {
    const project = withProject(store, projectId);
    if (!project) {
      return;
    }

    const now = nowIso();
    project.updatedAt = now;
    project.autosavedAt = now;
  });
}

async function persistVideoArtifacts(video: VideoAsset, buffers?: { video?: Buffer; thumbnail?: Buffer; spritesheet?: Buffer }) {
  ensureDirectory(GENERATED_PUBLIC_DIR);

  const videoFileName = `${video.id}.mp4`;
  const videoPath = join(GENERATED_PUBLIC_DIR, videoFileName);

  if (buffers?.video) {
    writeFileSync(videoPath, buffers.video);
  } else {
    await createMockVideo({
      outputPath: videoPath,
      width: video.width,
      height: video.height,
      seconds: video.seconds,
      prompt: video.prompt,
      subtitle: video.model === "sora-2-pro" ? "Sora 2 Pro Mock" : "Sora 2 Mock"
    });
  }

  const thumbnailName = `${video.id}-thumb.jpg`;
  const thumbnailPath = join(GENERATED_PUBLIC_DIR, thumbnailName);

  if (buffers?.thumbnail) {
    writeFileSync(thumbnailPath, buffers.thumbnail);
  } else {
    await createThumbnail(videoPath, thumbnailPath);
  }

  const spritesheetName = `${video.id}-spritesheet.jpg`;
  const spritesheetPath = join(GENERATED_PUBLIC_DIR, spritesheetName);

  if (buffers?.spritesheet) {
    writeFileSync(spritesheetPath, buffers.spritesheet);
  } else {
    await createSpritesheet(videoPath, spritesheetPath);
  }

  const lastFrameName = `${video.id}-lastframe.jpg`;
  const lastFramePath = join(GENERATED_PUBLIC_DIR, lastFrameName);
  await extractLastFrame(videoPath, lastFramePath);

  video.localPath = videoPath;
  video.downloadUrl = publicUrlForGenerated(videoFileName);
  video.thumbnailPath = thumbnailPath;
  video.thumbnailUrl = publicUrlForGenerated(thumbnailName);
  video.spritesheetPath = spritesheetPath;
  video.spritesheetUrl = publicUrlForGenerated(spritesheetName);
  video.lastFramePath = lastFramePath;
  video.lastFrameUrl = publicUrlForGenerated(lastFrameName);
}

function resolveInputReferencePath(project: Project, request: JobRequest) {
  if (request.segmentId && project.longVideo.autoContinue) {
    const segment = project.segments.find((entry) => entry.id === request.segmentId);
    if (segment && segment.orderIndex > 0) {
      const previousSegment = project.segments.find((entry) => entry.orderIndex === segment.orderIndex - 1);
      if (previousSegment?.videoId) {
        const store = readStore();
        const previousVideo = store.videos.find((video) => video.id === previousSegment.videoId);
        if (previousVideo?.lastFramePath) {
          return previousVideo.lastFramePath;
        }
      }
    }
  }

  const explicitId = request.referenceImageIds?.[0];

  if (explicitId) {
    const reference = project.referenceImages.find((image) => image.id === explicitId);
    if (reference) {
      return resolveStoragePath(reference.relativePath);
    }
  }

  return undefined;
}

async function handleGenerateJob(job: Job) {
  const initialStore = readStore();
  const project = withProject(initialStore, job.projectId);

  if (!project) {
    throw new Error("Project not found");
  }

  const size = parseSize(job.request.size);
  const prompt = job.request.prompt;
  const start = Date.now();

  const controller = new AbortController();
  queueState.controllers.set(job.id, controller);

  const inputReferencePath = resolveInputReferencePath(project, job.request);
  const apiKey = queueState.apiKeys.get(job.id) ?? process.env.OPENAI_API_KEY?.trim();

  const response = await createAndPollVideo(
    {
      model: job.request.model,
      prompt,
      seconds: job.request.seconds,
      size: job.request.size,
      inputReferencePath,
      remixVideoId: job.request.remixVideoId,
      apiKey
    },
    {
      signal: controller.signal,
      onProgress: (status, progress) => {
        updateStore((store) => {
          const current = store.jobs.find((entry) => entry.id === job.id);
          if (!current) {
            return;
          }

          current.progress = clampNumber(progress, 0, 100);
          current.etaSeconds = Math.max(0, Math.round(((100 - current.progress) / 100) * averageRenderSeconds));
          current.updatedAt = nowIso();

          if (status === "failed") {
            current.status = "failed";
          }
        });
      }
    }
  );

  if (response.status !== "completed") {
    throw new Error(`Video generation ended with status: ${response.status}`);
  }

  const now = nowIso();
  const renderTimeMs = Date.now() - start;
  const video: VideoAsset = {
    id: uid("vid"),
    projectId: job.projectId,
    sourceJobId: job.id,
    openaiVideoId: response.providerVideoId,
    status: "completed",
    prompt,
    model: job.request.model,
    seconds: job.request.seconds,
    size: job.request.size,
    width: size.width,
    height: size.height,
    fps: job.request.fps,
    tags: [],
    createdAt: now,
    updatedAt: now,
    completedAt: now,
    parentVideoId: job.request.remixVideoId,
    segmentId: job.request.segmentId,
    renderTimeMs
  };

  await persistVideoArtifacts(video, {
    video: response.videoBuffer,
    thumbnail: response.thumbnailBuffer,
    spritesheet: response.spritesheetBuffer
  });

  updateStore((store) => {
    store.videos.unshift(video);

    const currentJob = store.jobs.find((entry) => entry.id === job.id);
    if (currentJob) {
      currentJob.status = "completed";
      currentJob.progress = 100;
      currentJob.etaSeconds = 0;
      currentJob.updatedAt = now;
      currentJob.completedAt = now;
      currentJob.renderTimeMs = renderTimeMs;
      currentJob.result = {
        videoId: video.id,
        openaiVideoId: video.openaiVideoId,
        outputUrl: video.downloadUrl,
        thumbnailUrl: video.thumbnailUrl,
        spritesheetUrl: video.spritesheetUrl,
        lastFrameUrl: video.lastFrameUrl
      };
    }

    const currentProject = withProject(store, job.projectId);
    if (!currentProject) {
      return;
    }

    currentProject.promptConfig.promptHistory.unshift(prompt);
    currentProject.promptConfig.promptHistory = currentProject.promptConfig.promptHistory.slice(0, 100);

    if (job.request.segmentId) {
      const segment = currentProject.segments.find((entry) => entry.id === job.request.segmentId);
      if (segment) {
        segment.status = "completed";
        segment.videoId = video.id;
        segment.sourceJobId = job.id;
      }

      const clip = currentProject.timeline.find((entry) => entry.segmentId === job.request.segmentId);
      if (clip) {
        clip.videoId = video.id;
        clip.label = segment?.name || clip.label;
      }

      if (currentProject.longVideo.autoContinue && segment) {
        const nextSegment = currentProject.segments.find((entry) => entry.orderIndex === segment.orderIndex + 1);
        if (nextSegment) {
          nextSegment.previousFrameVideoId = video.id;
        }
      }
    }

    currentProject.updatedAt = now;
    currentProject.autosavedAt = now;
  });

  addNotification("success", "Render completed", `${project.name}: ${prompt.slice(0, 84)}`, job.id);
  await dispatchExternalNotifications("Video completed", `${project.name} render job ${job.id} completed.`);
}

async function handleStitchJob(job: Job, retryCount = 0): Promise<void> {
  const store = readStore();
  const project = withProject(store, job.projectId);
  if (!project) {
    throw new Error("Project not found");
  }

  const clips = project.timeline
    .slice()
    .sort((a, b) => a.orderIndex - b.orderIndex)
    .filter((clip) => clip.videoId);

  if (clips.length === 0) {
    const pendingSegmentWork = store.jobs.some(
      (entry) =>
        entry.projectId === job.projectId &&
        entry.type === "segment" &&
        (entry.status === "queued" || entry.status === "processing")
    );

    if (pendingSegmentWork && retryCount < 180) {
      await wait(4000);
      return handleStitchJob(job, retryCount + 1);
    }

    throw new Error("No timeline clips to stitch");
  }

  const paths = clips
    .map((clip) => store.videos.find((video) => video.id === clip.videoId))
    .filter((video): video is VideoAsset => Boolean(video?.localPath))
    .map((video) => video.localPath as string)
    .filter((path) => existsSync(path));

  if (paths.length === 0) {
    throw new Error("No completed local clip files found");
  }

  const start = Date.now();

  updateStore((state) => {
    const current = state.jobs.find((entry) => entry.id === job.id);
    if (current) {
      current.progress = 20;
      current.etaSeconds = 30;
      current.updatedAt = nowIso();
    }
  });

  const stitchedVideoId = uid("vid");
  const stitchedPath = join(GENERATED_PUBLIC_DIR, `${stitchedVideoId}.mp4`);

  await stitchVideos(paths, stitchedPath);

  const now = nowIso();
  const video: VideoAsset = {
    id: stitchedVideoId,
    projectId: job.projectId,
    sourceJobId: job.id,
    status: "completed",
    prompt: `Stitched timeline export for ${project.name}`,
    model: project.videoSettings.model,
    seconds: paths.length * project.longVideo.chunkSeconds,
    size: `${project.videoSettings.width}x${project.videoSettings.height}`,
    width: project.videoSettings.width,
    height: project.videoSettings.height,
    fps: project.videoSettings.fps,
    tags: ["stitched", "timeline-export"],
    createdAt: now,
    updatedAt: now,
    completedAt: now,
    localPath: stitchedPath,
    downloadUrl: publicUrlForGenerated(`${stitchedVideoId}.mp4`),
    renderTimeMs: Date.now() - start
  };

  await createThumbnail(stitchedPath, join(GENERATED_PUBLIC_DIR, `${stitchedVideoId}-thumb.jpg`));
  await createSpritesheet(stitchedPath, join(GENERATED_PUBLIC_DIR, `${stitchedVideoId}-spritesheet.jpg`));
  await extractLastFrame(stitchedPath, join(GENERATED_PUBLIC_DIR, `${stitchedVideoId}-lastframe.jpg`));

  video.thumbnailPath = join(GENERATED_PUBLIC_DIR, `${stitchedVideoId}-thumb.jpg`);
  video.thumbnailUrl = publicUrlForGenerated(`${stitchedVideoId}-thumb.jpg`);
  video.spritesheetPath = join(GENERATED_PUBLIC_DIR, `${stitchedVideoId}-spritesheet.jpg`);
  video.spritesheetUrl = publicUrlForGenerated(`${stitchedVideoId}-spritesheet.jpg`);
  video.lastFramePath = join(GENERATED_PUBLIC_DIR, `${stitchedVideoId}-lastframe.jpg`);
  video.lastFrameUrl = publicUrlForGenerated(`${stitchedVideoId}-lastframe.jpg`);

  updateStore((state) => {
    state.videos.unshift(video);

    const current = state.jobs.find((entry) => entry.id === job.id);
    if (current) {
      current.status = "completed";
      current.progress = 100;
      current.etaSeconds = 0;
      current.updatedAt = now;
      current.completedAt = now;
      current.result = {
        videoId: video.id,
        outputUrl: video.downloadUrl,
        thumbnailUrl: video.thumbnailUrl,
        spritesheetUrl: video.spritesheetUrl,
        lastFrameUrl: video.lastFrameUrl,
        stitchedVideoId: video.id
      };
    }

    const currentProject = withProject(state, job.projectId);
    if (currentProject) {
      currentProject.updatedAt = now;
      currentProject.autosavedAt = now;
    }
  });

  addNotification("success", "Timeline stitched", `${project.name} stitched export is ready.`, job.id);
  await dispatchExternalNotifications("Timeline stitched", `${project.name} full video export is ready.`);
}

async function processJob(job: Job) {
  const startedAt = nowIso();

  updateStore((store) => {
    const current = store.jobs.find((entry) => entry.id === job.id);
    if (!current) {
      return;
    }

    current.status = "processing";
    current.startedAt = startedAt;
    current.updatedAt = startedAt;
    current.progress = Math.max(current.progress, 1);
    current.queuePosition = 0;
    current.etaSeconds = averageRenderSeconds;
  });

  try {
    if (job.type === "stitch") {
      await handleStitchJob(job);
    } else {
      await handleGenerateJob(job);
    }
    updateProjectAfterJob(job.projectId);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown render failure";

    updateStore((store) => {
      const current = store.jobs.find((entry) => entry.id === job.id);
      if (!current) {
        return;
      }

      if (current.status !== "canceled") {
        current.status = "failed";
        current.errorMessage = message;
      }

      current.updatedAt = nowIso();
      current.completedAt = nowIso();
      current.etaSeconds = 0;

      const project = withProject(store, job.projectId);
      if (project && job.request.segmentId) {
        const segment = project.segments.find((entry) => entry.id === job.request.segmentId);
        if (segment && segment.status !== "completed") {
          segment.status = "failed";
        }
      }
    });

    addNotification("error", "Render failed", `${message}`, job.id);
    await dispatchExternalNotifications("Video failed", `Job ${job.id} failed: ${message}`);
  } finally {
    queueState.controllers.delete(job.id);
    queueState.apiKeys.delete(job.id);
    refreshQueuePositions();
  }
}

async function processQueueLoop() {
  if (queueState.running) {
    return;
  }

  queueState.running = true;
  refreshQueuePositions();

  while (true) {
    const nextJob = findNextQueuedJob();

    if (!nextJob) {
      break;
    }

    await processJob(nextJob);
  }

  queueState.running = false;
}

export function startQueue() {
  void processQueueLoop();
}

export function enqueueJob(request: JobRequest, options: { apiKey?: string } = {}) {
  const now = nowIso();
  const store = readStore();
  const queuedCount = store.jobs.filter((job) => job.status === "queued").length;

  const job: Job = {
    id: uid("job"),
    projectId: request.projectId,
    type: request.type,
    status: "queued",
    createdAt: now,
    updatedAt: now,
    progress: 0,
    etaSeconds: estimateEta(queuedCount + 1, request.seconds),
    queuePosition: queuedCount + 1,
    attempts: 0,
    maxAttempts: 3,
    request
  };

  updateStore((state) => {
    state.jobs.unshift(job);

    const project = withProject(state, request.projectId);
    if (project && request.segmentId) {
      const segment = project.segments.find((entry) => entry.id === request.segmentId);
      if (segment) {
        segment.status = "queued";
        segment.sourceJobId = job.id;
      }
    }
  });

  if (options.apiKey?.trim()) {
    queueState.apiKeys.set(job.id, options.apiKey.trim());
  }

  startQueue();
  return job;
}

export function enqueueBatch(
  projectId: string,
  variantCount: number,
  overrides: Partial<JobRequest> = {},
  options: { apiKey?: string } = {}
) {
  const store = readStore();
  const project = withProject(store, projectId);

  if (!project) {
    throw new Error("Project not found");
  }

  const jobs: Job[] = [];

  for (let index = 0; index < variantCount; index += 1) {
    const request: JobRequest = {
      projectId,
      type: "generate",
      prompt: overrides.prompt ?? project.promptConfig.mainPrompt,
      negativePrompt: overrides.negativePrompt ?? project.promptConfig.negativePrompt,
      model: overrides.model ?? project.videoSettings.model,
      seconds: overrides.seconds ?? project.videoSettings.seconds,
      size:
        overrides.size ?? `${project.videoSettings.width}x${project.videoSettings.height}`,
      width: overrides.width ?? project.videoSettings.width,
      height: overrides.height ?? project.videoSettings.height,
      fps: overrides.fps ?? project.videoSettings.fps,
      seed:
        project.batchSettings.randomSeed && !project.batchSettings.lockedSeed
          ? Math.floor(Math.random() * 10_000_000)
          : project.batchSettings.seed,
      referenceImageIds: overrides.referenceImageIds,
      remixVideoId: overrides.remixVideoId,
      variantIndex: index + 1,
      segmentId: overrides.segmentId
    };

    jobs.push(enqueueJob(request, options));
  }

  return jobs;
}

export function enqueueLongVideoGeneration(projectId: string, options: { apiKey?: string } = {}) {
  const store = readStore();
  const project = withProject(store, projectId);

  if (!project) {
    throw new Error("Project not found");
  }

  const total = project.longVideo.targetTotalSeconds;
  const chunk = project.longVideo.chunkSeconds;
  const count = Math.max(1, Math.ceil(total / chunk));
  const now = nowIso();

  const segments: Segment[] = [];

  for (let index = 0; index < count; index += 1) {
    segments.push({
      id: uid("seg"),
      projectId,
      orderIndex: index,
      promptOverride:
        project.longVideo.promptMode === "progressive"
          ? project.longVideo.progressivePrompts[index] ?? ""
          : "",
      status: "queued",
      startOffsetSeconds: index * chunk,
      endOffsetSeconds: Math.min(total, (index + 1) * chunk),
      name: `Segment ${index + 1}`
    });
  }

  updateStore((state) => {
    const currentProject = withProject(state, projectId);
    if (!currentProject) {
      return;
    }

    currentProject.segments = segments;
    currentProject.timeline = segments.map((segment) => ({
      id: uid("clip"),
      projectId,
      segmentId: segment.id,
      orderIndex: segment.orderIndex,
      label: segment.name,
      trimStart: 0,
      trimEnd: 0
    }));

    currentProject.updatedAt = now;
    currentProject.autosavedAt = now;
  });

  const jobs = segments.map((segment) =>
    enqueueJob({
      projectId,
      type: "segment",
      prompt: pickSegmentPrompt(project, segment),
      negativePrompt: project.promptConfig.negativePrompt,
      model: project.videoSettings.model,
      seconds: Math.min(chunk, segment.endOffsetSeconds - segment.startOffsetSeconds),
      size: `${project.videoSettings.width}x${project.videoSettings.height}`,
      width: project.videoSettings.width,
      height: project.videoSettings.height,
      fps: project.videoSettings.fps,
      referenceImageIds: project.referenceImages.filter((ref) => ref.role === "first_frame").map((ref) => ref.id),
      segmentId: segment.id
    }, options)
  );

  const stitchJob = enqueueJob({
    projectId,
    type: "stitch",
    prompt: `Stitch timeline for ${project.name}`,
    model: project.videoSettings.model,
    seconds: total,
    size: `${project.videoSettings.width}x${project.videoSettings.height}`,
    width: project.videoSettings.width,
    height: project.videoSettings.height,
    fps: project.videoSettings.fps
  }, options);

  return {
    segments,
    jobs,
    stitchJob
  };
}

export function cancelQueuedOrRunningJob(jobId: string) {
  const controller = queueState.controllers.get(jobId);
  if (controller) {
    controller.abort();
  }
  queueState.apiKeys.delete(jobId);

  let canceled = false;

  updateStore((store) => {
    const job = store.jobs.find((entry) => entry.id === jobId);
    if (!job) {
      return;
    }

    if (job.status === "completed") {
      return;
    }

    job.status = "canceled";
    job.canceledAt = nowIso();
    job.completedAt = nowIso();
    job.updatedAt = nowIso();
    job.etaSeconds = 0;
    canceled = true;

    const project = withProject(store, job.projectId);
    if (project && job.request.segmentId) {
      const segment = project.segments.find((entry) => entry.id === job.request.segmentId);
      if (segment && segment.status !== "completed") {
        segment.status = "canceled";
      }
    }
  });

  refreshQueuePositions();

  if (canceled) {
    addNotification("info", "Job canceled", `Job ${jobId} canceled.`);
  }

  return canceled;
}

export function retryJob(jobId: string, options: { apiKey?: string } = {}) {
  const store = readStore();
  const previous = store.jobs.find((job) => job.id === jobId);

  if (!previous) {
    throw new Error("Job not found");
  }

  if (previous.attempts >= previous.maxAttempts) {
    throw new Error("Maximum retries reached");
  }

  const next = enqueueJob({
    ...previous.request,
    projectId: previous.projectId
  }, options);

  updateStore((state) => {
    const current = state.jobs.find((job) => job.id === next.id);
    if (current) {
      current.attempts = previous.attempts + 1;
      current.maxAttempts = previous.maxAttempts;
    }
  });

  addNotification("info", "Job retried", `Created retry job ${next.id} from ${jobId}.`, next.id);

  return next;
}
