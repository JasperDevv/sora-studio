import { nowIso, parseTags, uid } from "@/lib/helpers";
import { fail, ok, parseJson } from "@/lib/http";
import { createDefaultProject, readStore, updateStore } from "@/lib/store";

interface CreateProjectPayload {
  name?: string;
  folder?: string;
  tags?: string | string[];
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const store = readStore();
  return ok({ projects: store.projects });
}

export async function POST(request: Request) {
  const payload = await parseJson<CreateProjectPayload>(request);
  const name = payload.name?.trim() || "Untitled Project";
  const folder = payload.folder?.trim() || "/";

  const tags = Array.isArray(payload.tags)
    ? payload.tags
    : payload.tags
      ? parseTags(payload.tags)
      : [];

  const project = createDefaultProject(name);
  project.folder = folder;
  project.tags = tags;

  const now = nowIso();

  project.versions.push({
    id: uid("ver"),
    projectId: project.id,
    createdAt: now,
    label: "Initial version",
    snapshot: {
      promptConfig: { ...project.promptConfig },
      videoSettings: { ...project.videoSettings },
      batchSettings: { ...project.batchSettings },
      longVideo: { ...project.longVideo }
    }
  });

  updateStore((store) => {
    store.projects.unshift(project);
  });

  return ok({ project }, { status: 201 });
}

export async function DELETE() {
  return fail("Project id is required. Use /api/projects/:id", 405);
}
