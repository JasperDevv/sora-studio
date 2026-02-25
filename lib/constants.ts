import { PromptTemplate } from "@/types/studio";

export const STYLE_PRESETS = [
  "Cinematic Realism",
  "Commercial Product",
  "Anime Illustration",
  "UGC Natural",
  "Documentary",
  "Neo-Noir",
  "Luxury Editorial"
];

export const SHOT_PRESETS = [
  "cinematic",
  "drone",
  "close-up",
  "product shot",
  "anime",
  "ugc style"
];

export const CAMERA_MOTION_PRESETS = [
  "locked-off",
  "slow push-in",
  "orbit",
  "handheld",
  "dolly left",
  "tilt reveal"
];

export const LIGHTING_PRESETS = [
  "golden hour",
  "soft studio",
  "neon night",
  "moody low-key",
  "high key daylight",
  "dramatic backlight"
];

export const DEFAULT_TEMPLATES: PromptTemplate[] = [
  {
    id: "tpl_ecom_clean",
    name: "eCommerce Hero",
    category: "ecommerce",
    body: "Clean product hero shot of [product], seamless backdrop, smooth 3/4 spin, premium reflections, punchy lighting."
  },
  {
    id: "tpl_ugc_testimonial",
    name: "UGC Testimonial",
    category: "ugc",
    body: "Selfie-style testimonial for [brand], authentic home setting, subtle camera movement, natural speech-like pacing."
  },
  {
    id: "tpl_saas_demo",
    name: "SaaS UI Reveal",
    category: "saas",
    body: "Dynamic screen-driven product demo for [software], clean motion graphics, crisp transitions, clear callouts."
  },
  {
    id: "tpl_cinematic_establish",
    name: "Cinematic Establishing",
    category: "cinematic",
    body: "Wide establishing shot of [location], atmospheric depth, dramatic weather, camera crane rise into reveal."
  }
];

export const MODEL_COST_PER_SECOND: Record<string, number> = {
  "sora-2": 0.12,
  "sora-2-pro": 0.24
};
