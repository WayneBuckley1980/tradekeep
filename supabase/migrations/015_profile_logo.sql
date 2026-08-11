-- Company logo path for PDF letterheads.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS logo_path text;
