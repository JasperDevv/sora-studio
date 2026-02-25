import { copyFileSync, mkdirSync } from "node:fs";
import { basename, join } from "node:path";
import { ok, parseJson } from "@/lib/http";
import { updateStore } from "@/lib/store";

interface Payload {
  videoIds: string[];
}

export async function POST(request: Request) {
  const payload = await parseJson<Payload>(request);
  const archived: string[] = [];

  const archiveDir = join(process.cwd(), ".data", "archives");
  mkdirSync(archiveDir, { recursive: true });

  updateStore((store) => {
    payload.videoIds.forEach((id) => {
      const video = store.videos.find((entry) => entry.id === id);
      if (!video?.localPath) {
        return;
      }

      const destination = join(archiveDir, basename(video.localPath));
      copyFileSync(video.localPath, destination);
      archived.push(id);
      video.tags = Array.from(new Set([...video.tags, "archived-local"]));
    });
  });

  return ok({ archivedCount: archived.length, archivedIds: archived });
}
