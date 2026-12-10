ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS photo_url text;
