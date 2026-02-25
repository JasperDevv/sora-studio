import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

export const ROOT_DIR = process.cwd();
export const DATA_DIR = join(ROOT_DIR, ".data");
export const GENERATED_PUBLIC_DIR = join(ROOT_DIR, "public", "generated");

export function nowIso() {
  return new Date().toISOString();
}

export function uid(prefix: string) {
  const id = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${id}`;
}

export function ensureDirectory(path: string) {
  mkdirSync(path, { recursive: true });
}

export function ensureParentDirectory(path: string) {
  ensureDirectory(dirname(path));
}

export function clampNumber(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

export function parseTags(value: string) {
  return value
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
}

export function resolutionForPreset(sizePreset: "720p" | "1080p", aspectRatio: "16:9" | "9:16" | "1:1" | "custom", customW: number, customH: number) {
  if (aspectRatio === "custom") {
    return {
      width: Math.max(256, Math.floor(customW)),
      height: Math.max(256, Math.floor(customH))
    };
  }

  const base = sizePreset === "1080p" ? 1080 : 720;

  if (aspectRatio === "16:9") {
    return { width: Math.round((base * 16) / 9), height: base };
  }

  if (aspectRatio === "9:16") {
    return { width: base, height: Math.round((base * 16) / 9) };
  }

  return { width: base, height: base };
}

export function humanDuration(seconds: number) {
  if (seconds < 60) {
    return `${seconds}s`;
  }

  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;

  return `${minutes}m ${remainder}s`;
}

export function segmentPrompt(basePrompt: string, index: number, total: number) {
  return `${basePrompt}\n\nScene continuity note: segment ${index + 1} of ${total}. Preserve visual continuity and camera language.`;
}
