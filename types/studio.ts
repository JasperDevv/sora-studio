export type JobStatus = "queued" | "processing" | "completed" | "failed" | "canceled";

export type VideoStatus = "queued" | "in_progress" | "completed" | "failed" | "canceled";

export type JobType = "generate" | "remix" | "segment" | "stitch";

export type PromptMode = "same" | "progressive";

export type ReferenceRole = "first_frame" | "style" | "character" | "environment";

export type ModelId = "sora-2" | "sora-2-pro";

export type SizePreset = "720p" | "1080p";

export type AspectPreset = "16:9" | "9:16" | "1:1" | "custom";

export interface PromptTemplate {
  id: string;
  name: string;
  category: "ecommerce" | "ugc" | "saas" | "cinematic" | "general";
  body: string;
}

export interface ReferenceImage {
  id: string;
  filename: string;
  mimeType: string;
  width: number;
  height: number;
  byteSize: number;
  relativePath: string;
  url: string;
  role: ReferenceRole;
  createdAt: string;
}

export interface PromptConfig {
  mainPrompt: string;
  negativePrompt: string;
  stylePreset: string;
  shotType: string;
  cameraMotion: string;
  lighting: string;
  favoritePromptIds: string[];
  promptHistory: string[];
}

export interface VideoSettings {
  model: ModelId;
  seconds: number;
  sizePreset: SizePreset;
  width: number;
  height: number;
  aspectRatio: AspectPreset;
  customAspectW: number;
  customAspectH: number;
  fps: number;
}

export interface BatchSettings {
  variants: number;
  randomSeed: boolean;
  lockedSeed: boolean;
  seed: number;
}

export interface Segment {
  id: string;
  projectId: string;
  orderIndex: number;
  promptOverride: string;
  status: VideoStatus;
  videoId?: string;
  sourceJobId?: string;
  previousFrameVideoId?: string;
  startOffsetSeconds: number;
  endOffsetSeconds: number;
  name: string;
}

export interface TimelineClip {
  id: string;
  projectId: string;
  segmentId: string;
  videoId?: string;
  orderIndex: number;
  label: string;
  trimStart: number;
  trimEnd: number;
}

export interface LongVideoSettings {
  targetTotalSeconds: number;
  chunkSeconds: number;
  autoContinue: boolean;
  promptMode: PromptMode;
  progressivePrompts: string[];
}

export interface ProjectVersion {
  id: string;
  projectId: string;
  createdAt: string;
  label: string;
  snapshot: {
    promptConfig: PromptConfig;
    videoSettings: VideoSettings;
    batchSettings: BatchSettings;
    longVideo: LongVideoSettings;
  };
}

export interface ClientExportSettings {
  watermarkEnabled: boolean;
  watermarkText: string;
  brandingOverlayEnabled: boolean;
  brandingOverlayText: string;
  subtitlesEnabled: boolean;
  backgroundMusicEnabled: boolean;
}

export interface Project {
  id: string;
  name: string;
  folder: string;
  tags: string[];
  archived: boolean;
  createdAt: string;
  updatedAt: string;
  autosavedAt: string;
  promptConfig: PromptConfig;
  videoSettings: VideoSettings;
  batchSettings: BatchSettings;
  longVideo: LongVideoSettings;
  referenceImages: ReferenceImage[];
  segments: Segment[];
  timeline: TimelineClip[];
  versions: ProjectVersion[];
  clientExport: ClientExportSettings;
}

export interface JobRequest {
  projectId: string;
  type: JobType;
  prompt: string;
  negativePrompt?: string;
  model: ModelId;
  seconds: number;
  size: string;
  width: number;
  height: number;
  fps: number;
  seed?: number;
  referenceImageIds?: string[];
  remixVideoId?: string;
  segmentId?: string;
  variantIndex?: number;
}

export interface JobResult {
  videoId?: string;
  openaiVideoId?: string;
  outputUrl?: string;
  thumbnailUrl?: string;
  spritesheetUrl?: string;
  lastFrameUrl?: string;
  stitchedVideoId?: string;
}

export interface Job {
  id: string;
  projectId: string;
  type: JobType;
  status: JobStatus;
  createdAt: string;
  updatedAt: string;
  startedAt?: string;
  completedAt?: string;
  canceledAt?: string;
  progress: number;
  etaSeconds: number;
  queuePosition: number;
  attempts: number;
  maxAttempts: number;
  errorMessage?: string;
  request: JobRequest;
  result?: JobResult;
  renderTimeMs?: number;
}

export interface VideoAsset {
  id: string;
  projectId: string;
  sourceJobId?: string;
  openaiVideoId?: string;
  status: VideoStatus;
  prompt: string;
  model: ModelId;
  seconds: number;
  size: string;
  width: number;
  height: number;
  fps: number;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  downloadUrl?: string;
  localPath?: string;
  thumbnailPath?: string;
  thumbnailUrl?: string;
  spritesheetPath?: string;
  spritesheetUrl?: string;
  lastFramePath?: string;
  lastFrameUrl?: string;
  parentVideoId?: string;
  segmentId?: string;
  renderTimeMs?: number;
}

export interface NotificationSettings {
  soundAlert: boolean;
  emailNotification: boolean;
  slackWebhookUrl: string;
  telegramWebhookUrl: string;
}

export interface AdvancedSettings {
  autoNamingPattern: string;
  defaultModel: ModelId;
  defaultResolution: SizePreset;
  renderPriority: "low" | "normal" | "high";
  safePromptValidator: boolean;
}

export interface AppSettings {
  notifications: NotificationSettings;
  advanced: AdvancedSettings;
}

export interface NotificationItem {
  id: string;
  level: "success" | "error" | "info";
  title: string;
  message: string;
  createdAt: string;
  relatedJobId?: string;
}

export interface CostEstimate {
  perSecondUsd: number;
  estimatedTotalUsd: number;
}

export interface ScriptScene {
  title: string;
  prompt: string;
  seconds: number;
}

export interface StoreData {
  projects: Project[];
  jobs: Job[];
  videos: VideoAsset[];
  settings: AppSettings;
  templates: PromptTemplate[];
  notifications: NotificationItem[];
}
