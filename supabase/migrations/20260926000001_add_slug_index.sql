-- Migration: Add unique index on share_slug for instantaneous paywall page loading
CREATE UNIQUE INDEX IF NOT EXISTS idx_deliverables_share_slug ON public.deliverables(share_slug);
