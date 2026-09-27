import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

export async function POST(request: Request) {
  try {
    const { email } = await request.json();

    if (!email || !email.includes('@')) {
      return NextResponse.json({ error: 'Valid email is required' }, { status: 400 });
    }

    const supabaseAdmin = createAdminClient();

    // 1. Ensure user exists or create user via admin
    const { data: userList } = await supabaseAdmin.auth.admin.listUsers();
    let targetUser = userList?.users?.find((u) => u.email?.toLowerCase() === email.toLowerCase());

    if (!targetUser) {
      const { data: newUser, error: createError } = await supabaseAdmin.auth.admin.createUser({
        email: email.trim(),
        email_confirm: true,
      });

      if (createError) {
        return NextResponse.json({ error: createError.message }, { status: 500 });
      }
      targetUser = newUser.user;
    }

    // 2. Ensure profile row exists
    if (targetUser) {
      await supabaseAdmin.from('profiles').upsert({
        id: targetUser.id,
        auth_user_id: targetUser.id,
        email: targetUser.email || email,
      });
    }

    // 3. Generate direct OTP token bypassing SMTP rate limits
    const origin = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
    const { data: linkData, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
      type: 'magiclink',
      email: email.trim(),
      options: {
        redirectTo: `${origin}/dashboard`,
      },
    });

    if (linkError || !linkData?.properties) {
      return NextResponse.json({ error: linkError?.message || 'Failed to generate sign-in link' }, { status: 500 });
    }

    const otp = linkData.properties.email_otp;
    const actionLink = linkData.properties.action_link;

    return NextResponse.json({
      success: true,
      otp,
      actionLink,
      message: 'Direct sign-in credentials generated successfully.',
    });
  } catch (error: unknown) {
    console.error('Dev login error:', error);
    const message = error instanceof Error ? error.message : 'Internal Server Error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
