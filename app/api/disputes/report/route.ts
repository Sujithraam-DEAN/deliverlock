import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { checkRateLimit } from '@/lib/rate-limit';

export async function POST(request: Request) {
  try {
    const ip = request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'dispute-client';
    const rateCheck = checkRateLimit(`dispute:${ip}`, 5, 60 * 60 * 1000); // 5 disputes per hour
    if (!rateCheck.success) {
      return NextResponse.json({ error: 'Too many requests. Please try again later.' }, { status: 429 });
    }

    const body = await request.json();
    const { token, reason } = body;

    if (!token || typeof token !== 'string') {
      return NextResponse.json({ error: 'Valid claim token is required' }, { status: 400 });
    }

    if (!reason || typeof reason !== 'string' || reason.trim().length < 5) {
      return NextResponse.json({ error: 'A detailed reason (at least 5 characters) is required' }, { status: 400 });
    }

    const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');
    const supabase = createAdminClient();

    // 1. Fetch token
    const { data: tokenRecord, error: tokenError } = await supabase
      .from('download_tokens')
      .select('*')
      .eq('token_hash', tokenHash)
      .single();

    if (tokenError || !tokenRecord) {
      return NextResponse.json({ error: 'Invalid or unrecognized claim token' }, { status: 404 });
    }

    // 2. Fetch Deliverable and associated Payment
    const { data: deliverable, error: delError } = await supabase
      .from('deliverables')
      .select('id, title, status, user_id')
      .eq('id', tokenRecord.deliverable_id)
      .single();

    if (delError || !deliverable) {
      return NextResponse.json({ error: 'Deliverable not found' }, { status: 404 });
    }

    const { data: payment } = await supabase
      .from('payments')
      .select('*')
      .eq('deliverable_id', deliverable.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .single();

    // 3. Check Payout Protection Window
    if (payment?.payout_eligible_at) {
      const eligibleAt = new Date(payment.payout_eligible_at);
      if (new Date() > eligibleAt) {
        return NextResponse.json(
          { error: 'The 7-day dispute window for this deliverable has expired.' },
          { status: 400 }
        );
      }
    }

    // 4. Create dispute record
    const { data: dispute, error: disputeError } = await supabase
      .from('disputes')
      .insert({
        deliverable_id: deliverable.id,
        reason: reason.trim(),
        resolved: false,
      })
      .select()
      .single();

    if (disputeError) {
      console.error('[Dispute] Failed to insert dispute row:', disputeError);
      return NextResponse.json({ error: 'Failed to record dispute.' }, { status: 500 });
    }

    // 5. Update Deliverable status to 'disputed'
    await supabase
      .from('deliverables')
      .update({ status: 'disputed' })
      .eq('id', deliverable.id);

    // Note: Per requirement B, download token is NOT revoked.

    // 6. Notify platform owner via email_outbox / admin notification
    const adminEmail = process.env.ADMIN_EMAIL || 'admin@deliverlock.com';
    await supabase.from('email_outbox').insert({
      recipient_email: adminEmail,
      template_type: 'admin_dispute_notification',
      payload: {
        disputeId: dispute.id,
        deliverableId: deliverable.id,
        deliverableTitle: deliverable.title,
        reason: reason.trim(),
        clientEmail: tokenRecord.client_email,
        createdAt: new Date().toISOString(),
      },
      status: 'pending',
      retry_count: 0,
    });

    console.warn(`[Dispute Created] Deliverable ${deliverable.id} disputed: "${reason.trim()}". Admin notified.`);

    return NextResponse.json({
      success: true,
      message: 'Your dispute has been recorded and the platform administrator has been notified.',
      disputeId: dispute.id,
    });
  } catch (error: unknown) {
    console.error('Dispute filing error:', error);
    const message = error instanceof Error ? error.message : 'Internal Server Error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
