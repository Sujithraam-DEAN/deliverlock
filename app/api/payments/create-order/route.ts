import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { isSupabaseAvailable } from '@/lib/supabase/health';
import Razorpay from 'razorpay';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { deliverableId, clientEmail } = body;

    if (!deliverableId) {
      return NextResponse.json({ error: 'deliverableId is required' }, { status: 400 });
    }

    if (!clientEmail || !clientEmail.includes('@')) {
      return NextResponse.json({ error: 'A valid client email is required to receive download access.' }, { status: 400 });
    }

    let deliverable: any = null;
    if (await isSupabaseAvailable()) {
      try {
        const supabase = createAdminClient();
        const { data, error } = await supabase
          .from('deliverables')
          .select('*')
          .eq('id', deliverableId)
          .maybeSingle();
        if (!error && data) {
          deliverable = data;
        }
      } catch (dbErr) {
        console.warn('Database error fetching deliverable for order creation:', dbErr);
      }
    }

    if (!deliverable) {
      const { getLocalDeliverableById } = await import('@/lib/localStore');
      deliverable = getLocalDeliverableById(deliverableId);
    }

    if (!deliverable) {
      return NextResponse.json({ error: 'Deliverable not found' }, { status: 404 });
    }

    if (deliverable.status === 'paid') {
      return NextResponse.json(
        { error: 'This deliverable has already been paid for and unlocked.' },
        { status: 400 }
      );
    }

    const amountInPaise = deliverable.amount_cents;
    const razorpayKeyId = process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || '';
    const razorpaySecret = process.env.RAZORPAY_KEY_SECRET || '';

    const isPlaceholderKey =
      !razorpayKeyId ||
      razorpayKeyId.includes('placeholder') ||
      !razorpaySecret ||
      razorpaySecret.includes('placeholder');

    if (isPlaceholderKey) {
      // Test / Simulation Mode: Provide simulated order for seamless testing without live KYC
      const mockOrderId = `order_sim_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      return NextResponse.json({
        orderId: mockOrderId,
        amount: amountInPaise,
        currency: 'INR',
        keyId: 'rzp_test_simulated',
        isSimulation: true,
        deliverable: {
          id: deliverable.id,
          title: deliverable.title,
          amount_cents: deliverable.amount_cents,
        },
      });
    }

    // Initialize real Razorpay instance
    const razorpay = new Razorpay({
      key_id: razorpayKeyId,
      key_secret: razorpaySecret,
    });

    const receipt = `rcpt_${deliverable.id.substring(0, 8)}_${Date.now()}`;
    const options = {
      amount: amountInPaise, // amount in the smallest currency unit (paise)
      currency: 'INR',
      receipt,
      notes: {
        deliverable_id: deliverable.id,
        client_email: clientEmail.trim(),
        title: deliverable.title,
      },
    };

    const order = await razorpay.orders.create(options);

    return NextResponse.json({
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId: razorpayKeyId,
      isSimulation: false,
      deliverable: {
        id: deliverable.id,
        title: deliverable.title,
        amount_cents: deliverable.amount_cents,
      },
    });
  } catch (error: unknown) {
    console.error('Create order error:', error);
    const message = error instanceof Error ? error.message : 'Failed to create payment order';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
