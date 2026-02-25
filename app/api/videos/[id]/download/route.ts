import { readFile } from "node:fs/promises";
import mime from "mime-types";
import { fail } from "@/lib/http";
import { readStore } from "@/lib/store";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, context: RouteParams) {
  const { id } = await context.params;
  const { searchParams } = new URL(request.url);
  const variant = searchParams.get("variant") ?? "video";

  const store = readStore();
  const video = store.videos.find((entry) => entry.id === id);

  if (!video) {
    return fail("Video not found", 404);
  }

  const filePath =
    variant === "thumbnail"
      ? video.thumbnailPath
      : variant === "spritesheet"
        ? video.spritesheetPath
        : variant === "last_frame"
          ? video.lastFramePath
          : video.localPath;

  if (!filePath) {
    return fail(`No asset for variant ${variant}`, 404);
  }

  const buffer = await readFile(filePath).catch(() => null);
  if (!buffer) {
    return fail(`Asset not found for variant ${variant}`, 404);
  }

  const contentType = (mime.lookup(filePath) || "application/octet-stream") as string;

  return new Response(buffer, {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename=\"${id}-${variant}.${mime.extension(contentType) || "bin"}\"`
    }
  });
}
