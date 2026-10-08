const crypto = require('crypto');
const { createClient } = require('@supabase/supabase-js');

const SUPABASE_URL = 'https://jcmqnrozbpduworrwcia.supabase.co';
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY;
const fs = require('fs');
let WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET;

// Try to load from .env.local for convenience
try {
  const envContent = fs.readFileSync('.env.local', 'utf8');
  const matchKey = envContent.match(/SUPABASE_SERVICE_ROLE_KEY=([^\r\n]+)/) || envContent.match(/SUPABASE_SERVICE_KEY=([^\r\n]+)/);
  if (matchKey && matchKey[1]) SUPABASE_SERVICE_KEY = matchKey[1].trim();

  const matchSecret = envContent.match(/RAZORPAY_WEBHOOK_SECRET=([^\r\n]+)/);
  if (matchSecret && matchSecret[1]) WEBHOOK_SECRET = matchSecret[1].trim();
} catch (e) {}

if (!SUPABASE_SERVICE_KEY) {
  console.error('SUPABASE_SERVICE_KEY missing. Set it in environment or .env.local');
  process.exit(1);
}
if (!WEBHOOK_SECRET) {
  console.error('RAZORPAY_WEBHOOK_SECRET missing. Set it in environment or .env.local');
  process.exit(1);
}
const BASE_URL = 'http://localhost:3000';

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

function signPayload(bodyStr) {
  return crypto.createHmac('sha256', WEBHOOK_SECRET).update(bodyStr).digest('hex');
}

