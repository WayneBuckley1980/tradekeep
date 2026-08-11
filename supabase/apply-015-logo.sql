-- Run in Supabase SQL Editor if not applying via CLI.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS logo_path text;
