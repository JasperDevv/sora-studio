import {
  clearSessionApiKey,
  getSessionApiKey,
  isMockModeEnabled,
  isValidApiKey,
  maskApiKey,
  resolveApiKey,
  setSessionApiKey
} from "@/lib/api-key";
import { fail, ok, parseJson } from "@/lib/http";

interface ApiKeyPayload {
  apiKey?: string;
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) {
    return true;
  }

  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

export async function GET() {
  const sessionKey = await getSessionApiKey();
  const resolved = await resolveApiKey();

  return ok({
    mode: isMockModeEnabled() ? "mock" : "live",
    hasKey: Boolean(resolved),
    source: sessionKey ? "session" : resolved ? "environment" : "none",
    maskedKey: resolved ? maskApiKey(resolved) : null
  });
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return fail("Origin not allowed", 403);
  }

  const payload = await parseJson<ApiKeyPayload>(request);
  const apiKey = payload.apiKey?.trim() ?? "";

  if (!isValidApiKey(apiKey)) {
    return fail("Invalid API key format. Expected a key starting with sk-.");
  }

  await setSessionApiKey(apiKey);

  return ok({
    saved: true,
    mode: isMockModeEnabled() ? "mock" : "live",
    hasKey: true,
    source: "session",
    maskedKey: maskApiKey(apiKey)
  });
}

export async function DELETE(request: Request) {
  if (!isSameOrigin(request)) {
    return fail("Origin not allowed", 403);
  }

  await clearSessionApiKey();

  const envKey = process.env.OPENAI_API_KEY?.trim();

  return ok({
    cleared: true,
    mode: isMockModeEnabled() ? "mock" : "live",
    hasKey: Boolean(envKey),
    source: envKey ? "environment" : "none",
    maskedKey: envKey ? maskApiKey(envKey) : null
  });
}
