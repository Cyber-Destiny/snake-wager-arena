
ALTER TABLE public.matches
  ADD COLUMN IF NOT EXISTS host_inputs jsonb,
  ADD COLUMN IF NOT EXISTS opponent_inputs jsonb;
