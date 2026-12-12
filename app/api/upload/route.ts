import { NextResponse } from 'next/server';
import { getAuthenticatedOrBypassUser } from '@/lib/supabase/server';
import { uploadToR2, MAX_FILE_SIZE_BYTES } from '@/lib/r2';
import { processVideo, getTempDir } from '@/lib/videoProcessor';
import path from 'path';
import fs from 'fs';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import type { ReadableStream as NodeReadableStream } from 'stream/web';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function POST(request: Request) {
  let tempRawPath: string | null = null;
  let tempPreviewPath: string | null = null;

  try {
    const { id: userId } = await getAuthenticatedOrBypassUser();

    const formData = await request.formData();
    const file = formData.get('file') as File | null;

    if (!file) {
      return NextResponse.json(
        { error: 'No raw deliverable file provided in request.' },
        { status: 400 }
      );
    }

    // 1. Size Validation (supports large uploads up to 2GB; 100MB+ ready)
    if (file.size > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json(
        { error: `File size exceeds the 2GB maximum limit (${(file.size / (1024 * 1024 * 1024)).toFixed(2)}GB provided).` },
        { status: 400 }
      );
    }

    const filename = file.name || 'deliverable_video.mp4';
    const contentType = file.type || 'application/octet-stream';
    const cleanFilename = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    const timestamp = Date.now();
    const tmpDir = getTempDir();
    const masterFileKey = `deliverables/${userId}/master_${timestamp}_${cleanFilename}`;
    const isVideo = contentType.startsWith('video/') || /\.(mp4|mov|avi|mkv|webm|m4v)$/i.test(filename);

    // 2. Stream uploaded file directly to /tmp to avoid buffering 100MB+ in Node heap
    tempRawPath = path.join(tmpDir, `raw_${timestamp}_${cleanFilename}`);
    const webStream = file.stream() as unknown as NodeReadableStream<Uint8Array>;
    await pipeline(Readable.fromWeb(webStream), fs.createWriteStream(tempRawPath));

    const rawStats = await fs.promises.stat(tempRawPath);

    // 3. Stream raw master from /tmp to private R2 vault
    await uploadToR2(
      masterFileKey,
      fs.createReadStream(tempRawPath),
      contentType,
      'master',
      rawStats.size
    );

    let previewFileKey: string | null = null;

    if (isVideo) {
      const baseClean = cleanFilename.replace(/\.[^/.]+$/, '');
      tempPreviewPath = path.join(tmpDir, `preview_${timestamp}_${baseClean}.mp4`);

      // 4. Run low-memory FFmpeg 720p watermarking sequentially to stay within 512MB RAM
      await processVideo(tempRawPath, tempPreviewPath);

      const previewStats = await fs.promises.stat(tempPreviewPath);
      previewFileKey = `deliverables/${userId}/preview_${Date.now()}_${baseClean}.mp4`;

      // 5. Stream watermarked preview from /tmp to R2 preview bucket
      await uploadToR2(
        previewFileKey,
        fs.createReadStream(tempPreviewPath),
        'video/mp4',
        'preview',
        previewStats.size
      );
    }

    return NextResponse.json({
      success: true,
      masterFileKey,
      previewFileKey,
      filename,
      isVideo,
    });
  } catch (error: unknown) {
    console.error('Server raw video upload and automatic preview processing error:', error);
    const message = error instanceof Error ? error.message : 'Internal Server Error';
    return NextResponse.json({ error: message }, { status: 500 });
  } finally {
    if (tempRawPath) {
      await fs.promises.unlink(tempRawPath).catch(() => {});
    }
    if (tempPreviewPath) {
      await fs.promises.unlink(tempPreviewPath).catch(() => {});
    }
  }
}
