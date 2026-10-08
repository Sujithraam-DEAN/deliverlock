import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

/**
 * Reconciliation endpoint for freelancers & platform admins.
 * Lists recent payment records and compares them against local deliverable values
 * to catch any missed or mismatched records.
 */
export async function GET(request: Request) {
  try {
    const supabase = createAdminClient();

    // Fetch recent payments with deliverable details
    const { data: payments, error } = await supabase
      .from('payments')
      .select(`
        id,
        razorpay_payment_id,
        client_email,
        amount_cents,
        platform_fee_cents,
        payout_amount_cents,
        status,
        payout_status,
        created_at,
        deliverables (
          id,
          title,
          amount_cents,
          status,
          share_slug
        )
      `)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const reconciledList = (payments || []).map((p: any) => {
      const deliverableAmount = p.deliverables?.amount_cents || p.amount_cents;
      const isAmountMatching = deliverableAmount === p.amount_cents;

      return {
        paymentId: p.razorpay_payment_id,
        recordedAmountCents: p.amount_cents,
        recordedAmountInr: (p.amount_cents / 100).toFixed(2),
        deliverableTitle: p.deliverables?.title || 'Unknown',
        deliverableAmountCents: deliverableAmount,
        deliverableAmountInr: (deliverableAmount / 100).toFixed(2),
        isAmountMatching,
        status: p.status,
        payoutStatus: p.payout_status,
        clientEmail: p.client_email,
        createdAt: p.created_at,
      };
    });

    const totalVolumeCents = reconciledList.reduce((acc, curr) => acc + curr.recordedAmountCents, 0);

    return NextResponse.json({
      success: true,
      reconciledCount: reconciledList.length,
      totalVolumeInr: (totalVolumeCents / 100).toFixed(2),
      payments: reconciledList,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Internal Server Error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
