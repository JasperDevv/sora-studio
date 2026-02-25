import { spawn } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import ffmpegStatic from "ffmpeg-static";
import { DATA_DIR, ensureDirectory, ensureParentDirectory } from "@/lib/helpers";

function resolveFfmpegPath() {
  const binaryName = process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg";
  const staticPath =
    typeof ffmpegStatic === "string" ? ffmpegStatic : undefined;
  const cwdBinaryPath = join(
    process.cwd(),
    "node_modules",
    "ffmpeg-static",
    binaryName
  );
  const rootPlaceholderPath =
    staticPath && staticPath.startsWith("/ROOT/")
      ? join(process.cwd(), staticPath.replace(/^\/ROOT\//, ""))
      : undefined;

  const candidates = [staticPath, rootPlaceholderPath, cwdBinaryPath].filter(
    Boolean
  ) as string[];

  const existingCandidate = candidates.find((path) => existsSync(path));
  return existingCandidate ?? "ffmpeg";
}

const ffmpegPath = resolveFfmpegPath();

async function runFfmpeg(args: string[]) {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(ffmpegPath, args, {
      stdio: "ignore"
    });

    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`ffmpeg exited with code ${code}`));
      }
    });
  });
}

function colorFromPrompt(prompt: string) {
  let hash = 0;
  for (let i = 0; i < prompt.length; i += 1) {
    hash = prompt.charCodeAt(i) + ((hash << 5) - hash);
  }

  const hue = Math.abs(hash) % 360;
  const saturation = 72;
  const lightness = 46;

  const c = (1 - Math.abs(2 * lightness / 100 - 1)) * (saturation / 100);
  const x = c * (1 - Math.abs((hue / 60) % 2 - 1));
  const m = lightness / 100 - c / 2;

  let r = 0;
  let g = 0;
  let b = 0;

  if (hue < 60) {
    r = c;
    g = x;
  } else if (hue < 120) {
    r = x;
    g = c;
  } else if (hue < 180) {
    g = c;
    b = x;
  } else if (hue < 240) {
    g = x;
    b = c;
  } else if (hue < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }

  const toHex = (n: number) => Math.round((n + m) * 255).toString(16).padStart(2, "0");
  return `${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export async function createMockVideo({
  outputPath,
  width,
  height,
  seconds,
  prompt,
  subtitle
}: {
  outputPath: string;
  width: number;
  height: number;
  seconds: number;
  prompt: string;
  subtitle?: string;
}) {
  ensureParentDirectory(outputPath);

  const color = colorFromPrompt(prompt);
  const safeSubtitle = (subtitle ?? "Sora Studio Mock Render")
    .replace(/:/g, "\\:")
    .replace(/'/g, "\\'");

  const drawText = `drawtext=text='${safeSubtitle}':x=(w-text_w)/2:y=h-(text_h*3):fontsize=36:fontcolor=white:box=1:boxcolor=0x00000088:boxborderw=10`;

  await runFfmpeg([
    "-y",
    "-f",
    "lavfi",
    "-i",
    `color=c=#${color}:s=${width}x${height}:d=${seconds}`,
    "-vf",
    drawText,
    "-r",
    "24",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    outputPath
  ]);
}

export async function extractLastFrame(videoPath: string, outputPath: string) {
  ensureParentDirectory(outputPath);
  await runFfmpeg([
    "-y",
    "-sseof",
    "-0.1",
    "-i",
    videoPath,
    "-vframes",
    "1",
    outputPath
  ]).catch(() => undefined);

  if (!existsSync(outputPath)) {
    await runFfmpeg([
      "-y",
      "-i",
      videoPath,
      "-ss",
      "00:00:00.000",
      "-vframes",
      "1",
      outputPath
    ]);
  }

  if (!existsSync(outputPath)) {
    throw new Error("Unable to extract frame from generated video");
  }
}

export async function createThumbnail(videoPath: string, outputPath: string) {
  ensureParentDirectory(outputPath);
  await runFfmpeg(["-y", "-i", videoPath, "-ss", "00:00:00.500", "-vframes", "1", outputPath]);
}

export async function createSpritesheet(videoPath: string, outputPath: string) {
  ensureParentDirectory(outputPath);
  await runFfmpeg([
    "-y",
    "-i",
    videoPath,
    "-vf",
    "fps=1,scale=320:-1,tile=4x2",
    "-frames:v",
    "1",
    outputPath
  ]);
}

export async function stitchVideos(videoPaths: string[], outputPath: string) {
  if (videoPaths.length === 0) {
    throw new Error("No video paths provided for stitching");
  }

  ensureDirectory(DATA_DIR);
  ensureParentDirectory(outputPath);

  const listPath = join(DATA_DIR, `concat-${Date.now()}.txt`);
  const listBody = videoPaths.map((path) => `file '${path.replace(/'/g, "'\\''")}'`).join("\n");
  writeFileSync(listPath, listBody, "utf8");

  await runFfmpeg(["-y", "-f", "concat", "-safe", "0", "-i", listPath, "-c", "copy", outputPath]);
}

export function publicUrlForGenerated(filename: string) {
  return `/api/files/${encodeURIComponent(basename(filename))}`;
}
