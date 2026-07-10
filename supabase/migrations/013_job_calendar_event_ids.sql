-- Track iOS calendar event IDs so reschedules replace (not duplicate) entries.
ALTER TABLE public.jobs
  ADD COLUMN IF NOT EXISTS calendar_event_ids jsonb NOT NULL DEFAULT '{}'::jsonb;
