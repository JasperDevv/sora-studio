import { nowIso, uid } from "@/lib/helpers";
import { fail, ok, parseJson } from "@/lib/http";
import { updateStore } from "@/lib/store";
import { ProjectVersion } from "@/types/studio";

interface RouteParams {
  params: Promise<{ id: string }>;
}

interface Payload {
  action?: "create" | "restore";
  label?: string;
  versionId?: string;
}

export async function GET(_: Request, context: RouteParams) {
  const { id } = await context.params;
  let versions: ProjectVersion[] = [];

  updateStore((store) => {
    const project = store.projects.find((entry) => entry.id === id);
    if (!project) {
      return;
    }
    versions = project.versions;
  });

  return ok({ versions });
}

export async function POST(request: Request, context: RouteParams) {
  const { id } = await context.params;
  const payload = await parseJson<Payload>(request).catch(
    () => ({} as Payload)
  );

  let result:
    | {
        created?: string;
        restored?: string;
      }
    | undefined;

  updateStore((store) => {
    const project = store.projects.find((entry) => entry.id === id);
    if (!project) {
      return;
    }

    if (payload.action === "restore" && payload.versionId) {
      const version = project.versions.find((entry) => entry.id === payload.versionId);
      if (!version) {
        return;
      }

      project.promptConfig = { ...version.snapshot.promptConfig };
      project.videoSettings = { ...version.snapshot.videoSettings };
      project.batchSettings = { ...version.snapshot.batchSettings };
      project.longVideo = { ...version.snapshot.longVideo };
      project.updatedAt = nowIso();
      project.autosavedAt = nowIso();
      result = { restored: payload.versionId };
      return;
    }

    const versionId = uid("ver");
    project.versions.unshift({
      id: versionId,
      projectId: project.id,
      createdAt: nowIso(),
      label: payload.label?.trim() || "Manual snapshot",
      snapshot: {
        promptConfig: { ...project.promptConfig },
        videoSettings: { ...project.videoSettings },
        batchSettings: { ...project.batchSettings },
        longVideo: { ...project.longVideo }
      }
    });

    project.updatedAt = nowIso();
    project.autosavedAt = nowIso();
    result = { created: versionId };
  });

  if (!result) {
    return fail("Project or version not found", 404);
  }

  return ok(result, { status: 201 });
}
