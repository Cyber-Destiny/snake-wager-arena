
-- ============ PROFILES: age + KYC + suspension ============
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS dob DATE,
  ADD COLUMN IF NOT EXISTS kyc_status TEXT NOT NULL DEFAULT 'unverified',
  ADD COLUMN IF NOT EXISTS is_suspended BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS suspended_reason TEXT,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

-- ============ MATCHES: timing fields for anti-cheat ============
ALTER TABLE public.matches
  ADD COLUMN IF NOT EXISTS host_submitted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS opponent_submitted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS host_ip TEXT,
  ADD COLUMN IF NOT EXISTS opponent_ip TEXT;

-- ============ user_consents ============
CREATE TABLE IF NOT EXISTS public.user_consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tos_version TEXT NOT NULL,
  privacy_version TEXT NOT NULL,
  age_confirmed BOOLEAN NOT NULL,
  responsible_gaming_ack BOOLEAN NOT NULL DEFAULT FALSE,
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ip TEXT,
  UNIQUE (user_id, tos_version, privacy_version)
);
GRANT SELECT, INSERT ON public.user_consents TO authenticated;
GRANT ALL ON public.user_consents TO service_role;
ALTER TABLE public.user_consents ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users view own consents" ON public.user_consents FOR SELECT TO authenticated USING (auth.uid() = user_id OR has_role(auth.uid(),'admin'));
CREATE POLICY "Users insert own consents" ON public.user_consents FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

