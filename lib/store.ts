import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_TEMPLATES } from "@/lib/constants";
import { DATA_DIR, ensureDirectory, nowIso, uid } from "@/lib/helpers";
import {
  AppSettings,
  BatchSettings,
  ClientExportSettings,
  LongVideoSettings,
  Project,
  PromptConfig,
  StoreData,
  VideoSettings
} from "@/types/studio";

const STORE_PATH = join(DATA_DIR, "store.json");

const defaultPromptConfig: PromptConfig = {
  mainPrompt: "A cinematic scene of a product reveal with dramatic lighting and smooth motion.",
  negativePrompt: "blurry, deformed, noisy artifacts",
  stylePreset: "Cinematic Realism",
  shotType: "cinematic",
  cameraMotion: "slow push-in",
  lighting: "golden hour",
  favoritePromptIds: [],
  promptHistory: []
};

const defaultVideoSettings: VideoSettings = {
  model: "sora-2",
  seconds: 8,
  sizePreset: "720p",
  width: 1280,
  height: 720,
  aspectRatio: "16:9",
  customAspectW: 16,
  customAspectH: 9,
  fps: 24
};

const defaultBatchSettings: BatchSettings = {
  variants: 1,
  randomSeed: true,
  lockedSeed: false,
  seed: Math.floor(Math.random() * 10_000_000)
};

const defaultLongVideo: LongVideoSettings = {
  targetTotalSeconds: 60,
  chunkSeconds: 12,
  autoContinue: true,
  promptMode: "same",
  progressivePrompts: ["", "", ""]
};

const defaultClientExport: ClientExportSettings = {
  watermarkEnabled: false,
  watermarkText: "",
  brandingOverlayEnabled: false,
  brandingOverlayText: "",
  subtitlesEnabled: false,
  backgroundMusicEnabled: false
};

const defaultSettings: AppSettings = {
  notifications: {
    soundAlert: true,
    emailNotification: false,
    slackWebhookUrl: "",
    telegramWebhookUrl: ""
  },
  advanced: {
    autoNamingPattern: "{project}-{date}-{index}",
    defaultModel: "sora-2",
    defaultResolution: "720p",
    renderPriority: "normal",
    safePromptValidator: true
  }
};

export function createDefaultProject(name = "Untitled Project"): Project {
  const now = nowIso();
  return {
    id: uid("proj"),
    name,
    folder: "/",
    tags: [],
    archived: false,
    createdAt: now,
    updatedAt: now,
    autosavedAt: now,
    promptConfig: { ...defaultPromptConfig },
    videoSettings: { ...defaultVideoSettings },
    batchSettings: { ...defaultBatchSettings },
    longVideo: { ...defaultLongVideo },
    referenceImages: [],
    segments: [],
    timeline: [],
    versions: [],
    clientExport: { ...defaultClientExport }
  };
}

function defaultStore(): StoreData {
  return {
    projects: [createDefaultProject("Starter Campaign")],
    jobs: [],
    videos: [],
    settings: defaultSettings,
    templates: DEFAULT_TEMPLATES,
    notifications: []
  };
}

function ensureStoreExists() {
  ensureDirectory(DATA_DIR);
  if (!existsSync(STORE_PATH)) {
    writeFileSync(STORE_PATH, JSON.stringify(defaultStore(), null, 2), "utf8");
  }
}

export function readStore(): StoreData {
  ensureStoreExists();
  const raw = readFileSync(STORE_PATH, "utf8");
  try {
    return JSON.parse(raw) as StoreData;
  } catch {
    const store = defaultStore();
    writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), "utf8");
    return store;
  }
}

export function writeStore(store: StoreData) {
  ensureStoreExists();
  writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), "utf8");
}

export function updateStore(mutator: (store: StoreData) => void): StoreData {
  const store = readStore();
  mutator(store);
  writeStore(store);
  return store;
}

export function resetStore() {
  writeStore(defaultStore());
}
