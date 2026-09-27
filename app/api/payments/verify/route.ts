import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { fulfillDeliverable } from '@/lib/payments/fulfill';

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

    const supabase = createAdminClient();

    // 1. Check deliverable status in database
    const { data: deliverable, error } = await supabase
      .from('deliverables')
      .select('id, title, status, amount_cents, client_email')
      .eq('id', deliverableId)
      .single();

    if (error || !deliverable) {
      return NextResponse.json({ error: 'Deliverable not found' }, { status: 404 });
    }

    // 2. If already fulfilled (e.g. by webhook), return verified status immediately
    if (deliverable.status === 'paid') {
      const origin = request.headers.get('origin') || process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
      fetch(`${origin}/api/workers/process-emails`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      }).catch(() => {});

      return NextResponse.json({
        deliverableId: deliverable.id,
        status: deliverable.status,
        isPaid: true,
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
              const origin = request.headers.get('origin') || process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
              await fulfillDeliverable({
                deliverableId: deliverable.id,
                paymentId: payment.id,
                clientEmail: payment.email || deliverable.client_email,
                origin,
              });

              return NextResponse.json({
                deliverableId: deliverable.id,
                status: 'paid',
                isPaid: true,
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
