-- TetoWay Anonymous Analytics Schema for Supabase
-- Run this once in Supabase -> SQL Editor -> New Query

CREATE TABLE IF NOT EXISTS public.analytics_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  event_type TEXT NOT NULL CHECK (
    event_type IN ('pageview', 'line_view', 'trip_plan', 'near_me', 'ride_start')
  ),
  visitor_hash TEXT NOT NULL,
  path TEXT NOT NULL DEFAULT '/',
  lang TEXT CHECK (lang IN ('ar', 'en')),
  device TEXT CHECK (device IN ('mobile', 'desktop')),
  line_number TEXT,
  referrer TEXT
);

CREATE INDEX IF NOT EXISTS idx_analytics_events_created_at
  ON public.analytics_events (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_analytics_events_event_type_created_at
  ON public.analytics_events (event_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_analytics_events_line_number
  ON public.analytics_events (line_number)
  WHERE line_number IS NOT NULL;

-- Lock down direct public access; only Vercel server functions using
-- SUPABASE_SERVICE_ROLE_KEY can insert or query analytics_events.
ALTER TABLE public.analytics_events ENABLE ROW LEVEL SECURITY;
