import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getPresignedUploadUrl, MAX_FILE_SIZE_BYTES, ALLOWED_MIME_TYPES } from '@/lib/r2';

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { session } } = await supabase.auth.getSession();

    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { filename, contentType, fileSize, uploadType } = body;

    if (!filename || !contentType || !fileSize || !uploadType) {
      return NextResponse.json(
        { error: 'Missing required parameters (filename, contentType, fileSize, uploadType)' },
        { status: 400 }
      );
    }

    // 1. Size Validation (Rule 7: Max 2GB)
    if (fileSize > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json(
        { error: `File size exceeds the 2GB maximum limit (${(fileSize / (1024 * 1024 * 1024)).toFixed(2)}GB provided).` },
        { status: 400 }
      );
    }

    // 2. Type Allowlist Validation (Rule 7)
    // Accept standard MIME types or generic application/octet-stream
    if (contentType && !ALLOWED_MIME_TYPES.has(contentType) && !contentType.startsWith('image/') && !contentType.startsWith('video/') && !contentType.startsWith('audio/') && !contentType.startsWith('application/')) {
      return NextResponse.json(
        { error: `File type '${contentType}' is not supported.` },
        { status: 400 }
      );
    }

    // Sanitize filename to prevent directory traversal
    const cleanFilename = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    const fileKey = `deliverables/${session.user.id}/${uploadType}_${Date.now()}_${cleanFilename}`;

    const uploadUrl = await getPresignedUploadUrl(
      fileKey,
      contentType || 'application/octet-stream',
      uploadType as 'preview' | 'master'
    );

    return NextResponse.json({ uploadUrl, fileKey });
  } catch (error: unknown) {
    console.error('Presigned URL error:', error);
    const message = error instanceof Error ? error.message : 'Internal Server Error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
