import crypto from 'crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { processOutboxEmails } from '@/lib/email';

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
  const supabase = createAdminClient();

  // 1. Fetch deliverable
  const { data: deliverable, error: delError } = await supabase
    .from('deliverables')
    .select('*')
    .eq('id', deliverableId)
    .single();

  if (delError || !deliverable) {
    return { success: false, message: 'Deliverable not found' };
  }

  // 2. Check if already fulfilled
  if (deliverable.status === 'paid') {
    return { success: true, message: 'Deliverable is already fulfilled', alreadyFulfilled: true };
  }

  const payerEmail = (clientEmail || deliverable.client_email || 'client@example.com').trim();

  // 3. Platform fee calculation: 5% platform fee
  const platformFeeCents = Math.round(deliverable.amount_cents * 0.05);
  const payoutAmountCents = deliverable.amount_cents - platformFeeCents;

  // 4. Generate cryptographically secure ephemeral claim token (64-char hex)
  const rawClaimToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawClaimToken).digest('hex');
  const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(); // 48 hours

  // A. Update deliverable status to 'paid'
  await supabase
    .from('deliverables')
    .update({ status: 'paid' })
    .eq('id', deliverable.id);

  // B. Insert or update payments row (Payout hold window: 7 days after capture)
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

  // C. Insert download_tokens row (only store SHA-256 hash, max 3 downloads, 48h expiry)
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
  const claimUrl = `${origin}/download/${rawClaimToken}`;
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

  // F. Process email dispatch directly to guarantee delivery in serverless environment
  try {
    await processOutboxEmails();
  } catch (emailErr) {
    console.warn('[Fulfill Engine] Email worker dispatch notice:', emailErr);
  }

  return {
    success: true,
    message: 'Payment captured and deliverable fulfilled',
    claimUrl,
  };
}
