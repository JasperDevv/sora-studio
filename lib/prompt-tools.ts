import { MODEL_COST_PER_SECOND } from "@/lib/constants";
import { CostEstimate, ScriptScene } from "@/types/studio";

const BANNED_TERMS = [
  "real celebrity",
  "famous actor",
  "exactly like",
  "copyrighted character",
  "disney",
  "marvel",
  "public figure"
];

export function optimizePrompt(input: string) {
  const trimmed = input.trim();
  if (!trimmed) {
    return "";
  }

  const keywords = [
    "shot type",
    "subject",
    "action",
    "setting",
    "lighting",
    "camera movement",
    "mood",
    "texture"
  ];

  return `${trimmed}\n\nUse this structure for higher consistency: ${keywords.join(", " )}. Keep motion natural, avoid visual glitches, maintain continuity across frames.`;
}

export function validatePrompt(prompt: string) {
  const lower = prompt.toLowerCase();
  const blocked = BANNED_TERMS.find((term) => lower.includes(term));

  return {
    valid: !blocked,
    reason: blocked ? `Prompt may violate policy due to reference: "${blocked}"` : "Prompt looks safe for generation."
  };
}

export function estimateCost(model: string, seconds: number, variants: number): CostEstimate {
  const perSecondUsd = MODEL_COST_PER_SECOND[model] ?? 0.18;
  return {
    perSecondUsd,
    estimatedTotalUsd: Number((perSecondUsd * seconds * variants).toFixed(2))
  };
}

export function buildStoryboardFromScript(script: string, sceneSeconds = 8): ScriptScene[] {
  const blocks = script
    .split(/\n\s*\n/g)
    .map((chunk) => chunk.trim())
    .filter(Boolean);

  if (blocks.length === 0) {
    return [];
  }

  return blocks.map((text, index) => {
    const firstSentence = text.split(/[.!?]/)[0]?.trim() || `Scene ${index + 1}`;
    return {
      title: `Scene ${index + 1}: ${firstSentence.slice(0, 48)}`,
      prompt: `Create a cinematic scene based on this script beat: ${text}`,
      seconds: sceneSeconds
    };
  });
}

export function splitScriptIntoPrompts(script: string) {
  const lines = script
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  return lines.map((line, index) => ({
    title: `Beat ${index + 1}`,
    prompt: `Render this scripted beat with continuity and realistic motion: ${line}`
  }));
}
