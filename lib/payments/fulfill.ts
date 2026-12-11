import crypto from 'crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { isSupabaseAvailable } from '@/lib/supabase/health';
import { processOutboxEmails } from '@/lib/email';
import {
  getLocalDeliverableById,
  updateLocalDeliverable,
  saveLocalDownloadToken,
  LocalDownloadToken
} from '@/lib/localStore';

export interface FulfillResult {
  success: boolean;
  message: string;
  alreadyFulfilled?: boolean;
  claimUrl?: string;
}

/**
 * Shared fulfillment engine for DeliverLock.
 * Called either by the verified Razorpay webhook or direct Razorpay API verification.
 * Completely idempotent: if already paid, skips duplication safely.
 */
export async function fulfillDeliverable({
  deliverableId,
  paymentId,
  clientEmail,
  origin = 'http://localhost:3000',
  eventId,
}: {
  deliverableId: string;
  paymentId: string;
  clientEmail?: string;
  origin?: string;
  eventId?: string;
}): Promise<FulfillResult> {
  let deliverable: any = null;
  const supabaseOnline = await isSupabaseAvailable();

  // 1. Fetch deliverable from Supabase or resilient local store
  if (supabaseOnline) {
    try {
      const supabase = createAdminClient();
      const { data, error: delError } = await supabase
        .from('deliverables')
        .select('*')
        .eq('id', deliverableId)
        .maybeSingle();

      if (!delError && data) {
        deliverable = data;
      }
    } catch (err) {
      console.warn('Database error fetching deliverable for fulfillment:', err);
    }
  }

  if (!deliverable) {
    deliverable = getLocalDeliverableById(deliverableId);
  }

  if (!deliverable) {
    return { success: false, message: 'Deliverable not found' };
  }

  // 2. Check if already fulfilled
  if (deliverable.status === 'paid') {
    const { getLocalDownloadTokenByDeliverableId } = await import('@/lib/localStore');
    const existingToken = getLocalDownloadTokenByDeliverableId(deliverable.id);
    const claimUrl = existingToken?.claim_url || (existingToken ? `${origin}/download/${existingToken.raw_token}` : undefined);
    return { success: true, message: 'Deliverable is already fulfilled', alreadyFulfilled: true, claimUrl };
  }

  const payerEmail = (clientEmail || deliverable.client_email || 'client@example.com').trim();

  // 3. Platform fee calculation: 5% platform fee
  const platformFeeCents = Math.round(deliverable.amount_cents * 0.05);
  const payoutAmountCents = deliverable.amount_cents - platformFeeCents;

  // 4. Generate cryptographically secure ephemeral claim token (64-char hex)
  const rawClaimToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawClaimToken).digest('hex');
  const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(); // 48 hours
  const claimUrl = `${origin}/download/${rawClaimToken}`;

  // Always persist state to localStore
  updateLocalDeliverable(deliverable.id, { status: 'paid' });
  const localTokenRecord: LocalDownloadToken = {
    id: crypto.randomUUID(),
    deliverable_id: deliverable.id,
    client_email: payerEmail,
    token_hash: tokenHash,
    raw_token: rawClaimToken,
    claim_url: claimUrl,
    download_count: 0,
    max_downloads: 3,
    status: 'active',
    expires_at: expiresAt,
    created_at: new Date().toISOString(),
  };
  saveLocalDownloadToken(localTokenRecord);

  // Attempt database sync if Supabase is connected
  if (!supabaseOnline) {
    return {
      success: true,
      message: 'Payment fulfilled and unlock token generated in local store.',
      claimUrl,
    };
  }
  try {
    const supabase = createAdminClient();

    // A. Update deliverable status to 'paid'
    await supabase
      .from('deliverables')
      .update({ status: 'paid' })
      .eq('id', deliverable.id);

    // B. Insert or update payments row
    const payoutEligibleAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const basePaymentPayload: Record<string, unknown> = {
      deliverable_id: deliverable.id,
      razorpay_payment_id: paymentId,
      client_email: payerEmail,
      amount_cents: deliverable.amount_cents,
      status: 'captured',
      payout_status: 'pending',
      payout_eligible_at: payoutEligibleAt,
    };

    const { error: pError } = await supabase.from('payments').insert({
      ...basePaymentPayload,
      platform_fee_cents: platformFeeCents,
      payout_amount_cents: payoutAmountCents,
    } as any);

    if (pError) {
      await supabase.from('payments').insert(basePaymentPayload as any);
    }

    // C. Insert download_tokens row
    await supabase.from('download_tokens').insert({
      deliverable_id: deliverable.id,
      client_email: payerEmail,
      token_hash: tokenHash,
      download_count: 0,
      max_downloads: 3,
      status: 'active',
      expires_at: expiresAt,
    });

    // D. Insert pending row into email_outbox
    await supabase.from('email_outbox').insert({
      recipient_email: payerEmail,
      template_type: 'deliverable_claim_token',
      payload: {
        deliverableId: deliverable.id,
        deliverableTitle: deliverable.title,
        claimToken: rawClaimToken,
        claimUrl,
        amountCents: deliverable.amount_cents,
        amountInr: (deliverable.amount_cents / 100).toFixed(2),
        expiresAt,
      },
      status: 'pending',
      retry_count: 0,
    });

    // E. Record processed webhook event if provided
    if (eventId) {
      await supabase.from('processed_webhook_events').insert({
        event_id: eventId,
        event_type: 'payment.captured',
        processed_at: new Date().toISOString(),
      });
    }

    // F. Process email dispatch
    await processOutboxEmails();
  } catch (syncErr) {
    console.warn('[Fulfill Engine] Supabase database sync note:', syncErr);
  }

  return {
    success: true,
    message: 'Payment captured and deliverable fulfilled',
    claimUrl,
  };
}
