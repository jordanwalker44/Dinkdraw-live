-- Apply before deploying the updated tournament creation form.
ALTER TABLE public.tournaments
  ADD COLUMN IF NOT EXISTS country_code text,
  ADD COLUMN IF NOT EXISTS region text,
  ADD COLUMN IF NOT EXISTS city text;
