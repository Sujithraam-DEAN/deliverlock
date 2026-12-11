import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { isSupabaseAvailable } from '@/lib/supabase/health';
import { fulfillDeliverable } from '@/lib/payments/fulfill';
import { processOutboxEmails } from '@/lib/email';
import { getLocalDeliverableById, getLocalDownloadTokenByDeliverableId } from '@/lib/localStore';

export const dynamic = 'force-dynamic';

/**
 * Payment verification and polling endpoint.
 * Combines read-only polling with server-to-server Razorpay API verification fallback
 * if webhook delivery is delayed or tunnel connectivity drops.
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { deliverableId, paymentId } = body;

    if (!deliverableId) {
      return NextResponse.json({ error: 'deliverableId is required' }, { status: 400 });
    }

    let deliverable: any = null;
    const supabaseOnline = await isSupabaseAvailable();

    if (supabaseOnline) {
      try {
        const supabase = createAdminClient();
        const { data, error } = await supabase
          .from('deliverables')
          .select('id, title, status, amount_cents, client_email')
          .eq('id', deliverableId)
          .maybeSingle();

        if (!error && data) {
          deliverable = data;
        }
      } catch (err) {
        console.warn('Database check failed in payment verification:', err);
      }
    }

    if (!deliverable) {
      deliverable = getLocalDeliverableById(deliverableId);
    }

    if (!deliverable) {
      return NextResponse.json({ error: 'Deliverable not found' }, { status: 404 });
    }

    const origin = request.headers.get('origin') || process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';

    // 2. If already fulfilled, return verified status immediately with direct claimUrl
    if (deliverable.status === 'paid') {
      try {
        await processOutboxEmails();
      } catch {}

      // Retrieve claimUrl from localStore first
      const localToken = getLocalDownloadTokenByDeliverableId(deliverable.id);
      let claimUrl: string | undefined = localToken?.claim_url || (localToken ? `${origin}/download/${localToken.raw_token}` : undefined);

      if (!claimUrl && supabaseOnline) {
        try {
          const supabase = createAdminClient();
          const { data: outboxRows } = await supabase
            .from('email_outbox')
            .select('payload')
            .order('created_at', { ascending: false })
            .limit(10);
          const match = outboxRows?.find((r) => {
            const p = r.payload as Record<string, any> | null;
            return p?.deliverableId === deliverable.id;
          });
          if (match?.payload && typeof match.payload === 'object' && !Array.isArray(match.payload)) {
            const p = match.payload as Record<string, any>;
            if (p.claimUrl) claimUrl = p.claimUrl;
          }
        } catch {}
      }

      return NextResponse.json({
        deliverableId: deliverable.id,
        status: deliverable.status,
        isPaid: true,
        claimUrl,
        message: 'Payment confirmed and deliverable unlocked.',
      });
    }

    // 3. Fallback: If paymentId provided and deliverable not yet marked paid, verify directly with Razorpay API
    if (paymentId && typeof paymentId === 'string' && paymentId.startsWith('pay_')) {
      const keyId = process.env.RAZORPAY_KEY_ID;
      const keySecret = process.env.RAZORPAY_KEY_SECRET;

      if (keyId && keySecret) {
        try {
          const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
          const rzpRes = await fetch(`https://api.razorpay.com/v1/payments/${paymentId}`, {
            headers: {
              Authorization: `Basic ${auth}`,
            },
          });

          if (rzpRes.ok) {
            const payment = await rzpRes.json();
            // Verify payment is captured and corresponds to this deliverable or amount
            if (payment.status === 'captured') {
              // SECURITY: Always verify amount against server-side deliverable record
              if (payment.amount !== deliverable.amount_cents) {
                console.error('[Payments Verify] Amount mismatch!', { deliverable: deliverable.amount_cents, payment: payment.amount });
                return NextResponse.json({ error: 'Payment amount mismatch. Access denied.' }, { status: 403 });
              }

              const fulfillRes = await fulfillDeliverable({
                deliverableId: deliverable.id,
                paymentId: payment.id,
                clientEmail: payment.email || deliverable.client_email,
                origin,
              });

              return NextResponse.json({
                deliverableId: deliverable.id,
                status: 'paid',
                isPaid: true,
                claimUrl: fulfillRes.claimUrl,
                message: 'Payment verified directly with bank ledger and fulfilled.',
              });
            }
          }
        } catch (rzpErr) {
          console.warn('[Payments Verify] Razorpay API verification check error:', rzpErr);
        }
      }
    }

    return NextResponse.json({
      deliverableId: deliverable.id,
      status: deliverable.status,
      isPaid: false,
      message: 'Payment verification pending webhook processing.',
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Internal Server Error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
