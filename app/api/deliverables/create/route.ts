import { NextResponse } from 'next/server';
import { getAuthenticatedOrBypassUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { isSupabaseAvailable } from '@/lib/supabase/health';
import { generateShareSlug } from '@/lib/slug';
import { saveLocalDeliverable, LocalDeliverable } from '@/lib/localStore';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const { id: userId, email: userEmail } = await getAuthenticatedOrBypassUser();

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

    // Prepare local deliverable record
    const localRecord: LocalDeliverable = {
      id: crypto.randomUUID(),
      user_id: userId,
      title,
      amount_cents: amountCents,
      currency: 'INR',
      client_email: clientEmail ? clientEmail.trim() : null,
      share_slug: shareSlug,
      preview_file_key: previewFileKey || null,
      raw_file_key: masterFileKey,
      status: 'ready',
      created_at: new Date().toISOString(),
      profiles: {
        email: userEmail,
        full_name: 'Freelancer',
      },
    };

    let deliverable: any = null;

    // Attempt Supabase insert only when reachable
    if (await isSupabaseAvailable()) {
      try {
        const adminSupabase = createAdminClient();

        const { data: existingProfile, error: profileErr } = await adminSupabase
          .from('profiles')
          .select('id, auth_user_id, email')
          .or(`id.eq.${userId},auth_user_id.eq.${userId}`)
          .limit(1)
          .maybeSingle();

        let profile = existingProfile;

        if (!profileErr) {
          if (!profile) {
            const { data: newProfile } = await adminSupabase
              .from('profiles')
              .upsert({
                id: userId,
                auth_user_id: userId,
                email: userEmail,
                full_name: 'Freelancer',
                razorpay_account_verified: false,
              })
              .select('id, auth_user_id, email')
              .maybeSingle();
            profile = newProfile;
          }

          const profileId = profile?.id || userId;
          const basePayload = {
            user_id: profileId,
            title,
            amount_cents: amountCents,
            currency: 'INR',
            share_slug: shareSlug,
            preview_file_key: previewFileKey || null,
            raw_file_key: masterFileKey,
            status: 'ready',
          };

          const res = await adminSupabase
            .from('deliverables')
            .insert({
              ...basePayload,
              ...(clientEmail && clientEmail.trim() ? { client_email: clientEmail.trim() } : {}),
            } as any)
            .select()
            .single();

          if (!res.error && res.data) {
            deliverable = res.data;
          }
        }
      } catch (dbErr) {
        console.warn('Database insert failed, using resilient local store:', dbErr);
      }
    }

    // If Supabase was unavailable or errored, persist to localStore
    if (!deliverable) {
      deliverable = saveLocalDeliverable(localRecord);
    } else {
      // Sync copy to local store as backup
      saveLocalDeliverable({ ...localRecord, id: deliverable.id });
    }

    // If preview was not pre-generated and file is a video, run background videoProcessor
    const isVideo = /\.(mp4|mov|avi|mkv|webm|m4v)$/i.test(masterFileKey);
    if (deliverable && !deliverable.preview_file_key && isVideo) {
      const deliverableId = deliverable.id;
      (async () => {
        let tempRaw: string | null = null;
        let tempPrev: string | null = null;
        try {
          const { downloadFromR2, uploadToR2 } = await import('@/lib/r2');
          const { processVideo, getTempDir } = await import('@/lib/videoProcessor');
          const path = (await import('path')).default;
          const fs = (await import('fs')).default;

          const rawBuffer = await downloadFromR2(masterFileKey, 'raw');
          const tmpDir = getTempDir();
          tempRaw = path.join(tmpDir, `bg_raw_${Date.now()}_${path.basename(masterFileKey)}`);
          tempPrev = path.join(tmpDir, `bg_prev_${Date.now()}.mp4`);
          await fs.promises.writeFile(tempRaw, rawBuffer);

          await processVideo(tempRaw, tempPrev);

          const previewStats = await fs.promises.stat(tempPrev);
          const generatedPreviewKey = `deliverables/${userId}/preview_${Date.now()}_auto.mp4`;
          await uploadToR2(
            generatedPreviewKey,
            fs.createReadStream(tempPrev),
            'video/mp4',
            'preview',
            previewStats.size
          );

          // Update local store
          const { updateLocalDeliverable } = await import('@/lib/localStore');
          updateLocalDeliverable(deliverableId, { preview_file_key: generatedPreviewKey });

          try {
            const adminSupabase = createAdminClient();
            await adminSupabase
              .from('deliverables')
              .update({ preview_file_key: generatedPreviewKey })
              .eq('id', deliverableId);
          } catch {}
        } catch (bgErr) {
          console.error('Background automatic video processing failed:', bgErr);
        } finally {
          const fs = (await import('fs')).default;
          if (tempRaw && fs.existsSync(tempRaw)) fs.promises.unlink(tempRaw).catch(() => {});
          if (tempPrev && fs.existsSync(tempPrev)) fs.promises.unlink(tempPrev).catch(() => {});
        }
      })();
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
