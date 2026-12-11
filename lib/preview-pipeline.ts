/**
 * DeliverLock Automated Watermark & Preview Generation Pipeline
 *
 * Automatically converts raw master deliverable files (Images, Videos, PDFs, Archives)
 * into heavily watermarked, low-resolution preview files directly in the browser.
 * Protects freelancers from asset theft while eliminating manual preview uploads.
 */

export interface PreviewGenerationResult {
  previewFile: File;
  previewUrl: string;
  type: 'image' | 'video' | 'document';
  originalSize: number;
  previewSize: number;
}

/**
 * Draws diagonal repeating security watermark across any 2D canvas context.
 */
function drawWatermarkOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  customText?: string
) {
  ctx.save();

  // 1. Subtle diagonal watermark grid
  const primaryText = customText || 'DELIVERLOCK • PREVIEW ONLY • UNPAID';
  const fontSize = Math.max(14, Math.round(width / 24));
  ctx.font = `900 ${fontSize}px sans-serif`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.lineWidth = 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const angle = -28 * (Math.PI / 180);
  ctx.rotate(angle);

  const stepX = fontSize * 14;
  const stepY = fontSize * 4.5;
  const diagonal = Math.sqrt(width * width + height * height);

  for (let y = -diagonal; y < diagonal * 1.5; y += stepY) {
    for (let x = -diagonal; x < diagonal * 1.5; x += stepX) {
      ctx.strokeText(primaryText, x, y);
      ctx.fillText(primaryText, x, y);
    }
  }

  ctx.restore();

  // 2. Prominent Center Security Badge
  ctx.save();
  const centerX = width / 2;
  const centerY = height / 2;

  const badgeWidth = Math.min(width * 0.75, 420);
  const badgeHeight = Math.max(50, Math.min(height * 0.22, 90));

  // Dark translucent background with border
  ctx.fillStyle = 'rgba(10, 15, 30, 0.75)';
  ctx.strokeStyle = 'rgba(99, 102, 241, 0.85)'; // indigo border
  ctx.lineWidth = 2;

  // Draw rounded rect
  const radius = 10;
  ctx.beginPath();
  ctx.roundRect(centerX - badgeWidth / 2, centerY - badgeHeight / 2, badgeWidth, badgeHeight, radius);
  ctx.fill();
  ctx.stroke();

  // Badge Text
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  
  const mainBadgeFontSize = Math.max(12, Math.round(badgeHeight * 0.28));
  ctx.font = `bold ${mainBadgeFontSize}px sans-serif`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText('🔒 DELIVERLOCK PROTECTED PREVIEW', centerX, centerY - badgeHeight * 0.16);

  const subBadgeFontSize = Math.max(10, Math.round(badgeHeight * 0.2));
  ctx.font = `600 ${subBadgeFontSize}px monospace`;
  ctx.fillStyle = '#fbbf24'; // amber
  ctx.fillText('LOW-RES SAMPLE • PAYMENT REQUIRED TO UNLOCK', centerX, centerY + badgeHeight * 0.2);

  ctx.restore();

  // 3. Bottom persistent status bar
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
  ctx.fillRect(0, height - 24, width, 24);

  ctx.font = '10px monospace';
  ctx.fillStyle = '#9ca3af';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('DELIVERLOCK VAULT SECURITY PIPELINE — ALL RIGHTS RESERVED', 10, height - 12);
  ctx.restore();
}

/**
 * 1. Image Watermark & Downscale Pipeline
 * Converts high-res original images into low-res (e.g. max 720p), compressed, watermarked JPEGs.
 */
export async function generateImagePreview(
  file: File,
  watermarkText?: string
): Promise<File> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);

      // Downscale: max dimension 720px (reduces resolution to prevent theft)
      const maxDim = 720;
      let targetWidth = img.width;
      let targetHeight = img.height;

      if (targetWidth > maxDim || targetHeight > maxDim) {
        if (targetWidth > targetHeight) {
          targetHeight = Math.round((targetHeight / targetWidth) * maxDim);
          targetWidth = maxDim;
        } else {
          targetWidth = Math.round((targetWidth / targetHeight) * maxDim);
          targetHeight = maxDim;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext('2d');

      if (!ctx) {
        reject(new Error('Could not initialize canvas context'));
        return;
      }

      // Draw downscaled base image
      ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

      // Apply DeliverLock Watermark Overlay
      drawWatermarkOverlay(ctx, targetWidth, targetHeight, watermarkText);

      // Export as compressed low-quality JPEG (quality 0.55)
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error('Failed to generate image preview blob'));
            return;
          }
          const cleanName = file.name.replace(/\.[^/.]+$/, '');
          const previewFile = new File([blob], `preview_${cleanName}.jpg`, {
            type: 'image/jpeg',
            lastModified: Date.now(),
          });
          resolve(previewFile);
        },
        'image/jpeg',
        0.55
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to load image for preview generation'));
    };

    img.src = objectUrl;
  });
}

