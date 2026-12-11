import { NextResponse } from 'next/server';
import { getAuthenticatedOrBypassUser } from '@/lib/supabase/server';
import { uploadToR2, MAX_FILE_SIZE_BYTES } from '@/lib/r2';
import { processVideo } from '@/lib/videoProcessor';
import path from 'path';
import fs from 'fs';
import os from 'os';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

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

    // 1. Size Validation (Max 2GB limit)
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
    const masterFileKey = `deliverables/${userId}/master_${timestamp}_${cleanFilename}`;
    const isVideo = contentType.startsWith('video/') || /\.(mp4|mov|avi|mkv|webm|m4v)$/i.test(filename);

    const fileBuffer = Buffer.from(await file.arrayBuffer());
    let previewFileKey: string | null = null;

    if (isVideo) {
      const baseClean = cleanFilename.replace(/\.[^/.]+$/, '');
      tempRawPath = path.join(os.tmpdir(), `raw_${timestamp}_${cleanFilename}`);
      tempPreviewPath = path.join(os.tmpdir(), `preview_${timestamp}_${baseClean}.mp4`);
      await fs.promises.writeFile(tempRawPath, fileBuffer);

      // Run master R2 upload and fast FFmpeg 720p watermarking in parallel
      await Promise.all([
        uploadToR2(masterFileKey, fileBuffer, contentType, 'master'),
        processVideo(tempRawPath, tempPreviewPath),
      ]);

      previewFileKey = `deliverables/${userId}/preview_${Date.now()}_${baseClean}.mp4`;
      const previewBuffer = await fs.promises.readFile(tempPreviewPath);
      await uploadToR2(previewFileKey, previewBuffer, 'video/mp4', 'preview');
    } else {
      await uploadToR2(masterFileKey, fileBuffer, contentType, 'master');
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
    if (tempRawPath && fs.existsSync(tempRawPath)) {
      await fs.promises.unlink(tempRawPath).catch(() => {});
    }
    if (tempPreviewPath && fs.existsSync(tempPreviewPath)) {
      await fs.promises.unlink(tempPreviewPath).catch(() => {});
    }
  }
}
