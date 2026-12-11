import crypto from 'crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { isSupabaseAvailable } from '@/lib/supabase/health';
import DownloadClient from './DownloadClient';
import { ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import {
  getLocalDownloadTokenByHash,
  getLocalDownloadTokenByRaw,
  getLocalDeliverableById
} from '@/lib/localStore';

export const dynamic = 'force-dynamic';

interface DownloadPageProps {
  params: Promise<{ token: string }>;
}

export default async function DownloadPage({ params }: DownloadPageProps) {
  const { token } = await params;

  if (!token) {
    return renderErrorScreen('Invalid Token', 'No download token was provided.');
  }

  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  let tokenRecord: any = null;
  const supabaseOnline = await isSupabaseAvailable();

  // 1. Try fetching token from Supabase when reachable
  if (supabaseOnline) {
    try {
      const supabase = createAdminClient();
      const { data, error } = await supabase
        .from('download_tokens')
        .select('*')
        .eq('token_hash', tokenHash)
        .maybeSingle();

      if (!error && data) {
        tokenRecord = data;
      }
    } catch (err) {
      console.warn('Database error fetching download token:', err);
    }
  }

  // Fallback to localStore
  if (!tokenRecord) {
    tokenRecord = getLocalDownloadTokenByHash(tokenHash) || getLocalDownloadTokenByRaw(token);
  }

  if (!tokenRecord) {
    return renderErrorScreen(
      'Token Not Found',
      'The requested download token is invalid or has expired. Please verify your link or contact the freelancer.'
    );
  }

  // 2. Fetch deliverable
  let deliverable: any = null;
  if (supabaseOnline) {
    try {
      const supabase = createAdminClient();
      const { data, error: delError } = await supabase
        .from('deliverables')
        .select('*')
        .eq('id', tokenRecord.deliverable_id)
        .maybeSingle();

      if (!delError && data) {
        deliverable = data;
      }
    } catch {}
  }

  if (!deliverable) {
    deliverable = getLocalDeliverableById(tokenRecord.deliverable_id);
  }

  if (!deliverable) {
    return renderErrorScreen(
      'Deliverable Unavailable',
      'The deliverable linked to this download token could not be found.'
    );
  }

  const isExpired = new Date(tokenRecord.expires_at) < new Date() || tokenRecord.status === 'expired';
  const isExhausted = tokenRecord.download_count >= tokenRecord.max_downloads || tokenRecord.status === 'revoked';

  const rawKey = deliverable.raw_file_key || deliverable.master_file_key || '';
  const rawFileName = rawKey.split('_').slice(2).join('_') || rawKey.split('/').pop() || 'master_assets.zip';

  return (
    <DownloadClient
      token={token}
      deliverable={{
        id: deliverable.id,
        title: deliverable.title,
        amountCents: deliverable.amount_cents,
        rawFileName,
        shareSlug: deliverable.share_slug,
      }}
      tokenDetails={{
        clientEmail: tokenRecord.client_email,
        downloadCount: tokenRecord.download_count,
        maxDownloads: tokenRecord.max_downloads,
        expiresAt: tokenRecord.expires_at,
        isExpired,
        isExhausted,
      }}
    />
  );
}

function renderErrorScreen(title: string, message: string) {
  return (
    <main className="min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-md glass-card rounded-2xl p-8 border border-rose-500/30 text-center space-y-4 shadow-2xl">
        <div className="w-14 h-14 rounded-2xl bg-rose-500/10 text-rose-400 border border-rose-500/20 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-7 h-7" />
        </div>
        <div className="space-y-1">
          <h1 className="text-xl font-bold text-white">{title}</h1>
          <p className="text-xs text-gray-300">{message}</p>
        </div>
        <Link
          href="/"
          className="inline-block px-5 py-2.5 rounded-xl bg-gray-800 text-xs font-semibold text-white hover:bg-gray-700 transition-colors"
        >
          Return Home
        </Link>
      </div>
    </main>
  );
}