/**
 * 2. Video Watermark & Transcoding Pipeline
 * Plays video frames onto an HTML5 Canvas at downscaled resolution (e.g. 480p / 360p),
 * bakes watermarks onto every frame, and records into a watermarked WebM/MP4 preview video using MediaRecorder.
 */
export async function generateVideoPreview(
  file: File,
  onProgress?: (percent: number) => void,
  watermarkText?: string
): Promise<File> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.muted = true;
    video.autoplay = false;
    video.playsInline = true;
    video.preload = 'auto';
    video.crossOrigin = 'anonymous';

    const objectUrl = URL.createObjectURL(file);
    video.src = objectUrl;

    // Safety timeout: if metadata doesn't load within 4 seconds, trigger fallback poster
    const metadataTimeout = setTimeout(() => {
      console.warn('Metadata timeout reached, falling back to frame extraction');
      fallbackPoster();
    }, 4000);

    video.onloadedmetadata = async () => {
      clearTimeout(metadataTimeout);
      try {
        const duration = Math.min(video.duration || 10, 15); // Process up to 15s preview max for snappy response
        const maxDim = 480; // 480p low-res
        let targetWidth = video.videoWidth || 640;
        let targetHeight = video.videoHeight || 360;

        if (targetWidth > maxDim || targetHeight > maxDim) {
          if (targetWidth > targetHeight) {
            targetHeight = Math.round((targetHeight / targetWidth) * maxDim);
            targetWidth = maxDim;
          } else {
            targetWidth = Math.round((targetWidth / targetHeight) * maxDim);
            targetHeight = maxDim;
          }
        }

        // Canvas for frame watermarking
        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = targetHeight;
        const ctx = canvas.getContext('2d');

        if (!ctx) {
          throw new Error('Canvas 2D context unavailable');
        }

        // Determine supported mime type for MediaRecorder
        const mimeTypes = [
          'video/webm;codecs=vp8,opus',
          'video/webm;codecs=vp8',
          'video/webm',
          'video/mp4',
        ];
        let selectedMime = 'video/webm';
        for (const type of mimeTypes) {
          if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type)) {
            selectedMime = type;
            break;
          }
        }

        // Canvas video stream (24 FPS)
        const fps = 24;
        const canvasStream = canvas.captureStream(fps);

        // Attempt to capture audio track from video element if available
        try {
          const videoStream = (video as any).captureStream?.() || (video as any).mozCaptureStream?.();
          if (videoStream) {
            const audioTracks = videoStream.getAudioTracks();
            if (audioTracks && audioTracks.length > 0) {
              canvasStream.addTrack(audioTracks[0]);
            }
          }
        } catch (e) {
          console.warn('Audio track capture skipped:', e);
        }

        // Setup MediaRecorder with low bitrate (400 kbps for low-res preview)
        const recorderOptions: MediaRecorderOptions = {
          mimeType: selectedMime,
          videoBitsPerSecond: 450000,
        };

        let recorder: MediaRecorder;
        try {
          recorder = new MediaRecorder(canvasStream, recorderOptions);
        } catch {
          recorder = new MediaRecorder(canvasStream);
        }

        const recordedChunks: Blob[] = [];
        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) {
            recordedChunks.push(e.data);
          }
        };

        recorder.onstop = () => {
          URL.revokeObjectURL(objectUrl);
          const extension = selectedMime.includes('mp4') ? 'mp4' : 'webm';
          const blob = new Blob(recordedChunks, { type: selectedMime });
          const cleanName = file.name.replace(/\.[^/.]+$/, '');
          const previewFile = new File([blob], `preview_${cleanName}.${extension}`, {
            type: selectedMime,
            lastModified: Date.now(),
          });
          if (onProgress) onProgress(100);
          resolve(previewFile);
        };

        // Start recording
        recorder.start(100);

        let animationFrameId: number;
        video.currentTime = 0;

        // Render loop
        const drawFrame = () => {
          if (video.ended || video.currentTime >= duration) {
            cancelAnimationFrame(animationFrameId);
            if (recorder.state === 'recording') {
              recorder.stop();
            }
            return;
          }

          // 1. Draw downscaled video frame
          ctx.drawImage(video, 0, 0, targetWidth, targetHeight);

          // 2. Draw watermark overlay
          drawWatermarkOverlay(ctx, targetWidth, targetHeight, watermarkText);

          // 3. Progress notification
          if (onProgress && duration > 0) {
            const pct = Math.min(99, Math.round((video.currentTime / duration) * 100));
            onProgress(pct);
          }

          animationFrameId = requestAnimationFrame(drawFrame);
        };

        // Play video to drive frames (2.0x speed for fast preview generation)
        video.playbackRate = 2.0;
        video.play().then(() => {
          drawFrame();
        }).catch((err) => {
          console.warn('Playback initiation failed:', err);
          // Fallback to static video poster frame
          fallbackPoster();
        });

        // Timeout safety: if video playback stalls
        const timeoutId = setTimeout(() => {
          if (recorder.state === 'recording') {
            recorder.stop();
          }
        }, (duration + 5) * 1000);

        recorder.addEventListener('stop', () => clearTimeout(timeoutId), { once: true });

      } catch (err) {
        console.warn('Video stream recording failed, falling back to watermarked poster frame:', err);
        fallbackPoster();
      }
    };

    video.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to load video file for processing.'));
    };

    // Fallback helper: captures a watermarked poster frame from video at 1.0s
    const fallbackPoster = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 360;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas failed');

        ctx.drawImage(video, 0, 0, 640, 360);
        drawWatermarkOverlay(ctx, 640, 360, watermarkText);

        canvas.toBlob((blob) => {
          URL.revokeObjectURL(objectUrl);
          if (!blob) {
            reject(new Error('Fallback poster failed'));
            return;
          }
          const cleanName = file.name.replace(/\.[^/.]+$/, '');
          const previewFile = new File([blob], `preview_${cleanName}.jpg`, {
            type: 'image/jpeg',
          });
          if (onProgress) onProgress(100);
          resolve(previewFile);
        }, 'image/jpeg', 0.6);
      } catch (e) {
        URL.revokeObjectURL(objectUrl);
        reject(e);
      }
    };
  });
}

