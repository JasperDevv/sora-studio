import { fail, ok, parseJson } from "@/lib/http";
import { nowIso } from "@/lib/helpers";
import { updateStore } from "@/lib/store";
import { Project } from "@/types/studio";

interface RouteParams {
  params: Promise<{
    id: string;
  }>;
}

interface ArchivePayload {
  archived?: boolean;
}

export async function POST(request: Request, context: RouteParams) {
  const { id } = await context.params;
  const payload = await parseJson<ArchivePayload>(request).catch(
    () => ({} as ArchivePayload)
  );
  let project: Project | undefined;

  updateStore((store) => {
    const target = store.projects.find((entry) => entry.id === id);
    if (!target) {
      return;
    }

    target.archived = payload.archived ?? true;
    target.updatedAt = nowIso();
    target.autosavedAt = nowIso();
    project = target;
  });

  if (!project) {
    return fail("Project not found", 404);
  }

  return ok({ project });
}
