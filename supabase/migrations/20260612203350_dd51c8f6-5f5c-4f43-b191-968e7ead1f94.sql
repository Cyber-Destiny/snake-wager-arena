
-- ============ RATE LIMITING ============
CREATE TABLE public.rate_limit_hits (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL,
  bucket TEXT NOT NULL,
  hit_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX rate_limit_hits_lookup ON public.rate_limit_hits (user_id, bucket, hit_at DESC);
GRANT ALL ON public.rate_limit_hits TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.rate_limit_hits_id_seq TO service_role;
ALTER TABLE public.rate_limit_hits ENABLE ROW LEVEL SECURITY;
-- No policies: only SECURITY DEFINER fn touches this table.

CREATE OR REPLACE FUNCTION public.rate_limit_check(
  _uid UUID, _bucket TEXT, _max INT, _window_secs INT
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_count INT;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'rate_limit: uid required'; END IF;
  DELETE FROM public.rate_limit_hits
    WHERE user_id = _uid AND bucket = _bucket AND hit_at < now() - make_interval(secs => _window_secs);
  SELECT count(*) INTO v_count FROM public.rate_limit_hits
    WHERE user_id = _uid AND bucket = _bucket AND hit_at >= now() - make_interval(secs => _window_secs);
  IF v_count >= _max THEN
    RAISE EXCEPTION 'Rate limit exceeded — slow down and try again shortly';
  END IF;
  INSERT INTO public.rate_limit_hits (user_id, bucket) VALUES (_uid, _bucket);
END $$;
GRANT EXECUTE ON FUNCTION public.rate_limit_check(UUID, TEXT, INT, INT) TO authenticated, service_role;

-- ============ ERROR LOG ============
CREATE TABLE public.error_log (
  id BIGSERIAL PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  source TEXT NOT NULL CHECK (source IN ('client','server','webhook')),
  route TEXT,
  user_id UUID,
  message TEXT NOT NULL,
  stack TEXT,
  meta JSONB
);
CREATE INDEX error_log_created_idx ON public.error_log (created_at DESC);
GRANT SELECT ON public.error_log TO authenticated; -- gated by RLS to admins only
GRANT ALL ON public.error_log TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.error_log_id_seq TO service_role;
ALTER TABLE public.error_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read error log" ON public.error_log
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- ============ CRON HEARTBEAT ============
CREATE TABLE public.cron_heartbeat (
  job TEXT PRIMARY KEY,
  last_run_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_result JSONB
);
GRANT SELECT ON public.cron_heartbeat TO authenticated;
GRANT ALL ON public.cron_heartbeat TO service_role;
ALTER TABLE public.cron_heartbeat ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read heartbeat" ON public.cron_heartbeat
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- Wrap match_auto_cancel_stale to also record heartbeat
CREATE OR REPLACE FUNCTION public.match_auto_cancel_stale()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE m RECORD; n INT := 0;
BEGIN
  FOR m IN SELECT * FROM public.matches WHERE status='open' AND created_at < now() - interval '15 minutes' FOR UPDATE LOOP
    UPDATE public.matches SET status='cancelled', completed_at=now() WHERE id=m.id;
    PERFORM public.wallet_credit_locked(m.host_id, m.stake_kobo);
    INSERT INTO public.transactions(user_id, type, amount_kobo, status, note, match_id)
      VALUES (m.host_id, 'refund', m.stake_kobo, 'completed', m.id || ' (expired)', m.id);
    INSERT INTO public.notifications(user_id, title, body)
      VALUES (m.host_id, 'Match expired', m.id || ' had no takers and was refunded');
    INSERT INTO public.match_events(match_id, actor_id, event) VALUES (m.id, NULL, 'auto_cancelled');
    n := n + 1;
  END LOOP;
  INSERT INTO public.cron_heartbeat(job, last_run_at, last_result)
    VALUES ('match_auto_cancel_stale', now(), jsonb_build_object('cancelled', n))
    ON CONFLICT (job) DO UPDATE SET last_run_at = EXCLUDED.last_run_at, last_result = EXCLUDED.last_result;
  RETURN n;
END $function$;

-- ============ DAILY PURGE ============
CREATE EXTENSION IF NOT EXISTS pg_cron;

DO $$ BEGIN
  PERFORM cron.unschedule('purge-rate-limit-hits'); EXCEPTION WHEN OTHERS THEN NULL;
END $$;
DO $$ BEGIN
  PERFORM cron.unschedule('purge-error-log'); EXCEPTION WHEN OTHERS THEN NULL;
END $$;

SELECT cron.schedule('purge-rate-limit-hits', '17 3 * * *', $$
  DELETE FROM public.rate_limit_hits WHERE hit_at < now() - interval '1 day';
$$);

SELECT cron.schedule('purge-error-log', '23 3 * * *', $$
  DELETE FROM public.error_log WHERE created_at < now() - interval '30 days';
$$);
