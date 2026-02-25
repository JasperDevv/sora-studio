import { nowIso, parseTags, resolutionForPreset, uid } from "@/lib/helpers";
import { fail, ok, parseJson } from "@/lib/http";
import { updateStore } from "@/lib/store";
import { Project } from "@/types/studio";

interface UpdateProjectPayload {
  name?: string;
  folder?: string;
  tags?: string | string[];
  archived?: boolean;
  promptConfig?: Partial<Project["promptConfig"]>;
  videoSettings?: Partial<Project["videoSettings"]>;
  batchSettings?: Partial<Project["batchSettings"]>;
  longVideo?: Partial<Project["longVideo"]>;
  clientExport?: Partial<Project["clientExport"]>;
  referenceImages?: Project["referenceImages"];
  segments?: Project["segments"];
  timeline?: Project["timeline"];
  createVersionLabel?: string;
}

interface RouteParams {
  params: Promise<{
    id: string;
  }>;
}

export async function GET(_: Request, context: RouteParams) {
  const { id } = await context.params;
  let project: Project | undefined;

  updateStore((store) => {
    project = store.projects.find((entry) => entry.id === id);
  });

  if (!project) {
    return fail("Project not found", 404);
  }

  return ok({ project });
}

export async function PATCH(request: Request, context: RouteParams) {
  const { id } = await context.params;
  const payload = await parseJson<UpdateProjectPayload>(request);
  let project: Project | undefined;

  updateStore((store) => {
    const target = store.projects.find((entry) => entry.id === id);
    if (!target) {
      return;
    }

    if (typeof payload.name === "string") {
      target.name = payload.name.trim() || target.name;
    }

    if (typeof payload.folder === "string") {
      target.folder = payload.folder.trim() || "/";
    }

    if (payload.tags !== undefined) {
      target.tags = Array.isArray(payload.tags) ? payload.tags : parseTags(payload.tags ?? "");
    }

    if (typeof payload.archived === "boolean") {
      target.archived = payload.archived;
    }

    if (payload.promptConfig) {
      target.promptConfig = {
        ...target.promptConfig,
        ...payload.promptConfig
      };
    }

    if (payload.videoSettings) {
      target.videoSettings = {
        ...target.videoSettings,
        ...payload.videoSettings
      };

      const { width, height } = resolutionForPreset(
        target.videoSettings.sizePreset,
        target.videoSettings.aspectRatio,
        target.videoSettings.customAspectW,
        target.videoSettings.customAspectH
      );

      target.videoSettings.width = width;
      target.videoSettings.height = height;
    }

    if (payload.batchSettings) {
      target.batchSettings = {
        ...target.batchSettings,
        ...payload.batchSettings
      };
    }

    if (payload.longVideo) {
      target.longVideo = {
        ...target.longVideo,
        ...payload.longVideo
      };
    }

    if (payload.clientExport) {
      target.clientExport = {
        ...target.clientExport,
        ...payload.clientExport
      };
    }

    if (payload.referenceImages) {
      target.referenceImages = payload.referenceImages;
    }

    if (payload.segments) {
      target.segments = payload.segments;
    }

    if (payload.timeline) {
      target.timeline = payload.timeline;
    }

    const now = nowIso();

    if (payload.createVersionLabel) {
      target.versions.unshift({
        id: uid("ver"),
        projectId: target.id,
        createdAt: now,
        label: payload.createVersionLabel,
        snapshot: {
          promptConfig: { ...target.promptConfig },
          videoSettings: { ...target.videoSettings },
          batchSettings: { ...target.batchSettings },
          longVideo: { ...target.longVideo }
        }
      });
    }

    target.updatedAt = now;
    target.autosavedAt = now;
    project = target;
  });

  if (!project) {
    return fail("Project not found", 404);
  }

  return ok({ project });
}

export async function DELETE(_: Request, context: RouteParams) {
  const { id } = await context.params;

  let found = false;

  updateStore((store) => {
    const existing = store.projects.find((entry) => entry.id === id);
    if (!existing) {
      return;
    }

    found = true;
    store.projects = store.projects.filter((entry) => entry.id !== id);
    store.jobs = store.jobs.filter((job) => job.projectId !== id);
    store.videos = store.videos.filter((video) => video.projectId !== id);
  });

  if (!found) {
    return fail("Project not found", 404);
  }

  return ok({ deleted: true });
}