async function runTests() {
  console.log('=====================================================');
  console.log('       DELIVERLOCK PHASE 4 COMPREHENSIVE SUITE       ');
  console.log('=====================================================\n');

  const testReport = [];

  // 0. Setup a clean test deliverable
  const testUserId = '1fa2cc01-8072-464c-a2e3-210d2d2d4a34';
  const testSlug = 'test_' + Date.now().toString(36);
  const { data: testDel, error: delErr } = await supabase
    .from('deliverables')
    .insert({
      user_id: testUserId,
      title: 'Automated Test Asset Package',
      amount_cents: 500000, // ₹5,000
      currency: 'INR',
      raw_file_key: 'deliverables/test/master_test.zip',
      preview_file_key: 'deliverables/test/preview_test.mp4',
      status: 'ready',
      share_slug: testSlug,
      client_email: 'sujithraam3@gmail.com',
    })
    .select()
    .single();

  if (delErr || !testDel) {
    console.error('Failed to create test deliverable:', delErr);
    return;
  }
  console.log(`[Setup] Created Test Deliverable id: ${testDel.id} (slug: ${testSlug})\n`);

  // ----------------------------------------------------------------
  // TEST 1: Valid payment.captured event
  // ----------------------------------------------------------------
  console.log('--- TEST 1: Valid payment.captured Event ---');
  const eventId1 = 'evt_test_captured_' + Date.now();
  const paymentId1 = 'pay_test_' + Date.now();
  const payload1 = {
    entity: 'event',
    account_id: 'acc_test_123',
    event: 'payment.captured',
    event_id: eventId1,
    payload: {
      payment: {
        entity: {
          id: paymentId1,
          amount: 500000,
          currency: 'INR',
          status: 'captured',
          email: 'sujithraam3@gmail.com',
          notes: {
            deliverable_id: testDel.id,
            client_email: 'sujithraam3@gmail.com',
          },
        },
      },
    },
    created_at: Math.floor(Date.now() / 1000),
  };

  const raw1 = JSON.stringify(payload1);
  const sig1 = signPayload(raw1);

  const res1 = await fetch(`${BASE_URL}/api/webhooks/razorpay`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-razorpay-signature': sig1,
    },
    body: raw1,
  });
  const body1 = await res1.json();

  // Verify DB state
  const { data: dbDel1 } = await supabase.from('deliverables').select('status').eq('id', testDel.id).single();
  const { data: dbPay1 } = await supabase.from('payments').select('*').eq('razorpay_payment_id', paymentId1);
  const { data: dbTok1 } = await supabase.from('download_tokens').select('*').eq('deliverable_id', testDel.id);
  const { data: dbOut1 } = await supabase.from('email_outbox').select('*').eq('recipient_email', 'sujithraam3@gmail.com').order('created_at', { ascending: false }).limit(1);

  const test1Passed =
    res1.status === 200 &&
    dbDel1.status === 'paid' &&
    dbPay1.length === 1 &&
    dbTok1.length === 1 &&
    dbOut1.length === 1;

  console.log(`HTTP ${res1.status} Response:`, body1);
  console.log(`DB Verification:
  - Deliverable Status: '${dbDel1.status}' (expected: 'paid')
  - Payments Rows: ${dbPay1.length} (amount: ₹${dbPay1[0]?.amount_cents / 100}, fee: ₹${dbPay1[0]?.platform_fee_cents ? dbPay1[0]?.platform_fee_cents / 100 : 'N/A'})
  - Download Tokens: ${dbTok1.length} (hash: ${dbTok1[0]?.token_hash?.substring(0, 16)}..., status: ${dbTok1[0]?.status})
  - Email Outbox: ${dbOut1.length} (status: '${dbOut1[0]?.status}', template: '${dbOut1[0]?.template_type}')`);
  console.log(`RESULT: ${test1Passed ? 'PASSED' : 'FAILED'}\n`);
  testReport.push({ test: '1. Valid payment.captured', status: test1Passed ? 'PASSED' : 'FAILED', details: `Deliverable updated to paid, payment captured, token hash created, outbox entry pending` });

  // ----------------------------------------------------------------
  // TEST 2: Duplicate of the same event ID
  // ----------------------------------------------------------------
  console.log('--- TEST 2: Duplicate Event ID (Idempotency) ---');
  const res2 = await fetch(`${BASE_URL}/api/webhooks/razorpay`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-razorpay-signature': sig1,
    },
    body: raw1,
  });
  const body2 = await res2.json();

  const { data: dbPay2 } = await supabase.from('payments').select('*').eq('razorpay_payment_id', paymentId1);
  const { data: dbTok2 } = await supabase.from('download_tokens').select('*').eq('deliverable_id', testDel.id);

  const test2Passed = res2.status === 200 && body2.status === 'already_processed' && dbPay2.length === 1 && dbTok2.length === 1;

  console.log(`HTTP ${res2.status} Response:`, body2);
  console.log(`DB Verification: Payments count remained ${dbPay2.length}, Tokens count remained ${dbTok2.length} (No duplicate reprocessing)`);
  console.log(`RESULT: ${test2Passed ? 'PASSED' : 'FAILED'}\n`);
  testReport.push({ test: '2. Duplicate Event ID', status: test2Passed ? 'PASSED' : 'FAILED', details: `Returned already_processed (200), ignored duplicate, no extra database rows` });

  // ----------------------------------------------------------------
  // TEST 3: payment.failed Event
  // ----------------------------------------------------------------
  console.log('--- TEST 3: payment.failed Event ---');
  // Create another deliverable for failed payment test
  const { data: failDel } = await supabase
    .from('deliverables')
    .insert({
      user_id: testUserId,
      title: 'Failed Payment Test Deliverable',
      amount_cents: 150000,
      currency: 'INR',
      raw_file_key: 'deliverables/test/fail_master.zip',
      status: 'ready',
      share_slug: 'fail_' + Date.now().toString(36),
    })
    .select()
    .single();

  const eventId3 = 'evt_test_failed_' + Date.now();
  const paymentId3 = 'pay_fail_' + Date.now();
  const payload3 = {
    entity: 'event',
    event: 'payment.failed',
    event_id: eventId3,
    payload: {
      payment: {
        entity: {
          id: paymentId3,
          amount: 150000,
          status: 'failed',
          error_description: 'Payment was declined by issuing bank',
          notes: {
            deliverable_id: failDel.id,
          },
        },
      },
    },
  };
  const raw3 = JSON.stringify(payload3);
  const sig3 = signPayload(raw3);

  const res3 = await fetch(`${BASE_URL}/api/webhooks/razorpay`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-razorpay-signature': sig3,
    },
    body: raw3,
  });
  const body3 = await res3.json();

  const { data: dbFailDel } = await supabase.from('deliverables').select('status').eq('id', failDel.id).single();
  const { data: dbFailPay } = await supabase.from('payments').select('*').eq('razorpay_payment_id', paymentId3);

  const test3Passed = res3.status === 200 && dbFailDel.status === 'ready' && dbFailPay.length === 0;

  console.log(`HTTP ${res3.status} Response:`, body3);
  console.log(`DB Verification: Deliverable status remains '${dbFailDel.status}' (ready), Payments rows: ${dbFailPay.length} (none created)`);
  console.log(`RESULT: ${test3Passed ? 'PASSED' : 'FAILED'}\n`);
  testReport.push({ test: '3. payment.failed Event', status: test3Passed ? 'PASSED' : 'FAILED', details: `Logged failure, deliverable remained 'ready', no tokens or payment rows created` });

  // ----------------------------------------------------------------
  // TEST 4: Refund/Dispute Event on Paid Deliverable
  // ----------------------------------------------------------------
  console.log('--- TEST 4: Refund/Dispute Event ---');
  const eventId4 = 'evt_test_dispute_' + Date.now();
  const payload4 = {
    entity: 'event',
    event: 'payment.dispute.created',
    event_id: eventId4,
    payload: {
      payment: {
        entity: {
          id: paymentId1,
          notes: {
            deliverable_id: testDel.id,
          },
        },
      },
    },
  };
  const raw4 = JSON.stringify(payload4);
  const sig4 = signPayload(raw4);

  const res4 = await fetch(`${BASE_URL}/api/webhooks/razorpay`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-razorpay-signature': sig4,
    },
    body: raw4,
  });
  const body4 = await res4.json();

  const { data: dbDel4 } = await supabase.from('deliverables').select('status').eq('id', testDel.id).single();
  const { data: dbTok4 } = await supabase.from('download_tokens').select('status').eq('deliverable_id', testDel.id);

  const test4Passed =
    res4.status === 200 &&
    dbDel4.status === 'disputed' &&
    dbTok4.every((t) => t.status === 'revoked');

  console.log(`HTTP ${res4.status} Response:`, body4);
  console.log(`DB Verification:
  - Deliverable Status: '${dbDel4.status}' (expected: 'disputed')
  - Download Tokens Statuses: ${dbTok4.map((t) => `'${t.status}'`).join(', ')} (expected: all 'revoked')`);
  console.log(`RESULT: ${test4Passed ? 'PASSED' : 'FAILED'}\n`);
  testReport.push({ test: '4. Refund/Dispute Event', status: test4Passed ? 'PASSED' : 'FAILED', details: `Deliverable marked 'disputed', all active download tokens revoked` });

  // ----------------------------------------------------------------
  // TEST 5: Deliberately Wrong Signature
  // ----------------------------------------------------------------
  console.log('--- TEST 5: Deliberately Wrong Signature ---');
  const res5 = await fetch(`${BASE_URL}/api/webhooks/razorpay`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-razorpay-signature': 'wrong_invalid_fake_signature_hex_12345',
    },
    body: raw1,
  });
  const body5 = await res5.json();
  const test5Passed = res5.status === 400 && body5.error === 'Invalid webhook signature';

  console.log(`HTTP ${res5.status} Response:`, body5);
  console.log(`RESULT: ${test5Passed ? 'PASSED' : 'FAILED'}\n`);
  testReport.push({ test: '5. Invalid Webhook Signature', status: test5Passed ? 'PASSED' : 'FAILED', details: `Rejected with HTTP 400 'Invalid webhook signature'` });

  // ----------------------------------------------------------------
  // TEST 6: Claim Page Token Logic — Valid Token
  // ----------------------------------------------------------------
  console.log('--- TEST 6: Claim Token — Valid Token Download ---');
  const rawClaimToken = crypto.randomBytes(32).toString('hex');
  const tokenHash6 = crypto.createHash('sha256').update(rawClaimToken).digest('hex');
  const expFuture = new Date(Date.now() + 48 * 3600 * 1000).toISOString();

  await supabase.from('download_tokens').insert({
    deliverable_id: testDel.id,
    client_email: 'claimtest@example.com',
    token_hash: tokenHash6,
    download_count: 0,
    max_downloads: 3,
    status: 'active',
    expires_at: expFuture,
  });

  const res6 = await fetch(`${BASE_URL}/api/download/${rawClaimToken}?json=true`);
  const body6 = await res6.json();
  const { data: dbTok6 } = await supabase.from('download_tokens').select('*').eq('token_hash', tokenHash6).single();

  const test6Passed = res6.status === 200 && !!body6.downloadUrl && dbTok6.download_count === 1;

  console.log(`HTTP ${res6.status} Response:`, {
    downloadUrl: body6.downloadUrl?.substring(0, 80) + '...',
    downloadCount: body6.downloadCount,
    remaining: body6.remainingDownloads,
  });
  console.log(`DB Verification: download_count incremented to ${dbTok6.download_count} of ${dbTok6.max_downloads}`);
  console.log(`RESULT: ${test6Passed ? 'PASSED' : 'FAILED'}\n`);
  testReport.push({ test: '6. Valid Claim Token', status: test6Passed ? 'PASSED' : 'FAILED', details: `Issued 60-min R2 presigned GET URL, incremented download_count (1 of 3)` });

  // ----------------------------------------------------------------
  // TEST 7: Claim Token — Over Download Cap
  // ----------------------------------------------------------------
  console.log('--- TEST 7: Claim Token — Download Cap Exceeded ---');
  // Consume remaining 2 downloads
  await fetch(`${BASE_URL}/api/download/${rawClaimToken}?json=true`);
  await fetch(`${BASE_URL}/api/download/${rawClaimToken}?json=true`);

  // 4th attempt
  const res7 = await fetch(`${BASE_URL}/api/download/${rawClaimToken}?json=true`);
  const body7 = await res7.json();
  const { data: dbTok7 } = await supabase.from('download_tokens').select('*').eq('token_hash', tokenHash6).single();

  const test7Passed = res7.status === 403 && dbTok7.status === 'revoked';

  console.log(`HTTP ${res7.status} Response:`, body7);
  console.log(`DB Verification: status is '${dbTok7.status}', download_count is ${dbTok7.download_count}/${dbTok7.max_downloads}`);
  console.log(`RESULT: ${test7Passed ? 'PASSED' : 'FAILED'}\n`);
  testReport.push({ test: '7. Download Cap Reached', status: test7Passed ? 'PASSED' : 'FAILED', details: `Refused with HTTP 403, status marked 'revoked'` });

  // ----------------------------------------------------------------
  // TEST 8: Claim Token — Expired Token
  // ----------------------------------------------------------------
  console.log('--- TEST 8: Claim Token — Expired Token ---');
  const rawExpiredToken = crypto.randomBytes(32).toString('hex');
  const tokenHash8 = crypto.createHash('sha256').update(rawExpiredToken).digest('hex');
  const expPast = new Date(Date.now() - 24 * 3600 * 1000).toISOString(); // 24 hours in past

  await supabase.from('download_tokens').insert({
    deliverable_id: testDel.id,
    client_email: 'expired@example.com',
    token_hash: tokenHash8,
    download_count: 0,
    max_downloads: 3,
    status: 'active',
    expires_at: expPast,
  });

  const res8 = await fetch(`${BASE_URL}/api/download/${rawExpiredToken}?json=true`);
  const body8 = await res8.json();
  const { data: dbTok8 } = await supabase.from('download_tokens').select('status').eq('token_hash', tokenHash8).single();

  const test8Passed = res8.status === 410 && dbTok8.status === 'expired';

  console.log(`HTTP ${res8.status} Response:`, body8);
  console.log(`DB Verification: status updated to '${dbTok8.status}'`);
  console.log(`RESULT: ${test8Passed ? 'PASSED' : 'FAILED'}\n`);
  testReport.push({ test: '8. Expired Token', status: test8Passed ? 'PASSED' : 'FAILED', details: `Refused with HTTP 410 Gone, status updated to 'expired'` });

  // ----------------------------------------------------------------
  // TEST 9: Email Outbox Worker Processing
  // ----------------------------------------------------------------
  console.log('--- TEST 9: Email Outbox Worker ---');
  const res9 = await fetch(`${BASE_URL}/api/workers/process-emails`, { method: 'POST' });
  const body9 = await res9.json();

  const { data: dbOut9 } = await supabase.from('email_outbox').select('*').eq('recipient_email', 'sujithraam3@gmail.com');
  const test9Passed = res9.status === 200 && dbOut9.some((row) => row.status === 'sent');

  console.log(`HTTP ${res9.status} Response:`, body9);
  console.log(`DB Verification: outbox row status: '${dbOut9[0]?.status}'`);
  console.log(`RESULT: ${test9Passed ? 'PASSED' : 'FAILED'}\n`);
  testReport.push({ test: '9. Email Outbox Worker', status: test9Passed ? 'PASSED' : 'FAILED', details: `Pending outbox rows processed and marked 'sent'` });

  // Clean up test deliverable
  await supabase.from('download_tokens').delete().eq('deliverable_id', testDel.id);
  await supabase.from('payments').delete().eq('deliverable_id', testDel.id);
  await supabase.from('email_outbox').delete().eq('recipient_email', 'sujithraam3@gmail.com');
  await supabase.from('deliverables').delete().eq('id', testDel.id);
  await supabase.from('deliverables').delete().eq('id', failDel.id);
  console.log('[Cleanup] Test rows successfully cleaned up.\n');

  console.log('=====================================================');
  console.log('                 FINAL TEST SUMMARY                  ');
  console.log('=====================================================');
  console.table(testReport);
}

runTests();