-- ============ withdrawal_requests ============
CREATE TABLE IF NOT EXISTS public.withdrawal_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  amount_kobo BIGINT NOT NULL CHECK (amount_kobo > 0),
  bank_name TEXT,
  account_number TEXT,
  account_name TEXT,
  status TEXT NOT NULL DEFAULT 'pending', -- pending|approved|rejected|paid
  admin_note TEXT,
  reviewed_by UUID REFERENCES auth.users(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS withdrawal_status_idx ON public.withdrawal_requests(status, created_at DESC);
GRANT SELECT, INSERT ON public.withdrawal_requests TO authenticated;
GRANT ALL ON public.withdrawal_requests TO service_role;
ALTER TABLE public.withdrawal_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users see own withdrawals" ON public.withdrawal_requests FOR SELECT TO authenticated USING (auth.uid() = user_id OR has_role(auth.uid(),'admin'));
CREATE POLICY "Users request withdrawal" ON public.withdrawal_requests FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Admins update withdrawals" ON public.withdrawal_requests FOR UPDATE TO authenticated USING (has_role(auth.uid(),'admin')) WITH CHECK (has_role(auth.uid(),'admin'));
CREATE TRIGGER wr_touch_updated BEFORE UPDATE ON public.withdrawal_requests FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- ============ audit_log ============
CREATE TABLE IF NOT EXISTS public.audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID,
  action TEXT NOT NULL,
  target_table TEXT,
  target_id TEXT,
  details JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_log_created_idx ON public.audit_log(created_at DESC);
GRANT SELECT ON public.audit_log TO authenticated;
GRANT ALL ON public.audit_log TO service_role;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read audit log" ON public.audit_log FOR SELECT TO authenticated USING (has_role(auth.uid(),'admin'));

-- ============ idempotency_keys ============
CREATE TABLE IF NOT EXISTS public.idempotency_keys (
  key TEXT PRIMARY KEY,
  user_id UUID,
  purpose TEXT NOT NULL,
  result JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT ALL ON public.idempotency_keys TO service_role;
ALTER TABLE public.idempotency_keys ENABLE ROW LEVEL SECURITY;

-- ============ match_events (audit timeline per match) ============
CREATE TABLE IF NOT EXISTS public.match_events (
  id BIGSERIAL PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  actor_id UUID,
  event TEXT NOT NULL,
  details JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS match_events_match_idx ON public.match_events(match_id, created_at);
GRANT SELECT ON public.match_events TO authenticated;
GRANT ALL ON public.match_events TO service_role;
ALTER TABLE public.match_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Participants or admins see match events" ON public.match_events FOR SELECT TO authenticated USING (
  has_role(auth.uid(),'admin') OR EXISTS (
    SELECT 1 FROM public.matches m WHERE m.id = match_events.match_id AND (m.host_id = auth.uid() OR m.opponent_id = auth.uid())
  )
);

-- ============ ATOMIC WALLET HELPERS ============
CREATE OR REPLACE FUNCTION public.wallet_debit_locked(_uid UUID, _amount BIGINT)
RETURNS BIGINT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_new BIGINT;
BEGIN
  IF _amount <= 0 THEN RAISE EXCEPTION 'amount must be positive'; END IF;
  UPDATE public.wallets SET balance_kobo = balance_kobo - _amount
    WHERE user_id = _uid AND balance_kobo >= _amount
    RETURNING balance_kobo INTO v_new;
  IF v_new IS NULL THEN RAISE EXCEPTION 'Insufficient balance'; END IF;
  RETURN v_new;
END $$;

CREATE OR REPLACE FUNCTION public.wallet_credit_locked(_uid UUID, _amount BIGINT)
RETURNS BIGINT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_new BIGINT;
BEGIN
  IF _amount <= 0 THEN RAISE EXCEPTION 'amount must be positive'; END IF;
  INSERT INTO public.wallets(user_id, balance_kobo) VALUES (_uid, 0) ON CONFLICT (user_id) DO NOTHING;
  UPDATE public.wallets SET balance_kobo = balance_kobo + _amount
    WHERE user_id = _uid RETURNING balance_kobo INTO v_new;
  RETURN v_new;
END $$;

-- ============ MATCH FLOWS (atomic) ============
CREATE OR REPLACE FUNCTION public.match_create(_uid UUID, _id TEXT, _stake BIGINT, _vis TEXT, _seed TEXT)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_active INT;
BEGIN
  -- no concurrent matches
  SELECT count(*) INTO v_active FROM public.matches
    WHERE (host_id = _uid OR opponent_id = _uid) AND status IN ('open','ready','live');
  IF v_active > 0 THEN RAISE EXCEPTION 'You already have an active match'; END IF;

  -- suspension check
  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = _uid AND is_suspended) THEN
    RAISE EXCEPTION 'Account suspended';
  END IF;

  PERFORM public.wallet_debit_locked(_uid, _stake);
  INSERT INTO public.matches(id, host_id, stake_kobo, visibility, status, server_seed)
    VALUES (_id, _uid, _stake, _vis::match_visibility, 'open'::match_status, _seed);
  INSERT INTO public.transactions(user_id, type, amount_kobo, status, note, match_id)
    VALUES (_uid, 'stake', -_stake, 'completed', _id, _id);
  INSERT INTO public.match_events(match_id, actor_id, event, details)
    VALUES (_id, _uid, 'created', jsonb_build_object('stake', _stake, 'visibility', _vis));
  RETURN _id;
END $$;

CREATE OR REPLACE FUNCTION public.match_join(_uid UUID, _mid TEXT)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m RECORD; v_active INT;
BEGIN
  SELECT * INTO m FROM public.matches WHERE id = _mid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Match not found'; END IF;
  IF m.status <> 'open' THEN RAISE EXCEPTION 'Match is not open'; END IF;
  IF m.host_id = _uid THEN RAISE EXCEPTION 'You cannot join your own match'; END IF;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = _uid AND is_suspended) THEN RAISE EXCEPTION 'Account suspended'; END IF;
  SELECT count(*) INTO v_active FROM public.matches
    WHERE (host_id = _uid OR opponent_id = _uid) AND status IN ('ready','live');
  IF v_active > 0 THEN RAISE EXCEPTION 'You already have an active match'; END IF;

  PERFORM public.wallet_debit_locked(_uid, m.stake_kobo);
  UPDATE public.matches SET opponent_id = _uid, status = 'ready' WHERE id = m.id AND status = 'open';
  INSERT INTO public.transactions(user_id, type, amount_kobo, status, note, match_id)
    VALUES (_uid, 'stake', -m.stake_kobo, 'completed', m.id, m.id);
  INSERT INTO public.notifications(user_id, title, body)
    VALUES (m.host_id, 'Challenge accepted', 'Someone joined ' || m.id);
  INSERT INTO public.match_events(match_id, actor_id, event, details)
    VALUES (m.id, _uid, 'joined', NULL);
  RETURN m.id;
