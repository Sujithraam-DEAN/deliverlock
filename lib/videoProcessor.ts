import { spawn, spawnSync } from 'child_process';
import path from 'path';
import fs from 'fs';
import os from 'os';

export interface VideoProcessorOptions {
  outputPath?: string;
  watermarkPath?: string;
  maxDurationSeconds?: number;
}

const DEFAULT_PREVIEW_DURATION_SECONDS = 20;
let cachedFfmpegPath: string | null = null;

function resolveFfmpegPath(): string {
  if (cachedFfmpegPath) {
    return cachedFfmpegPath;
  }

  // Prefer system ffmpeg on PATH (often newer/faster locally)
  try {
    const check = spawnSync('ffmpeg', ['-version'], { windowsHide: true, timeout: 2000 });
    if (check.status === 0) {
      cachedFfmpegPath = 'ffmpeg';
      return cachedFfmpegPath;
    }
  } catch {
    // Fall through to bundled binary
  }

  // Fallback to @ffmpeg-installer/ffmpeg (essential for Vercel serverless)
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const installer = require('@ffmpeg-installer/ffmpeg') as { path?: string };
    if (installer?.path && fs.existsSync(installer.path)) {
      cachedFfmpegPath = installer.path;
      return cachedFfmpegPath;
    }
  } catch {
    // Ignore if optional package not present
  }

  cachedFfmpegPath = 'ffmpeg';
  return cachedFfmpegPath;
}

function runFfmpeg(ffmpegBin: string, args: string[]): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(ffmpegBin, args, { windowsHide: true });
    let stderr = '';

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('error', (err) => {
      reject(new Error(`Failed to execute FFmpeg binary (${ffmpegBin}): ${err.message}`));
    });

    child.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`FFmpeg exited with error code ${code}. Stderr: ${stderr.slice(-600)}`));
      }
    });
  });
}

function buildFfmpegArgs(
  inputPath: string,
  watermarkPath: string,
  outputPath: string,
  maxDurationSeconds: number,
  audioCodecArgs: string[]
): string[] {
  return [
    '-y',
    '-t',
    String(maxDurationSeconds),
    '-i',
    inputPath,
    '-i',
    watermarkPath,
    '-filter_complex',
    "[0:v]scale=-2:'min(720,ih)',fps=24[bg];[1:v]scale=-1:110[wm];[bg][wm]overlay=W-w-16:H-h-16",
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-crf',
    '28',
    '-pix_fmt',
    'yuv420p',
    '-threads',
    '0',
    ...audioCodecArgs,
    '-movflags',
    '+faststart',
    outputPath,
  ];
}

/**
 * Automatically process raw video deliverable into a fast 720p watermarked preview:
 * - Caps preview duration (default 20s) and frame rate (24fps) for fast encoding
 * - Downscales to max 720p without upscaling smaller videos
 * - Scales public/watermark.png cleanly to 110px height in the bottom-right corner
 * - Uses libx264 -preset ultrafast with +faststart for instant web playback
 */
export async function processVideo(
  inputPath: string,
  outputPathOrOptions?: string | VideoProcessorOptions,
  customWatermarkPath?: string
): Promise<string> {
  if (!inputPath || typeof inputPath !== 'string') {
    throw new Error('Input video path must be a valid non-empty string.');
  }

  const resolvedInputPath = path.resolve(inputPath);
  if (!fs.existsSync(resolvedInputPath)) {
    throw new Error(`Input video file not found at: ${resolvedInputPath}`);
  }

  let outputPath: string | undefined;
  let watermarkPath: string | undefined;
  let maxDurationSeconds = DEFAULT_PREVIEW_DURATION_SECONDS;

  if (typeof outputPathOrOptions === 'object' && outputPathOrOptions !== null) {
    outputPath = outputPathOrOptions.outputPath;
    watermarkPath = outputPathOrOptions.watermarkPath;
    if (outputPathOrOptions.maxDurationSeconds && outputPathOrOptions.maxDurationSeconds > 0) {
      maxDurationSeconds = outputPathOrOptions.maxDurationSeconds;
    }
  } else if (typeof outputPathOrOptions === 'string') {
    outputPath = outputPathOrOptions;
    watermarkPath = customWatermarkPath;
  } else {
    watermarkPath = customWatermarkPath;
  }

  const resolvedWatermarkPath = watermarkPath
    ? path.resolve(watermarkPath)
    : path.resolve(process.cwd(), 'public', 'watermark.png');

  if (!fs.existsSync(resolvedWatermarkPath)) {
    throw new Error(`Watermark file not found at: ${resolvedWatermarkPath}`);
  }

  const resolvedOutputPath = outputPath
    ? path.resolve(outputPath)
    : path.join(
        os.tmpdir(),
        `preview_${Date.now()}_${Math.random().toString(36).substring(2, 9)}.mp4`
      );

  const outputDir = path.dirname(resolvedOutputPath);
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  const ffmpegBin = resolveFfmpegPath();
  const isMp4Container = /\.(mp4|m4v)$/i.test(resolvedInputPath);
  const primaryAudioArgs = isMp4Container ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '96k'];

  try {
    await runFfmpeg(
      ffmpegBin,
      buildFfmpegArgs(
        resolvedInputPath,
        resolvedWatermarkPath,
        resolvedOutputPath,
        maxDurationSeconds,
        primaryAudioArgs
      )
    );
  } catch (err) {
    // Retry once with AAC re-encode if stream copy failed on an incompatible audio codec
    if (isMp4Container) {
      await runFfmpeg(
        ffmpegBin,
        buildFfmpegArgs(
          resolvedInputPath,
          resolvedWatermarkPath,
          resolvedOutputPath,
          maxDurationSeconds,
          ['-c:a', 'aac', '-b:a', '96k']
        )
      );
    } else {
      throw err;
    }
  }

  return resolvedOutputPath;
}

export const videoProcessor = processVideo;
export default processVideo;
