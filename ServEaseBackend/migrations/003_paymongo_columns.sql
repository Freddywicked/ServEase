BEGIN;

ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS checkout_session_id text;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS paymongo_payment_id text;
CREATE INDEX IF NOT EXISTS payments_checkout_session_id_idx
  ON public.payments (checkout_session_id);

COMMIT;
