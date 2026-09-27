import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { getPresignedDownloadUrl, extractOriginalFileName } from '@/lib/r2';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;
    const url = new URL(request.url);
    const wantsJson = url.searchParams.get('json') === 'true';

    if (!token) {
      return NextResponse.json({ error: 'Download token is required' }, { status: 400 });
    }

    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const supabase = createAdminClient();

    // 1. Fetch token record
    const { data: tokenRecord, error: tokenError } = await supabase
      .from('download_tokens')
      .select('*')
      .eq('token_hash', tokenHash)
      .single();

    if (tokenError || !tokenRecord) {
      return NextResponse.json(
        { error: 'Invalid or unrecognized download token.' },
        { status: 404 }
      );
    }

    // 2. Check Expiration
    const expiresAt = new Date(tokenRecord.expires_at);
    if (expiresAt < new Date()) {
      await supabase
        .from('download_tokens')
        .update({ status: 'expired' })
        .eq('id', tokenRecord.id);

      return NextResponse.json(
        { error: 'This download link has expired (48-hour access window passed).' },
        { status: 410 }
      );
    }

    // 3. Check Status & Download Count Limit
    if (tokenRecord.status === 'revoked') {
      return NextResponse.json(
        { error: 'This download access has been revoked (e.g. payment refunded, disputed, or download limit reached).' },
        { status: 403 }
      );
    }

    if (tokenRecord.status !== 'active' || tokenRecord.download_count >= tokenRecord.max_downloads) {
      return NextResponse.json(
        { error: `Download limit reached (${tokenRecord.download_count}/${tokenRecord.max_downloads} used). Please contact the freelancer for a refreshed link.` },
        { status: 403 }
      );
    }

    // 4. Fetch Deliverable for raw master file key
    const { data: deliverable, error: delError } = await supabase
      .from('deliverables')
      .select('*')
      .eq('id', tokenRecord.deliverable_id)
      .single();

    if (delError || !deliverable) {
      return NextResponse.json({ error: 'Associated deliverable not found.' }, { status: 404 });
    }

    const rawFileKey = deliverable.raw_file_key || deliverable.master_file_key;
    if (!rawFileKey) {
      return NextResponse.json({ error: 'Master file key missing on deliverable.' }, { status: 500 });
    }

    // 5. Increment download count (and revoke if limit reached)
    const newCount = tokenRecord.download_count + 1;
    const updateData: { download_count: number; status?: 'active' | 'revoked' | 'expired' } = {
      download_count: newCount,
    };
    if (newCount >= tokenRecord.max_downloads) {
      updateData.status = 'revoked';
    }

    await supabase
      .from('download_tokens')
      .update(updateData)
      .eq('id', tokenRecord.id);

    // 6. Generate Ephemeral Presigned GET URL to Private Cloudflare R2 Vault (60 min expiry)
    // Pass original clean filename so R2 sets Content-Disposition: attachment
    const originalFilename = extractOriginalFileName(rawFileKey, deliverable.title);
    const downloadUrl = await getPresignedDownloadUrl(rawFileKey, originalFilename);

    if (wantsJson) {
      return NextResponse.json({
        downloadUrl,
        downloadCount: newCount,
        maxDownloads: tokenRecord.max_downloads,
        remainingDownloads: Math.max(0, tokenRecord.max_downloads - newCount),
      });
    }

    // Direct redirect to signed R2 stream
    return NextResponse.redirect(downloadUrl);
  } catch (error: unknown) {
    console.error('Download execution error:', error);
    const message = error instanceof Error ? error.message : 'Internal Server Error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
