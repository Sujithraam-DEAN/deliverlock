-- Migration: Add platform_fee_cents and payout_amount_cents to payments table
ALTER TABLE public.payments
ADD COLUMN IF NOT EXISTS platform_fee_cents BIGINT,
ADD COLUMN IF NOT EXISTS payout_amount_cents BIGINT;
