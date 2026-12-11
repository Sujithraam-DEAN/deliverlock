import { createAdminClient } from '@/lib/supabase/admin';
import { isSupabaseAvailable } from '@/lib/supabase/health';
import nodemailer from 'nodemailer';
import { Resend } from 'resend';

const MAX_EMAIL_RETRIES = 5;

export async function processOutboxEmails() {
  if (!(await isSupabaseAvailable())) {
    return { message: 'Supabase unavailable; outbox skipped', processed: 0 };
  }
  try {
    const supabase = createAdminClient();
    const smtpUser = process.env.SMTP_USER;
    const smtpPass = process.env.SMTP_PASS;
    const resendApiKey = process.env.RESEND_API_KEY;

    // 1. Fetch pending emails from email_outbox where retry_count < MAX_EMAIL_RETRIES
    const { data: pendingEmails, error: fetchError } = await supabase
      .from('email_outbox')
      .select('*')
      .eq('status', 'pending')
      .lt('retry_count', MAX_EMAIL_RETRIES)
      .limit(10);

    if (fetchError) {
      console.error('[Email Worker] Outbox fetch error:', fetchError);
      return { error: fetchError.message, processed: 0 };
    }

    if (!pendingEmails || pendingEmails.length === 0) {
      return { message: 'No pending emails in outbox', processed: 0 };
    }

    // Configure Gmail SMTP transporter if credentials are provided
    const smtpTransporter = smtpUser && smtpPass
      ? nodemailer.createTransport({
          service: 'gmail',
          auth: {
            user: smtpUser.trim(),
            pass: smtpPass.trim().replace(/\s+/g, ''), // strip any spaces in app password
          },
        })
      : null;

    // Resend fallback
    const resend = resendApiKey && !resendApiKey.includes('placeholder')
      ? new Resend(resendApiKey)
      : null;

    const results = [];

    for (const emailRow of pendingEmails) {
      const payload = typeof emailRow.payload === 'object' && emailRow.payload !== null
        ? (emailRow.payload as Record<string, any>)
        : {};

      const recipientEmail = emailRow.recipient_email;
      const deliverableTitle = payload.deliverableTitle || 'Deliverable Assets';
      const claimUrl = payload.claimUrl || '#';
      const amountInr = payload.amountInr ? `₹${payload.amountInr}` : '';
      const expiresAt = payload.expiresAt
        ? new Date(payload.expiresAt).toLocaleDateString()
        : 'in 48 hours';

      const emailSubject = `Unlocked Master Assets: ${deliverableTitle}`;
      const emailHtml = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0b0f17; color: #f3f4f6; margin: 0; padding: 24px; }
            .container { max-width: 560px; margin: 0 auto; background: #111827; border: 1px solid #1f2937; border-radius: 16px; padding: 32px; }
            .header { text-align: center; margin-bottom: 24px; }
            .logo { font-size: 24px; font-weight: 800; color: #ffffff; letter-spacing: -0.5px; }
            .badge { display: inline-block; padding: 4px 12px; background: rgba(16, 185, 129, 0.1); border: 1px solid rgba(16, 185, 129, 0.3); color: #34d399; border-radius: 9999px; font-size: 12px; font-weight: 600; margin-bottom: 12px; }
            h1 { font-size: 20px; font-weight: 700; color: #ffffff; margin: 0 0 8px 0; }
            p { font-size: 14px; line-height: 1.5; color: #9ca3af; margin: 0 0 16px 0; }
            .btn { display: inline-block; padding: 14px 28px; background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%); color: #ffffff !important; text-decoration: none; font-size: 14px; font-weight: 700; border-radius: 12px; text-align: center; margin: 16px 0; }
            .footer { font-size: 12px; color: #6b7280; text-align: center; margin-top: 24px; border-top: 1px solid #1f2937; padding-top: 16px; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <span class="badge">Payment Verified & Delivered</span>
              <div class="logo">DeliverLock</div>
            </div>
            <h1>Your raw master files are ready for download</h1>
            <p>Thank you for your payment ${amountInr ? `of <strong>${amountInr}</strong>` : ''} for <strong>${deliverableTitle}</strong>.</p>
            <p>Your secure, 48-hour access token has been generated. You can download the full-resolution unwatermarked assets using the button below:</p>
            <div style="text-align: center;">
              <a href="${claimUrl}" class="btn">Download Master Assets</a>
            </div>
            <p style="font-size: 12px; color: #9ca3af;">This link is active for <strong>up to 3 downloads</strong> until <strong>${expiresAt}</strong>. Please download and back up your files promptly.</p>
            <div class="footer">
              Direct encrypted delivery via DeliverLock Vault & Cloudflare R2
            </div>
          </div>
        </body>
        </html>
      `;

      try {
        // Priority 1: Gmail SMTP (Sends to ANY email address, zero domain required, 100% free)
        let smtpSuccess = false;
        const isPlaceholderSmtp = !smtpPass || smtpPass.trim() === 'abcdefghijklmnop' || smtpPass.includes('placeholder');

        if (smtpTransporter && smtpUser && !isPlaceholderSmtp) {
          try {
            const info = await smtpTransporter.sendMail({
              from: `"DeliverLock" <${smtpUser.trim()}>`,
              to: recipientEmail,
              subject: emailSubject,
              html: emailHtml,
            });

            await supabase
              .from('email_outbox')
              .update({ status: 'sent' } as any)
              .eq('id', emailRow.id);

            results.push({ id: emailRow.id, status: 'sent', provider: 'gmail_smtp', messageId: info.messageId, recipient: recipientEmail });
            smtpSuccess = true;
            continue;
          } catch (smtpErr) {
            console.warn('[Email Worker] SMTP delivery failed, falling back to Resend:', smtpErr instanceof Error ? smtpErr.message : smtpErr);
          }
        }

        // Priority 2: Resend
        if (!smtpSuccess && resend) {
          const fromAddress = process.env.RESEND_FROM_EMAIL || 'DeliverLock <onboarding@resend.dev>';
          let sendResult = await resend.emails.send({
            from: fromAddress,
            to: [recipientEmail],
            subject: emailSubject,
            html: emailHtml,
          });

          // Handle Resend sandbox restriction fallback
          if (
            sendResult.error &&
            sendResult.error.message.includes('only send testing emails to your own email address')
          ) {
            const ownerMatch = sendResult.error.message.match(/\(([^)]+)\)/);
            const ownerEmail = ownerMatch ? ownerMatch[1] : 'sujithraam3@gmail.com';
            console.warn(
              `[Email Worker] Resend Sandbox Restriction: Rerouting test email for ${recipientEmail} to owner ${ownerEmail}`
            );

            const devNoticeHtml = `
              <div style="background-color: #1e1b4b; border: 1px solid #4f46e5; color: #e0e7ff; padding: 14px 18px; border-radius: 8px; margin-bottom: 20px; font-family: sans-serif; font-size: 13px; line-height: 1.5;">
                <strong style="color: #a5b4fc;">[DeliverLock Sandbox Notice]</strong><br/>
                Resend with <code>onboarding@resend.dev</code> only delivers to your registered account owner (<code>${ownerEmail}</code>).<br/>
                Intended recipient was: <strong>${recipientEmail}</strong>.<br/>
                <em>To deliver directly to any client email address for free without buying a domain, use SMTP_USER and SMTP_PASS.</em>
              </div>
              ${emailHtml}
            `;

            sendResult = await resend.emails.send({
              from: fromAddress,
              to: [ownerEmail],
              subject: `[Sandbox Delivery → ${recipientEmail}] ${emailSubject}`,
              html: devNoticeHtml,
            });
          }

          if (sendResult.error) {
            throw new Error(sendResult.error.message);
          }

          await supabase
            .from('email_outbox')
            .update({ status: 'sent' } as any)
            .eq('id', emailRow.id);

          results.push({ id: emailRow.id, status: 'sent', provider: 'resend', resendId: sendResult.data?.id, recipient: recipientEmail });
          continue;
        }

        // Priority 3: Simulated send if no email provider is configured
        console.warn(`[Email Worker] No email provider configured. Marking email to ${recipientEmail} as simulated sent.`);
        await supabase
          .from('email_outbox')
          .update({ status: 'sent' } as any)
          .eq('id', emailRow.id);

        results.push({ id: emailRow.id, status: 'simulated_sent', recipient: recipientEmail });
      } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : 'Send failed';
        console.error(`[Email Worker] Failed to send email id ${emailRow.id}:`, errorMsg);

        const newRetryCount = (emailRow.retry_count || 0) + 1;
        const newStatus = newRetryCount >= MAX_EMAIL_RETRIES ? 'failed' : 'pending';

        await supabase
          .from('email_outbox')
          .update({
            retry_count: newRetryCount,
            status: newStatus,
          } as any)
          .eq('id', emailRow.id);

        if (newStatus === 'failed') {
          console.error(`[Email Worker] CRITICAL: Email id ${emailRow.id} to ${recipientEmail} exceeded max retries (${MAX_EMAIL_RETRIES}) and is now permanently marked as 'failed' for manual review.`);
        }

        results.push({ id: emailRow.id, status: newStatus, error: errorMsg, retries: newRetryCount });
      }
    }

    return {
      success: true,
      processed: pendingEmails.length,
      results,
    };
  } catch (error: unknown) {
    console.error('[Email Worker] Unexpected error:', error);
    const message = error instanceof Error ? error.message : 'Internal Server Error';
    return { error: message, processed: 0 };
  }
}
