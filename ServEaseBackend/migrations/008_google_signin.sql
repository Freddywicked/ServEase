BEGIN;

ALTER TABLE public.users ADD COLUMN IF NOT EXISTS google_id text;

-- Unique index (not an ADD CONSTRAINT) so the migration stays re-runnable.
-- Postgres allows any number of NULLs in a unique column.
CREATE UNIQUE INDEX IF NOT EXISTS users_google_id_key ON public.users (google_id);

ALTER TABLE public.users ALTER COLUMN password_hash DROP NOT NULL;
ALTER TABLE public.users ALTER COLUMN phone_number DROP NOT NULL;
ALTER TABLE public.users ALTER COLUMN address DROP NOT NULL;
ALTER TABLE public.users ALTER COLUMN birthdate DROP NOT NULL;
ALTER TABLE public.users ALTER COLUMN gender DROP NOT NULL;

COMMIT;
