import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const token_hash = searchParams.get('token_hash');
  const type = searchParams.get('type') as any;
  const next = searchParams.get('next') ?? '/dashboard';

  const supabase = await createClient();

  let user = null;

  // 1. Support PKCE code exchange
  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error && data.user) {
      user = data.user;
    }
  }

  // 2. Support token_hash OTP verification
  if (!user && token_hash && type) {
    const { data, error } = await supabase.auth.verifyOtp({ token_hash, type });
    if (!error && data.user) {
      user = data.user;
    }
  }

  if (user) {
    // Ensure profile row exists or is upserted using admin privileges
    const adminSupabase = createAdminClient();
    await adminSupabase.from('profiles').upsert({
      id: user.id,
      auth_user_id: user.id,
      email: user.email || '',
      full_name: user.user_metadata?.full_name || null,
      razorpay_account_verified: false,
    });

    return NextResponse.redirect(`${origin}${next}`);
  }

  // Fallback to dashboard (browser will preserve any #access_token hash fragment)
  return NextResponse.redirect(`${origin}${next}`);
}
