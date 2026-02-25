import { readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import mime from "mime-types";
import { GENERATED_PUBLIC_DIR } from "@/lib/helpers";
import { fail } from "@/lib/http";

interface RouteParams {
  params: Promise<{ filename: string }>;
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_: Request, context: RouteParams) {
  const { filename } = await context.params;
  let decoded = "";
  try {
    decoded = decodeURIComponent(filename);
  } catch {
    return fail("Invalid filename", 400);
  }
  const safeName = basename(decoded);

  if (safeName !== decoded) {
    return fail("Invalid filename", 400);
  }

  const filePath = join(GENERATED_PUBLIC_DIR, safeName);
  const buffer = await readFile(filePath).catch(() => null);

  if (!buffer) {
    return fail("File not found", 404);
  }

  const contentType = (mime.lookup(safeName) || "application/octet-stream") as string;

  return new Response(buffer, {
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "private, max-age=120"
    }
  });
}
