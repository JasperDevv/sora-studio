import { cookies } from "next/headers";

const API_KEY_COOKIE = "sora_api_key";
const THIRTY_DAYS = 60 * 60 * 24 * 30;

function normalize(value?: string | null) {
  return value?.trim() || "";
}

export function isMockModeEnabled() {
  return process.env.SORA_MODE === "mock";
}

export function isValidApiKey(candidate: string) {
  return /^sk-[A-Za-z0-9_-]{20,}$/.test(candidate.trim());
}

export function maskApiKey(key: string) {
  const value = key.trim();
  if (value.length <= 12) {
    return "••••••";
  }
  return `${value.slice(0, 7)}••••••${value.slice(-4)}`;
}

export async function getSessionApiKey() {
  const store = await cookies();
  return normalize(store.get(API_KEY_COOKIE)?.value) || undefined;
}

export async function resolveApiKey() {
  const sessionKey = await getSessionApiKey();
  if (sessionKey) {
    return sessionKey;
  }

  const envKey = normalize(process.env.OPENAI_API_KEY);
  return envKey || undefined;
}

export async function setSessionApiKey(apiKey: string) {
  const store = await cookies();
  store.set({
    name: API_KEY_COOKIE,
    value: apiKey.trim(),
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: THIRTY_DAYS
  });
}

export async function clearSessionApiKey() {
  const store = await cookies();
  store.delete(API_KEY_COOKIE);
}

