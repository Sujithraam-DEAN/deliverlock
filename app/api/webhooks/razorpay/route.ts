import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { isSupabaseAvailable } from '@/lib/supabase/health';
import { checkRateLimit } from '@/lib/rate-limit';
import { fulfillDeliverable } from '@/lib/payments/fulfill';

export async function POST(request: Request) {
  try {
    // 0. Rate limiting for webhook endpoint (120 req/min)
    const ip = request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'webhook-client';
    const rateCheck = checkRateLimit(`webhook:${ip}`, 120, 60 * 1000);
    if (!rateCheck.success) {
      return NextResponse.json({ error: 'Too Many Requests' }, { status: 429 });
    }

    // 1. Read raw body and verify webhook signature BEFORE anything else
    const rawBody = await request.text();
    const signature = request.headers.get('x-razorpay-signature');
    const testSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    const liveSecret = process.env.RAZORPAY_LIVE_WEBHOOK_SECRET;
    const allowedSecrets = [testSecret, liveSecret].filter(Boolean) as string[];

    if (allowedSecrets.length === 0) {
      console.error('[Razorpay Webhook] RAZORPAY_WEBHOOK_SECRET is not configured in .env.local');
      return NextResponse.json({ error: 'Webhook secret not configured' }, { status: 500 });
    }

    if (!signature) {
      return NextResponse.json({ error: 'Missing x-razorpay-signature header' }, { status: 400 });
    }

    const isValidSignature = allowedSecrets.some((sec) => {
      const expected = crypto.createHmac('sha256', sec).update(rawBody).digest('hex');
      return expected === signature;
    });

    if (!isValidSignature) {
      console.warn('[Razorpay Webhook] Invalid signature received.');
      return NextResponse.json({ error: 'Invalid webhook signature' }, { status: 400 });
    }

    // Parse verified payload
    const event = JSON.parse(rawBody);
    const eventId = event.event_id || event.id || `evt_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const eventType = event.event || 'unknown';

    const supabaseOnline = await isSupabaseAvailable();
    const supabase = supabaseOnline ? createAdminClient() : null;

    if (supabase) {
      try {
        const { data: existingEvent } = await supabase
          .from('processed_webhook_events')
          .select('event_id')
          .eq('event_id', eventId)
          .maybeSingle();

        if (existingEvent) {
          return NextResponse.json({ status: 'already_processed', message: 'Event already processed' }, { status: 200 });
        }
      } catch (err) {
        console.warn('Webhook idempotency check skipped due to DB connectivity:', err);
      }
    }

    const origin = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';

    // 3. Handle payment.captured
    if (eventType === 'payment.captured') {
      const paymentEntity = event.payload?.payment?.entity;
      const notes = paymentEntity?.notes || {};
      const deliverableId = notes.deliverable_id;
      const clientEmail = paymentEntity?.email || notes.client_email;

      if (!paymentEntity || paymentEntity.status !== 'captured') {
        console.warn('[Razorpay Webhook] Payment entity not in captured status');
        return NextResponse.json({ status: 'ignored', message: 'Payment status not captured' }, { status: 200 });
      }

      if (!deliverableId) {
        console.warn('[Razorpay Webhook] deliverable_id missing from payment notes');
        if (supabase) {
          try {
            await supabase.from('processed_webhook_events').insert({
              event_id: eventId,
              event_type: eventType,
              processed_at: new Date().toISOString(),
            });
          } catch {}
        }
        return NextResponse.json({ status: 'ignored', message: 'Missing deliverable_id in notes' }, { status: 200 });
      }

      const fulfillRes = await fulfillDeliverable({
        deliverableId,
        paymentId: paymentEntity.id,
        clientEmail,
        origin,
        eventId,
      });

      if (!fulfillRes.success) {
        return NextResponse.json({ error: fulfillRes.message }, { status: 404 });
      }

      return NextResponse.json({ status: 'success', message: fulfillRes.message }, { status: 200 });
    }

    // 4. Handle payment.failed
    if (eventType === 'payment.failed') {
      const paymentEntity = event.payload?.payment?.entity;
      console.warn('[Razorpay Webhook] Payment failed logged:', {
        paymentId: paymentEntity?.id,
        reason: paymentEntity?.error_description || paymentEntity?.error_reason,
      });

      if (supabase) {
        try {
          await supabase.from('processed_webhook_events').insert({
            event_id: eventId,
            event_type: eventType,
            processed_at: new Date().toISOString(),
          });
        } catch {}
      }

      return NextResponse.json({ status: 'logged', message: 'Payment failure logged' }, { status: 200 });
    }

    // 5. Handle refund or dispute events
    const isRefundOrDispute =
      eventType.startsWith('refund.') ||
      eventType.startsWith('payment.refund') ||
      eventType.includes('dispute');

    if (isRefundOrDispute) {
      const paymentEntity = event.payload?.payment?.entity || event.payload?.refund?.entity;
      const notes = paymentEntity?.notes || {};
      let deliverableId = notes.deliverable_id;

      // If deliverable_id not in notes, look up by payment ID
      if (!deliverableId && paymentEntity?.id && supabase) {
        const { data: paymentRow } = await supabase
          .from('payments')
          .select('deliverable_id')
          .eq('razorpay_payment_id', paymentEntity.id)
          .single();
        if (paymentRow) {
          deliverableId = paymentRow.deliverable_id;
        }
      }

      if (deliverableId && supabase) {
        // Set deliverable status to 'disputed'
        await supabase
          .from('deliverables')
          .update({ status: 'disputed' })
          .eq('id', deliverableId);

        // Revoke all active download tokens for this deliverable
        await supabase
          .from('download_tokens')
          .update({ status: 'revoked' })
          .eq('deliverable_id', deliverableId)
          .eq('status', 'active');

        console.warn(`[Razorpay Webhook] Refund/Dispute handled for deliverable ${deliverableId}: tokens revoked, status disputed`);
      }

      if (supabase) {
        try {
          await supabase.from('processed_webhook_events').insert({
            event_id: eventId,
            event_type: eventType,
            processed_at: new Date().toISOString(),
          });
        } catch {}
      }

      return NextResponse.json({ status: 'dispute_handled', message: 'Refund/Dispute processed successfully' }, { status: 200 });
    }

    // Default: record event
    if (supabase) {
      try {
        await supabase.from('processed_webhook_events').insert({
          event_id: eventId,
          event_type: eventType,
          processed_at: new Date().toISOString(),
        });
      } catch {}
    }

    return NextResponse.json({ status: 'acknowledged' }, { status: 200 });
  } catch (error: unknown) {
    console.error('[Razorpay Webhook] Unexpected error:', error);
    const message = error instanceof Error ? error.message : 'Internal Server Error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
