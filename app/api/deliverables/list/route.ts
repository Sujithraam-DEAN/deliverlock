import { NextResponse } from 'next/server';
import { getAuthenticatedOrBypassUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { isSupabaseAvailable } from '@/lib/supabase/health';
import { getLocalDeliverablesByUser, LocalDeliverable } from '@/lib/localStore';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { id: userId } = await getAuthenticatedOrBypassUser();
    let deliverables: LocalDeliverable[] = [];

    if (await isSupabaseAvailable()) {
      try {
        const adminSupabase = createAdminClient();
        const { data: profile, error: profileErr } = await adminSupabase
          .from('profiles')
          .select('id')
          .or(`id.eq.${userId},auth_user_id.eq.${userId}`)
          .limit(1)
          .maybeSingle();

        if (!profileErr) {
          const profileId = profile?.id || userId;
          const { data, error } = await adminSupabase
            .from('deliverables')
            .select('*')
            .or(`user_id.eq.${profileId},user_id.eq.${userId}`)
            .order('created_at', { ascending: false });

          if (!error && data) {
            deliverables = data as LocalDeliverable[];
          }
        }
      } catch (dbErr) {
        console.warn('Database query failed in deliverables list, using local store:', dbErr);
      }
    }

    // Merge with local store items
    const localItems = getLocalDeliverablesByUser(userId);
    for (const item of localItems) {
      if (!deliverables.some((d) => d.id === item.id || d.share_slug === item.share_slug)) {
        deliverables.push(item);
      }
    }

    return NextResponse.json({ deliverables });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Internal Server Error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
