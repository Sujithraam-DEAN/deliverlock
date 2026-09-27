import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import DashboardClient from './DashboardClient';
import { Deliverable } from '@/lib/supabase/types';

export default async function DashboardPage() {
  const supabase = await createClient();
  const { data: { session } } = await supabase.auth.getSession();

  if (!session) {
    redirect('/login');
  }

  const adminSupabase = createAdminClient();

  // 1. Verify or fetch profile row from Supabase
  let { data: profile } = await adminSupabase
    .from('profiles')
    .select('*')
    .or(`id.eq.${session.user.id},auth_user_id.eq.${session.user.id}`)
    .limit(1)
    .maybeSingle();

  // 2. If profile is missing upon visiting dashboard, provision it immediately
  if (!profile) {
    const { data: newProfile, error: profileErr } = await adminSupabase
      .from('profiles')
      .upsert({
        id: session.user.id,
        auth_user_id: session.user.id,
        email: session.user.email || '',
        full_name: session.user.user_metadata?.full_name || null,
        razorpay_account_verified: false,
      })
      .select('*')
      .single();

    if (!profileErr && newProfile) {
      profile = newProfile;
    }
  }

  const profileId = profile?.id || session.user.id;

  // 3. Fetch initial deliverables for freelancer
  const { data: deliverables } = await adminSupabase
    .from('deliverables')
    .select('*')
    .or(`user_id.eq.${profileId},user_id.eq.${session.user.id}`)
    .order('created_at', { ascending: false });

  return (
    <DashboardClient
      userEmail={session.user.email || ''}
      userId={profileId}
      profileCreated={!!profile}
      initialDeliverables={(deliverables || []) as Deliverable[]}
    />
  );
}
