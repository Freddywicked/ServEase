-- Reporter-specific, role-aware report outcome notifications.
BEGIN;

ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS audience text;
ALTER TABLE public.device_tokens ADD COLUMN IF NOT EXISTS audience text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notifications_audience_check') THEN
    ALTER TABLE public.notifications
      ADD CONSTRAINT notifications_audience_check
      CHECK (audience IS NULL OR audience = ANY (ARRAY['customer', 'provider']));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'device_tokens_audience_check') THEN
    ALTER TABLE public.device_tokens
      ADD CONSTRAINT device_tokens_audience_check
      CHECK (audience IS NULL OR audience = ANY (ARRAY['customer', 'provider']));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS notifications_user_audience_idx
  ON public.notifications (user_id, audience, created_at DESC);
CREATE INDEX IF NOT EXISTS device_tokens_user_audience_idx
  ON public.device_tokens (user_id, audience);

COMMIT;
