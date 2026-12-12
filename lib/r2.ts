import { S3Client, PutObjectCommand, GetObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { Readable } from 'stream';

const R2_ACCOUNT_ID = process.env.R2_ACCOUNT_ID || '';
const R2_ACCESS_KEY_ID = process.env.R2_ACCESS_KEY_ID || '';
const R2_SECRET_ACCESS_KEY = process.env.R2_SECRET_ACCESS_KEY || '';

// Private vault bucket for raw master files (Rule 4)
export const R2_RAW_BUCKET_NAME = process.env.R2_RAW_BUCKET_NAME || process.env.R2_BUCKET_NAME || 'deliverlock-raw-vault';

// Public/preview bucket for preview files
export const R2_PREVIEW_BUCKET_NAME = process.env.R2_PREVIEW_BUCKET_NAME || process.env.R2_BUCKET_NAME || 'deliverlock-previews';

// Initialize S3 client configured for Cloudflare R2
export const r2Client = new S3Client({
  region: 'auto',
  endpoint: R2_ACCOUNT_ID ? `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com` : 'https://placeholder.r2.cloudflarestorage.com',
  credentials: {
    accessKeyId: R2_ACCESS_KEY_ID,
    secretAccessKey: R2_SECRET_ACCESS_KEY,
  },
});

// Enforce 2GB max size (Rule 7)
export const MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024 * 1024; // 2GB

// Allowed MIME types allowlist (Rule 7)
export const ALLOWED_MIME_TYPES = new Set([
  // Documents & Archives
  'application/pdf',
  'application/zip',
  'application/x-zip-compressed',
  'application/x-rar-compressed',
  'application/vnd.rar',
  'application/x-7z-compressed',
  'application/x-tar',
  'application/gzip',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/csv',
  
  // Media (Images, Video, Audio)
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/svg+xml',
  'image/vnd.adobe.photoshop',
  'video/mp4',
  'video/quicktime',
  'video/x-msvideo',
  'video/x-matroska',
  'video/webm',
  'audio/mpeg',
  'audio/wav',
  'audio/flac',
  'audio/aac',
  
  // Design & Binary files
  'application/octet-stream',
]);

/**
 * Generate a presigned PUT URL for direct client-to-R2 upload (Rule 4 & 7)
 */
export async function getPresignedUploadUrl(
  fileKey: string,
  contentType: string,
  uploadType: 'preview' | 'master' = 'master'
): Promise<string> {
  const bucketName = uploadType === 'preview' ? R2_PREVIEW_BUCKET_NAME : R2_RAW_BUCKET_NAME;

  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: fileKey,
    ContentType: contentType,
  });

  // Valid for 60 minutes
  return await getSignedUrl(r2Client, command, { expiresIn: 3600 });
}

/**
 * Helper to safely extract the original clean filename from a storage fileKey
 */
export function extractOriginalFileName(fileKey: string, fallbackTitle?: string): string {
  if (!fileKey) return fallbackTitle ? `${fallbackTitle.replace(/[^a-zA-Z0-9._-]/g, '_')}.zip` : 'deliverable.zip';

  const baseName = fileKey.split('/').pop() || fileKey;
  // Match master_<timestamp>_<filename> or preview_<timestamp>_<filename> or raw_<timestamp>_<filename>
  const match = baseName.match(/^(?:master|preview|raw)_\d+_(.+)$/);
  if (match && match[1]) {
    return match[1];
  }

  return baseName;
}

/**
 * Generate a presigned GET URL for secure master download valid for 60 minutes (Rule 4)
 * Includes Content-Disposition: attachment to force direct file download instead of inline browser playback
 */
export async function getPresignedDownloadUrl(
  fileKey: string,
  originalFilename?: string
): Promise<string> {
  const filename = originalFilename || extractOriginalFileName(fileKey);
  const safeFilename = filename.replace(/["\r\n\\]/g, '_').trim() || 'deliverable.zip';
  const encodedFilename = encodeURIComponent(safeFilename);

  const command = new GetObjectCommand({
    Bucket: R2_RAW_BUCKET_NAME,
    Key: fileKey,
    ResponseContentDisposition: `attachment; filename="${safeFilename}"; filename*=UTF-8''${encodedFilename}`,
  });

  // Valid for 60 minutes (3600 seconds)
  return await getSignedUrl(r2Client, command, { expiresIn: 3600 });
}

/**
 * Generate a presigned GET URL or public URL for preview files
 */
export async function getPresignedPreviewUrl(fileKey: string): Promise<string> {
  const command = new GetObjectCommand({
    Bucket: R2_PREVIEW_BUCKET_NAME,
    Key: fileKey,
  });

  return await getSignedUrl(r2Client, command, { expiresIn: 3600 });
}

/**
 * Upload a file buffer or stream directly to R2 bucket (raw or preview)
 */
export async function uploadToR2(
  fileKey: string,
  body: Buffer | Uint8Array | string | Readable,
  contentType: string,
  uploadType: 'preview' | 'master' = 'master',
  contentLength?: number
): Promise<void> {
  const bucketName = uploadType === 'preview' ? R2_PREVIEW_BUCKET_NAME : R2_RAW_BUCKET_NAME;

  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: fileKey,
    Body: body,
    ContentType: contentType,
    ...(typeof contentLength === 'number' ? { ContentLength: contentLength } : {}),
  });

  await r2Client.send(command);
}

/**
 * Download an object buffer from R2 bucket (raw or preview)
 */
export async function downloadFromR2(
  fileKey: string,
  bucketType: 'preview' | 'raw' = 'raw'
): Promise<Buffer> {
  const bucketName = bucketType === 'preview' ? R2_PREVIEW_BUCKET_NAME : R2_RAW_BUCKET_NAME;

  const command = new GetObjectCommand({
    Bucket: bucketName,
    Key: fileKey,
  });

  const response = await r2Client.send(command);
  if (!response.Body) {
    throw new Error(`Empty response body from R2 storage for key: ${fileKey}`);
  }

  const byteArray = await response.Body.transformToByteArray();
  return Buffer.from(byteArray);
}