/**
 * 3. Document, Archive & Generic Asset Watermark Pipeline
 * Creates an official DeliverLock preview security card showing locked metadata and security seal.
 */
export async function generateDocumentPreview(
  file: File,
  watermarkText?: string
): Promise<File> {
  return new Promise((resolve, reject) => {
    const width = 800;
    const height = 450;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    if (!ctx) {
      reject(new Error('Canvas context not available'));
      return;
    }

    // 1. Dark background with subtle gradient
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#090d16');
    grad.addColorStop(1, '#0f172a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // 2. Blueprint / Tech Grid background lines
    ctx.strokeStyle = 'rgba(99, 102, 241, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 0; x < width; x += 30) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y < height; y += 30) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // 3. Diagonal Security Watermark
    drawWatermarkOverlay(ctx, width, height, watermarkText);

    // 4. File Info Card Overlay
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.strokeStyle = 'rgba(99, 102, 241, 0.4)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(width * 0.15, height * 0.22, width * 0.7, height * 0.55, 12);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#818cf8'; // indigo-400
    ctx.font = 'bold 13px monospace';
    ctx.fillText('DELIVERLOCK PROTECTED ASSET CONTAINER', width / 2, height * 0.32);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 18px sans-serif';
    const truncatedName = file.name.length > 35 ? file.name.substring(0, 32) + '...' : file.name;
    ctx.fillText(truncatedName, width / 2, height * 0.43);

    const sizeFormatted = (file.size / (1024 * 1024)).toFixed(2) + ' MB';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '12px monospace';
    ctx.fillText(`Size: ${sizeFormatted}  •  Type: ${file.type || 'Binary Package'}`, width / 2, height * 0.53);

    ctx.fillStyle = '#34d399'; // emerald
    ctx.font = 'bold 12px monospace';
    ctx.fillText('STATUS: LOCKED IN PRIVATE R2 VAULT — UNLOCKS POST PAYMENT', width / 2, height * 0.65);
    ctx.restore();

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to generate document preview blob'));
          return;
        }
        const cleanName = file.name.replace(/\.[^/.]+$/, '');
        const previewFile = new File([blob], `preview_${cleanName}.jpg`, {
          type: 'image/jpeg',
          lastModified: Date.now(),
        });
        resolve(previewFile);
      },
      'image/jpeg',
      0.6
    );
  });
}

/**
 * Main Auto-Preview Dispatcher
 * Automatically inspects the raw file and generates the low-res, watermarked preview file.
 */
export async function generateAutoPreview(
  file: File,
  onProgress?: (percent: number, statusText: string) => void
): Promise<PreviewGenerationResult> {
  const fileType = file.type || '';
  const fileName = file.name.toLowerCase();

  let previewFile: File;
  let resultType: 'image' | 'video' | 'document' = 'document';

  if (fileType.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(fileName)) {
    resultType = 'image';
    if (onProgress) onProgress(30, 'Downscaling resolution & stamping watermark...');
    previewFile = await generateImagePreview(file);
    if (onProgress) onProgress(100, 'Watermarked preview ready');
  } else if (fileType.startsWith('video/') || /\.(mp4|webm|mov|mkv|avi)$/i.test(fileName)) {
    resultType = 'video';
    if (onProgress) onProgress(10, 'Initializing video transcode engine...');
    previewFile = await generateVideoPreview(file, (p) => {
      if (onProgress) onProgress(p, `Transcoding low-res video & baking watermark frames (${p}%)...`);
    });
  } else {
    resultType = 'document';
    if (onProgress) onProgress(50, 'Generating encrypted asset certificate preview...');
    previewFile = await generateDocumentPreview(file);
    if (onProgress) onProgress(100, 'Security preview ready');
  }

  const previewUrl = URL.createObjectURL(previewFile);

  return {
    previewFile,
    previewUrl,
    type: resultType,
    originalSize: file.size,
    previewSize: previewFile.size,
  };
}
