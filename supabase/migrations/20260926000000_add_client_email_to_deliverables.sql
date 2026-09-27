-- Migration: Add client_email to deliverables table (optional client tag for freelancer)
ALTER TABLE public.deliverables
ADD COLUMN IF NOT EXISTS client_email TEXT;
