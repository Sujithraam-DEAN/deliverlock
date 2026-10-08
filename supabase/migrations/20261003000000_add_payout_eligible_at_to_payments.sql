-- Migration: Add payout_eligible_at to payments table
ALTER TABLE public.payments
ADD COLUMN IF NOT EXISTS payout_eligible_at TIMESTAMP WITH TIME ZONE;
