import { cache } from 'react';
import { notFound } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/admin';
import { isSupabaseAvailable } from '@/lib/supabase/health';
import { getPresignedPreviewUrl } from '@/lib/r2';
import PaywallClient from './PaywallClient';
import { headers } from 'next/headers';
import { checkRateLimit } from '@/lib/rate-limit';
import type { Metadata } from 'next';
import { getLocalDeliverableBySlug } from '@/lib/localStore';

interface PaywallPageProps {
  params: Promise<{ slug: string }>;
}

const getDeliverableBySlug = cache(async (slug: string): Promise<any | null> => {
  if (await isSupabaseAvailable()) {
    try {
      const supabase = createAdminClient();
      const { data, error } = await supabase
        .from('deliverables')
        .select('*, profiles(email, full_name)')
        .eq('share_slug', slug)
        .maybeSingle();

      if (!error && data) {
        return data;
      }
    } catch (dbErr) {
      console.warn('Database query for paywall slug failed:', dbErr);
    }
  }

  return getLocalDeliverableBySlug(slug);
});

export async function generateMetadata({ params }: PaywallPageProps): Promise<Metadata> {
  const { slug } = await params;
  if (!slug) return { title: 'Deliverable Paywall — DeliverLock' };

  const deliverable = await getDeliverableBySlug(slug);
  const title = deliverable?.title;

  return {
    title: title ? `${title} — Secure Paywall | DeliverLock` : 'Deliverable Paywall — DeliverLock',
    description: title ? `Secure payment & download access for "${title}"` : 'Payment-gated professional deliverables.',
  };
}

export default async function PaywallPage({ params }: PaywallPageProps) {
  const { slug } = await params;

  if (!slug) {
    notFound();
  }

  // Rate limit public paywall views (60 req/min per IP)
  const headerList = await headers();
  const ip = headerList.get('x-forwarded-for') || headerList.get('x-real-ip') || 'public-paywall';
  const rateCheck = checkRateLimit(`paywall:${ip}`, 60, 60 * 1000);
  if (!rateCheck.success) {
    return (
      <main className="min-h-screen flex items-center justify-center p-4">
        <div className="glass-card p-6 rounded-2xl border border-rose-500/30 text-center space-y-2">
          <h2 className="text-lg font-bold text-white">Too Many Requests</h2>
          <p className="text-xs text-gray-400">Please wait a moment before reloading this deliverable paywall.</p>
        </div>
      </main>
    );
  }

  const deliverable = await getDeliverableBySlug(slug);

  if (!deliverable) {
    notFound();
  }

  // 2. Extract Freelancer profile info
  const profile = deliverable.profiles as { email?: string; full_name?: string | null } | null;
  const freelancerName = profile?.full_name || profile?.email?.split('@')[0] || 'Verified Freelancer';
  const freelancerEmail = profile?.email || 'freelancer@deliverlock.com';

  // 3. Generate presigned URL for preview file if exists
  let previewUrl: string | null = null;
  if (deliverable.preview_file_key) {
    try {
      previewUrl = await getPresignedPreviewUrl(deliverable.preview_file_key);
    } catch (err) {
      console.error('Failed to generate preview URL:', err);
    }
  }

  // Extract friendly raw filename for display (hide raw S3 paths)
  const rawKey = deliverable.raw_file_key || deliverable.master_file_key || '';
  const rawFileName = rawKey.split('_').slice(2).join('_') || rawKey.split('/').pop() || 'master_assets.zip';

  return (
    <PaywallClient
      deliverable={{
        id: deliverable.id,
        title: deliverable.title,
        amountCents: deliverable.amount_cents,
        currency: deliverable.currency || 'INR',
        status: deliverable.status,
        shareSlug: deliverable.share_slug,
        rawFileName,
        previewFileKey: deliverable.preview_file_key,
        previewUrl,
        createdAt: deliverable.created_at,
        clientEmail: deliverable.client_email,
      }}
      freelancer={{
        name: freelancerName,
        email: freelancerEmail,
      }}
    />
  );
}
