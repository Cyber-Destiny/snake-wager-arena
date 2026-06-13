
-- 1. match_secrets table (service-role only)
CREATE TABLE IF NOT EXISTS public.match_secrets (
  match_id text PRIMARY KEY REFERENCES public.matches(id) ON DELETE CASCADE,
  server_seed text NOT NULL,
  host_inputs jsonb,
  opponent_inputs jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.match_secrets TO service_role;
ALTER TABLE public.match_secrets ENABLE ROW LEVEL SECURITY;
-- No policies → authenticated/anon have no access. service_role bypasses RLS.
CREATE POLICY "deny_all_match_secrets" ON public.match_secrets
  AS RESTRICTIVE FOR ALL TO authenticated, anon
  USING (false) WITH CHECK (false);

-- Backfill from matches
INSERT INTO public.match_secrets (match_id, server_seed, host_inputs, opponent_inputs)
SELECT id, server_seed, host_inputs, opponent_inputs FROM public.matches
ON CONFLICT (match_id) DO NOTHING;

-- 2. Drop sensitive columns from matches (broadcast via Realtime)
ALTER TABLE public.matches
  DROP COLUMN IF EXISTS server_seed,
  DROP COLUMN IF EXISTS host_inputs,
  DROP COLUMN IF EXISTS opponent_inputs;

-- 3. Update match_create to write into match_secrets
CREATE OR REPLACE FUNCTION public.match_create(_uid uuid, _id text, _stake bigint, _vis text, _seed text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_active INT;
BEGIN
  SELECT count(*) INTO v_active FROM public.matches
    WHERE (host_id = _uid OR opponent_id = _uid) AND status IN ('open','ready','live');
  IF v_active > 0 THEN RAISE EXCEPTION 'You already have an active match'; END IF;

  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = _uid AND is_suspended) THEN
    RAISE EXCEPTION 'Account suspended';
  END IF;

  PERFORM public.wallet_debit_locked(_uid, _stake);
  INSERT INTO public.matches(id, host_id, stake_kobo, visibility, status)
    VALUES (_id, _uid, _stake, _vis::match_visibility, 'open'::match_status);
  INSERT INTO public.match_secrets(match_id, server_seed) VALUES (_id, _seed);
  INSERT INTO public.transactions(user_id, type, amount_kobo, status, note, match_id)
    VALUES (_uid, 'stake', -_stake, 'completed', _id, _id);
  INSERT INTO public.match_events(match_id, actor_id, event, details)
    VALUES (_id, _uid, 'created', jsonb_build_object('stake', _stake, 'visibility', _vis));
  RETURN _id;
END $function$;

-- 4. user_roles: explicit deny for write ops + revoke grants
REVOKE INSERT, UPDATE, DELETE ON public.user_roles FROM authenticated, anon, PUBLIC;

CREATE POLICY "deny_user_roles_write_authenticated" ON public.user_roles
  AS RESTRICTIVE FOR ALL TO authenticated, anon
  USING (auth.uid() = user_id AND current_setting('request.method', true) = 'GET')
  WITH CHECK (false);

-- 5. rate_limit_hits explicit deny policy
CREATE POLICY "deny_all_rate_limit_hits" ON public.rate_limit_hits
  AS RESTRICTIVE FOR ALL TO authenticated, anon
  USING (false) WITH CHECK (false);
