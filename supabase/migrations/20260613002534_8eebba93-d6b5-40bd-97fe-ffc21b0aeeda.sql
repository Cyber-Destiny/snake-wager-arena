
-- 1. Profiles: column-level guard via trigger
CREATE OR REPLACE FUNCTION public.profiles_block_protected_updates()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Admins and service_role (NULL auth.uid()) bypass.
  IF auth.uid() IS NULL OR public.has_role(auth.uid(), 'admin') THEN
    RETURN NEW;
  END IF;
  IF NEW.kyc_status IS DISTINCT FROM OLD.kyc_status
     OR NEW.is_suspended IS DISTINCT FROM OLD.is_suspended
     OR NEW.suspended_reason IS DISTINCT FROM OLD.suspended_reason
     OR NEW.email IS DISTINCT FROM OLD.email
     OR NEW.phone IS DISTINCT FROM OLD.phone
     OR NEW.dob IS DISTINCT FROM OLD.dob
     OR NEW.full_name IS DISTINCT FROM OLD.full_name
     OR NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'Cannot modify protected profile fields directly';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_block_protected_updates ON public.profiles;
CREATE TRIGGER profiles_block_protected_updates
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.profiles_block_protected_updates();

-- 2. Withdrawal requests: remove direct user INSERT path; all inserts go via service_role server functions.
DROP POLICY IF EXISTS "Users request withdrawal" ON public.withdrawal_requests;
REVOKE INSERT ON public.withdrawal_requests FROM authenticated, anon;

-- 3. Disputes: require reporter to be a match participant.
DROP POLICY IF EXISTS "Authenticated can file disputes" ON public.disputes;
CREATE POLICY "Participants can file disputes"
  ON public.disputes
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = reporter_id
    AND EXISTS (
      SELECT 1 FROM public.matches m
      WHERE m.id = disputes.match_id
        AND (m.host_id = auth.uid() OR m.opponent_id = auth.uid())
    )
  );

-- 4. Realtime: deny broadcast/presence to clients. Postgres CDC subscriptions
-- (used by the app for notifications/matches/wallets) are unaffected — they are
-- gated by the source table's RLS, not realtime.messages.
DROP POLICY IF EXISTS "deny_realtime_messages_clients" ON realtime.messages;
CREATE POLICY "deny_realtime_messages_clients"
  ON realtime.messages
  AS RESTRICTIVE
  FOR ALL
  TO authenticated, anon
  USING (false)
  WITH CHECK (false);
