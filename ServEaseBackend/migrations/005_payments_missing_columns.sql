BEGIN;

ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS method text;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS stage text;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'paid';
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS created_at timestamp with time zone NOT NULL DEFAULT now();

-- Backfill the new columns from the original ERD columns for existing rows.
UPDATE public.payments SET method = payment_method WHERE method IS NULL AND payment_method IS NOT NULL;
UPDATE public.payments SET stage = payment_type WHERE stage IS NULL AND payment_type IS NOT NULL;
UPDATE public.payments SET status = payment_status WHERE payment_status IS NOT NULL;
UPDATE public.payments SET created_at = payment_date WHERE payment_date IS NOT NULL;

COMMIT;
