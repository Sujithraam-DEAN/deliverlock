import { NextResponse } from 'next/server';
import { processOutboxEmails } from '@/lib/email';

export async function POST() {
  const result = await processOutboxEmails();
  return NextResponse.json(result);
}

export async function GET() {
  const result = await processOutboxEmails();
  return NextResponse.json(result);
}
