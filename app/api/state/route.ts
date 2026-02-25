import { startQueue } from "@/lib/queue";
import { ok } from "@/lib/http";
import { readStore } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  startQueue();
  const store = readStore();
  return ok(store);
}
