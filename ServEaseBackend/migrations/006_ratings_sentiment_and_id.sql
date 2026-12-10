BEGIN;

-- The AI sentiment label of the review ('positive' | 'neutral' | 'negative'),
-- written by POST /api/service-requests/:requestId/rating (utils/ai_sentiment.js).
ALTER TABLE public.ratings ADD COLUMN IF NOT EXISTS sentiment text;

-- rating_id: the stable primary key 002 defines; manually created tables may
-- lack it. Backfill rows that predate the column before enforcing NOT NULL.
ALTER TABLE public.ratings ADD COLUMN IF NOT EXISTS rating_id uuid DEFAULT gen_random_uuid();
UPDATE public.ratings SET rating_id = gen_random_uuid() WHERE rating_id IS NULL;
ALTER TABLE public.ratings ALTER COLUMN rating_id SET NOT NULL;

-- Add the primary key only if the table does not already have one.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.ratings'::regclass AND contype = 'p'
  ) THEN
    ALTER TABLE public.ratings ADD CONSTRAINT ratings_pkey PRIMARY KEY (rating_id);
  END IF;
END $$;

COMMIT;
