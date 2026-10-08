import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { generateShareSlug } from '@/lib/slug';
import { checkRateLimit } from '@/lib/rate-limit';

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    let userId = user?.id;

    if (!userId) {
      const { data: { session } } = await supabase.auth.getSession();
      userId = session?.user?.id;
    }

    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized. Please sign in again.' }, { status: 401 });
    }

    // Abuse prevention: Rate limit deliverable creation per user (15 per hour)
    const rateCheck = checkRateLimit(`create_deliverable:${userId}`, 15, 60 * 60 * 1000);
    if (!rateCheck.success) {
      return NextResponse.json({ error: 'Rate limit exceeded. You can only create up to 15 deliverables per hour.' }, { status: 429 });
    }

    const body = await request.json();
    const { title, amountInr, clientEmail, previewFileKey, masterFileKey } = body;

    if (!title || !amountInr || !masterFileKey) {
      return NextResponse.json(
        { error: 'Title, amount (INR), and raw master file are required.' },
        { status: 400 }
      );
    }

    const parsedAmount = parseFloat(amountInr);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      return NextResponse.json(
        { error: 'Amount must be a valid positive number.' },
        { status: 400 }
      );
    }

    // Convert amount INR to cents (1 INR = 100 paise/cents)
    const amountCents = Math.round(parsedAmount * 100);

    // Generate unique share slug
    const shareSlug = generateShareSlug();

    // Use admin client for database operations to ensure permissions
    const adminSupabase = createAdminClient();

    // Ensure profiles row exists and resolve profiles.id (required by deliverables_user_id_fkey)
    let { data: profile } = await adminSupabase
      .from('profiles')
      .select('id, auth_user_id, email')
      .or(`id.eq.${userId},auth_user_id.eq.${userId}`)
      .limit(1)
      .maybeSingle();

    if (!profile) {
      const email = user?.email || '';
      const { data: newProfile, error: profileErr } = await adminSupabase
        .from('profiles')
        .upsert({
          id: userId,
          auth_user_id: userId,
          email,
          full_name: user?.user_metadata?.full_name || null,
          razorpay_account_verified: false,
        })
        .select('id, auth_user_id, email')
        .single();

      if (profileErr) {
        console.error('Error auto-creating profile in deliverable route:', profileErr);
      } else {
        profile = newProfile;
      }
    }

    const profileId = profile?.id || userId;

    // Map payload to database schema using profiles.id for user_id
    const basePayload: Record<string, unknown> = {
      user_id: profileId,
      title,
      amount_cents: amountCents,
      currency: 'INR',
      share_slug: shareSlug,
      preview_file_key: previewFileKey || null,
      raw_file_key: masterFileKey,
      status: 'ready',
    };
    let deliverable = null;
    let insertError = null;

    if (clientEmail && clientEmail.trim()) {
      const res = await adminSupabase
        .from('deliverables')
        .insert({
          ...basePayload,
          client_email: clientEmail.trim(),
        } as any)
        .select()
        .single();

      if (res.error && res.error.message.includes('client_email')) {
        // Fallback without client_email if column is not yet present on table
        const fallback = await adminSupabase
          .from('deliverables')
          .insert(basePayload as any)
          .select()
          .single();
        deliverable = fallback.data;
        insertError = fallback.error;
      } else {
        deliverable = res.data;
        insertError = res.error;
      }
    } else {
      const res = await adminSupabase
        .from('deliverables')
        .insert(basePayload as any)
        .select()
        .single();
      deliverable = res.data;
      insertError = res.error;
    }

    if (insertError) {
      console.error('Database insert error:', insertError);
      return NextResponse.json({ error: insertError.message }, { status: 500 });
    }

    const origin = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
    const shareUrl = `${origin}/d/${shareSlug}`;

    return NextResponse.json({
      deliverable,
      shareSlug,
      shareUrl,
    });
  } catch (error: unknown) {
    console.error('Deliverable creation error:', error);
    const message = error instanceof Error ? error.message : 'Internal Server Error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
