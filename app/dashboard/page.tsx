import { getAuthenticatedOrBypassUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { isSupabaseAvailable } from '@/lib/supabase/health';
import DashboardClient from './DashboardClient';
import { Deliverable } from '@/lib/supabase/types';
import { DEFAULT_USER, getLocalDeliverablesByUser, LocalDeliverable } from '@/lib/localStore';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const sessionUser = await getAuthenticatedOrBypassUser();
  const profileId = sessionUser.id;
  let deliverables: LocalDeliverable[] = [];

  // Try fetching from Supabase database only when reachable
  if (await isSupabaseAvailable()) {
    try {
      const adminSupabase = createAdminClient();
      const { data, error } = await adminSupabase
        .from('deliverables')
        .select('*')
        .or(`user_id.eq.${profileId},user_id.eq.${sessionUser.id}`)
        .order('created_at', { ascending: false });

      if (!error && data) {
        deliverables = data as LocalDeliverable[];
      }
    } catch (dbErr) {
      console.warn('Database query fallback to local store:', dbErr);
    }
  }

  // Merge any local store items that might not be in Supabase
  const localItems = getLocalDeliverablesByUser(profileId);
  for (const item of localItems) {
    if (!deliverables.some((d) => d.id === item.id || d.share_slug === item.share_slug)) {
      deliverables.push(item);
    }
  }

  return (
    <DashboardClient
      userEmail={sessionUser.email || DEFAULT_USER.email}
      userId={profileId}
      profileCreated={true}
      initialDeliverables={deliverables as unknown as Deliverable[]}
    />
  );
}
