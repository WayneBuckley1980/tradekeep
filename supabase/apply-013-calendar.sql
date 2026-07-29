-- Migration 013 — run this query first
ALTER TABLE public.jobs
  ADD COLUMN IF NOT EXISTS calendar_event_ids jsonb NOT NULL DEFAULT '{}'::jsonb;

SELECT column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'jobs'
  AND column_name = 'calendar_event_ids';
