-- Migration: Create disputes table
CREATE TABLE IF NOT EXISTS public.disputes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deliverable_id UUID REFERENCES public.deliverables(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  resolved BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Enable RLS
ALTER TABLE public.disputes ENABLE ROW LEVEL SECURITY;

-- Allow freelancers to view disputes for their own deliverables
CREATE POLICY "Freelancers can view disputes for their deliverables" ON public.disputes
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.deliverables d
      WHERE d.id = public.disputes.deliverable_id
      AND d.user_id = auth.uid()
    )
  );

-- Allow buyers with valid download tokens to create disputes (logic handled via service_role API)
-- No direct INSERT policy needed if handled by admin client
