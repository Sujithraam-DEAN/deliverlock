-- Migration: Add payout_status to payments table
ALTER TABLE public.payments
ADD COLUMN IF NOT EXISTS payout_status TEXT NOT NULL DEFAULT 'pending';