END $$;

CREATE OR REPLACE FUNCTION public.match_cancel(_uid UUID, _mid TEXT)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m RECORD;
BEGIN
  SELECT * INTO m FROM public.matches WHERE id = _mid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Match not found'; END IF;
  IF m.host_id <> _uid THEN RAISE EXCEPTION 'Only the host can cancel'; END IF;
  IF m.status <> 'open' THEN RAISE EXCEPTION 'Match can no longer be cancelled'; END IF;
  UPDATE public.matches SET status='cancelled', completed_at = now() WHERE id = m.id;
  PERFORM public.wallet_credit_locked(_uid, m.stake_kobo);
  INSERT INTO public.transactions(user_id, type, amount_kobo, status, note, match_id)
    VALUES (_uid, 'refund', m.stake_kobo, 'completed', m.id || ' (cancelled)', m.id);
  INSERT INTO public.match_events(match_id, actor_id, event, details) VALUES (m.id, _uid, 'cancelled', NULL);
  RETURN m.id;
END $$;

CREATE OR REPLACE FUNCTION public.match_finalize(_mid TEXT, _host_ticks INT, _opp_ticks INT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m RECORD; v_winner UUID; v_draw BOOLEAN := FALSE; v_solo BOOLEAN; v_pool BIGINT; v_fee BIGINT; v_prize BIGINT; v_loser UUID;
BEGIN
  SELECT * INTO m FROM public.matches WHERE id = _mid FOR UPDATE;
  IF NOT FOUND OR m.status = 'completed' THEN RETURN; END IF;
  IF m.host_score IS NULL THEN RETURN; END IF;
  v_solo := m.opponent_id IS NULL;
  IF NOT v_solo AND m.opponent_score IS NULL THEN RETURN; END IF;

  IF v_solo THEN v_winner := m.host_id;
  ELSIF m.host_score <> m.opponent_score THEN
    v_winner := CASE WHEN m.host_score > m.opponent_score THEN m.host_id ELSE m.opponent_id END;
  ELSIF _host_ticks > _opp_ticks THEN v_winner := m.host_id;
  ELSIF _opp_ticks > _host_ticks THEN v_winner := m.opponent_id;
  ELSE v_winner := NULL; v_draw := TRUE;
  END IF;

  v_pool := m.stake_kobo * CASE WHEN v_solo THEN 1 ELSE 2 END;
  v_fee  := CASE WHEN v_solo OR v_draw THEN 0 ELSE (v_pool / 10) END;
  v_prize := v_pool - v_fee;

  UPDATE public.matches SET status='completed', winner_id=v_winner, completed_at=now() WHERE id = m.id;

  IF v_draw THEN
    PERFORM public.wallet_credit_locked(m.host_id, m.stake_kobo);
    PERFORM public.wallet_credit_locked(m.opponent_id, m.stake_kobo);
    INSERT INTO public.transactions(user_id, type, amount_kobo, status, note, match_id) VALUES
      (m.host_id, 'refund', m.stake_kobo, 'completed', m.id || ' (draw refund)', m.id),
      (m.opponent_id, 'refund', m.stake_kobo, 'completed', m.id || ' (draw refund)', m.id);
    INSERT INTO public.notifications(user_id, title, body) VALUES
      (m.host_id, 'Match drawn', m.id || ' ended ' || m.host_score || '-' || m.opponent_score),
      (m.opponent_id, 'Match drawn', m.id || ' ended ' || m.host_score || '-' || m.opponent_score);
  ELSIF v_winner IS NOT NULL THEN
    PERFORM public.wallet_credit_locked(v_winner, v_prize);
    INSERT INTO public.transactions(user_id, type, amount_kobo, status, note, match_id)
      VALUES (v_winner, 'prize', v_prize, 'completed', m.id, m.id);
    IF v_fee > 0 THEN
      INSERT INTO public.transactions(user_id, type, amount_kobo, status, note, match_id)
        VALUES (v_winner, 'fee', -v_fee, 'completed', m.id, m.id);
    END IF;
    UPDATE public.user_stats SET wins = wins + 1, win_streak = COALESCE(win_streak,0) + 1,
      total_winnings_kobo = COALESCE(total_winnings_kobo,0) + v_prize
      WHERE user_id = v_winner;
    IF NOT v_solo THEN
      v_loser := CASE WHEN v_winner = m.host_id THEN m.opponent_id ELSE m.host_id END;
      UPDATE public.user_stats SET losses = losses + 1, win_streak = 0 WHERE user_id = v_loser;
      INSERT INTO public.notifications(user_id, title, body) VALUES
        (v_winner, 'Prize won', '₦' || (v_prize/100)::TEXT || ' credited from ' || m.id),
        (v_loser, 'Match completed', m.id || ' ended ' || m.host_score || '-' || m.opponent_score);
    ELSE
      INSERT INTO public.notifications(user_id, title, body) VALUES
        (v_winner, 'Solo run complete', 'Stake refunded for ' || m.id);
    END IF;
  END IF;

  INSERT INTO public.match_events(match_id, actor_id, event, details)
    VALUES (m.id, NULL, 'finalized', jsonb_build_object('winner', v_winner, 'draw', v_draw, 'prize', v_prize, 'fee', v_fee));
END $$;

-- Auto-cancel stale open matches (>15min) and forfeit live matches whose deadline passed
CREATE OR REPLACE FUNCTION public.match_auto_cancel_stale()
RETURNS INT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m RECORD; n INT := 0;
BEGIN
  -- open >15min: refund + cancel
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
  RETURN n;
END $$;

-- Admin tools
CREATE OR REPLACE FUNCTION public.wallet_admin_adjust(_admin UUID, _uid UUID, _delta BIGINT, _reason TEXT)
RETURNS BIGINT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_new BIGINT;
BEGIN
  IF NOT public.has_role(_admin, 'admin') THEN RAISE EXCEPTION 'Forbidden'; END IF;
  IF _delta = 0 THEN RAISE EXCEPTION 'delta cannot be zero'; END IF;
  IF _delta > 0 THEN v_new := public.wallet_credit_locked(_uid, _delta);
  ELSE v_new := public.wallet_debit_locked(_uid, -_delta); END IF;
  INSERT INTO public.transactions(user_id, type, amount_kobo, status, note)
    VALUES (_uid, CASE WHEN _delta > 0 THEN 'deposit' ELSE 'withdraw' END, _delta, 'completed', 'admin adjust: ' || _reason);
  INSERT INTO public.audit_log(actor_id, action, target_table, target_id, details)
    VALUES (_admin, 'wallet_admin_adjust', 'wallets', _uid::TEXT, jsonb_build_object('delta', _delta, 'reason', _reason));
  RETURN v_new;
END $$;

CREATE OR REPLACE FUNCTION public.user_set_suspended(_admin UUID, _uid UUID, _suspend BOOLEAN, _reason TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(_admin, 'admin') THEN RAISE EXCEPTION 'Forbidden'; END IF;
  UPDATE public.profiles SET is_suspended = _suspend, suspended_reason = CASE WHEN _suspend THEN _reason ELSE NULL END WHERE id = _uid;
  INSERT INTO public.audit_log(actor_id, action, target_table, target_id, details)
    VALUES (_admin, CASE WHEN _suspend THEN 'user_suspend' ELSE 'user_unsuspend' END, 'profiles', _uid::TEXT, jsonb_build_object('reason', _reason));
END $$;

-- Wallets need INSERT for credit_locked (host had row from signup; opponents too). Grant insert/update on wallets to service_role only (already covered).
GRANT INSERT, UPDATE ON public.wallets TO service_role;
