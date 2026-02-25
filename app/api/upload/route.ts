import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { imageSize } from "image-size";
import { ensureDirectory, GENERATED_PUBLIC_DIR, nowIso, uid } from "@/lib/helpers";
import { fail, ok } from "@/lib/http";
import { updateStore } from "@/lib/store";
import { ReferenceRole } from "@/types/studio";

const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function POST(request: Request) {
  const form = await request.formData();
  const projectId = String(form.get("projectId") ?? "");
  const role = (String(form.get("role") ?? "first_frame") as ReferenceRole) || "first_frame";
  const file = form.get("file");

  if (!projectId) {
    return fail("projectId is required");
  }

  if (!(file instanceof File)) {
    return fail("file is required");
  }

  if (!allowedTypes.has(file.type)) {
    return fail("Unsupported file type. Allowed: jpeg/png/webp");
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const dimensions = imageSize(buffer);

  if (!dimensions.width || !dimensions.height) {
    return fail("Unable to determine image dimensions");
  }

  let reference: {
    id: string;
    filename: string;
    mimeType: string;
    width: number;
    height: number;
    byteSize: number;
    relativePath: string;
    url: string;
    role: ReferenceRole;
    createdAt: string;
  } | null = null;

  let expectedSize = "";
  let projectFound = false;

  updateStore((store) => {
    const project = store.projects.find((entry) => entry.id === projectId);
    if (!project) {
      return;
    }
    projectFound = true;

    expectedSize = `${project.videoSettings.width}x${project.videoSettings.height}`;

    if (dimensions.width !== project.videoSettings.width || dimensions.height !== project.videoSettings.height) {
      return;
    }

    ensureDirectory(GENERATED_PUBLIC_DIR);

    const extension = file.name.split(".").pop() || "jpg";
    const id = uid("ref");
    const relativePath = `public/generated/${id}.${extension}`;
    const absolutePath = join(process.cwd(), relativePath);

    writeFileSync(absolutePath, buffer);

    reference = {
      id,
      filename: file.name,
      mimeType: file.type,
      width: dimensions.width,
      height: dimensions.height,
      byteSize: buffer.byteLength,
      relativePath,
      url: `/generated/${id}.${extension}`,
      role,
      createdAt: nowIso()
    };

    project.referenceImages.unshift(reference);
    project.updatedAt = nowIso();
    project.autosavedAt = nowIso();
  });

  if (!projectFound) {
    return fail("Project not found", 404);
  }

  if (!reference) {
    return fail(`Image resolution must match project setting ${expectedSize}.`, 400, {
      uploaded: `${dimensions.width}x${dimensions.height}`,
      expected: expectedSize
    });
  }

  return ok({ reference }, { status: 201 });
}
