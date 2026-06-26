
-- ============ EXTENSIONS ============
CREATE EXTENSION IF NOT EXISTS citext;

-- ============ ENUMS ============
DO $$ BEGIN
  CREATE TYPE public.affiliate_status AS ENUM ('pending','active','suspended','rejected');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.affiliate_withdrawal_status AS ENUM ('pending','approved','rejected','paid');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ============ PROFILES ADDITIONS ============
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS referred_by_affiliate_id UUID,
  ADD COLUMN IF NOT EXISTS referred_by_code CITEXT;

-- ============ AFFILIATES ============
CREATE TABLE IF NOT EXISTS public.affiliates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  social_handle TEXT,
  audience_size TEXT,
  code CITEXT NOT NULL UNIQUE,
  commission_pct NUMERIC(5,2) NOT NULL DEFAULT 20.00 CHECK (commission_pct >= 0 AND commission_pct <= 100),
  status public.affiliate_status NOT NULL DEFAULT 'pending',
  bank_name TEXT,
  account_number TEXT,
  account_name TEXT,
  application_notes TEXT,
  denied_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.affiliates TO authenticated;
GRANT ALL ON public.affiliates TO service_role;
ALTER TABLE public.affiliates ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Affiliates: owner read" ON public.affiliates
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "Affiliates: owner apply once" ON public.affiliates
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND status = 'pending');
CREATE POLICY "Affiliates: admin update" ON public.affiliates
  FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Affiliates: admin delete" ON public.affiliates
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'admin'));

CREATE TRIGGER affiliates_touch BEFORE UPDATE ON public.affiliates
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- ============ CLICKS ============
CREATE TABLE IF NOT EXISTS public.affiliate_clicks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code CITEXT NOT NULL,
  affiliate_id UUID REFERENCES public.affiliates(id) ON DELETE SET NULL,
  ip_hash TEXT,
  user_agent TEXT,
  referer TEXT,
  country TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT ON public.affiliate_clicks TO authenticated;
GRANT ALL ON public.affiliate_clicks TO service_role;
ALTER TABLE public.affiliate_clicks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Clicks: owner or admin" ON public.affiliate_clicks
  FOR SELECT TO authenticated USING (
    public.has_role(auth.uid(),'admin')
    OR affiliate_id IN (SELECT id FROM public.affiliates WHERE user_id = auth.uid())
  );
CREATE INDEX IF NOT EXISTS idx_affiliate_clicks_aff_time ON public.affiliate_clicks(affiliate_id, created_at);

-- ============ REFERRALS ============
CREATE TABLE IF NOT EXISTS public.affiliate_referrals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  affiliate_id UUID NOT NULL REFERENCES public.affiliates(id) ON DELETE CASCADE,
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  code CITEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT ON public.affiliate_referrals TO authenticated;
GRANT ALL ON public.affiliate_referrals TO service_role;
ALTER TABLE public.affiliate_referrals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Referrals: owner or admin" ON public.affiliate_referrals
  FOR SELECT TO authenticated USING (
    public.has_role(auth.uid(),'admin')
    OR affiliate_id IN (SELECT id FROM public.affiliates WHERE user_id = auth.uid())
    OR user_id = auth.uid()
  );
CREATE INDEX IF NOT EXISTS idx_affiliate_referrals_aff ON public.affiliate_referrals(affiliate_id);

-- ============ COMMISSION LEDGER ============
CREATE TABLE IF NOT EXISTS public.commission_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  affiliate_id UUID NOT NULL REFERENCES public.affiliates(id) ON DELETE CASCADE,
  referred_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  match_id TEXT REFERENCES public.matches(id) ON DELETE SET NULL,
  platform_revenue_kobo BIGINT NOT NULL,
  commission_kobo BIGINT NOT NULL,
  commission_pct_snapshot NUMERIC(5,2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (affiliate_id, referred_user_id, match_id)
);
GRANT SELECT ON public.commission_ledger TO authenticated;
GRANT ALL ON public.commission_ledger TO service_role;
ALTER TABLE public.commission_ledger ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Ledger: owner or admin" ON public.commission_ledger
  FOR SELECT TO authenticated USING (
    public.has_role(auth.uid(),'admin')
    OR affiliate_id IN (SELECT id FROM public.affiliates WHERE user_id = auth.uid())
  );
CREATE INDEX IF NOT EXISTS idx_commission_ledger_aff ON public.commission_ledger(affiliate_id);

-- ============ WITHDRAWALS ============
CREATE TABLE IF NOT EXISTS public.affiliate_withdrawals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  affiliate_id UUID NOT NULL REFERENCES public.affiliates(id) ON DELETE CASCADE,
  amount_kobo BIGINT NOT NULL CHECK (amount_kobo > 0),
  bank_name TEXT NOT NULL,
  account_number TEXT NOT NULL,
  account_name TEXT NOT NULL,
  status public.affiliate_withdrawal_status NOT NULL DEFAULT 'pending',
  admin_note TEXT,
  processed_by UUID REFERENCES auth.users(id),
  processed_at TIMESTAMPTZ,
  transaction_ref TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT ON public.affiliate_withdrawals TO authenticated;
GRANT ALL ON public.affiliate_withdrawals TO service_role;
ALTER TABLE public.affiliate_withdrawals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Withdrawals: owner or admin" ON public.affiliate_withdrawals
  FOR SELECT TO authenticated USING (
    public.has_role(auth.uid(),'admin')
    OR affiliate_id IN (SELECT id FROM public.affiliates WHERE user_id = auth.uid())
  );
CREATE TRIGGER affiliate_withdrawals_touch BEFORE UPDATE ON public.affiliate_withdrawals
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE INDEX IF NOT EXISTS idx_affiliate_withdrawals_aff ON public.affiliate_withdrawals(affiliate_id);

-- ============ FUNCTIONS ============

-- Commission accrual: when a 'fee' transaction is recorded for a match,
-- credit each referred player's affiliate with commission_pct of their half of the fee.
CREATE OR REPLACE FUNCTION public.accrue_affiliate_commission()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  m RECORD;
  fee_abs BIGINT;
  player_share BIGINT;
  p RECORD;
  aff RECORD;
  commission BIGINT;
BEGIN
  IF NEW.type <> 'fee' OR NEW.match_id IS NULL THEN RETURN NEW; END IF;
  SELECT * INTO m FROM public.matches WHERE id = NEW.match_id;
  IF NOT FOUND OR m.opponent_id IS NULL THEN RETURN NEW; END IF;

  fee_abs := abs(NEW.amount_kobo);
  player_share := fee_abs / 2; -- both players contributed equally to the rake

  FOR p IN
    SELECT id FROM public.profiles
    WHERE id IN (m.host_id, m.opponent_id)
      AND referred_by_affiliate_id IS NOT NULL
  LOOP
    SELECT * INTO aff FROM public.affiliates
      WHERE id = (SELECT referred_by_affiliate_id FROM public.profiles WHERE id = p.id)
        AND status = 'active';
    IF FOUND THEN
      commission := floor(player_share * aff.commission_pct / 100.0)::BIGINT;
      IF commission > 0 THEN
        INSERT INTO public.commission_ledger
          (affiliate_id, referred_user_id, match_id, platform_revenue_kobo, commission_kobo, commission_pct_snapshot)
        VALUES (aff.id, p.id, m.id, player_share, commission, aff.commission_pct)
        ON CONFLICT (affiliate_id, referred_user_id, match_id) DO NOTHING;

        INSERT INTO public.notifications(user_id, title, body)
        VALUES (aff.user_id, 'Commission earned',
                'You earned ₦' || (commission/100)::TEXT || ' from a referred player.');
      END IF;
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_accrue_affiliate_commission ON public.transactions;
CREATE TRIGGER trg_accrue_affiliate_commission
  AFTER INSERT ON public.transactions
  FOR EACH ROW WHEN (NEW.type = 'fee')
  EXECUTE FUNCTION public.accrue_affiliate_commission();

-- Attach referral code from raw_user_meta_data when a user signs up.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_username TEXT;
  v_seed TEXT;
  v_base TEXT;
  v_attempt INT := 0;
  v_ref_code CITEXT;
  v_aff RECORD;
BEGIN
  v_base := COALESCE(
    NEW.raw_user_meta_data->>'username',
    split_part(COALESCE(NEW.email, ''), '@', 1),
    'player'
  );
  v_base := regexp_replace(lower(v_base), '[^a-z0-9_]', '', 'g');
  IF v_base = '' THEN v_base := 'player'; END IF;
  v_username := v_base;
  WHILE EXISTS (SELECT 1 FROM public.profiles WHERE username = v_username) LOOP
    v_attempt := v_attempt + 1;
    v_username := v_base || floor(random() * 9000 + 1000)::TEXT;
    IF v_attempt > 8 THEN
      v_username := v_base || substring(NEW.id::TEXT, 1, 8);
      EXIT;
    END IF;
  END LOOP;
  v_seed := substring(md5(NEW.id::TEXT), 1, 12);

  v_ref_code := NULLIF(trim(NEW.raw_user_meta_data->>'ref_code'), '')::CITEXT;
  IF v_ref_code IS NOT NULL THEN
    SELECT * INTO v_aff FROM public.affiliates
      WHERE code = v_ref_code AND status = 'active' AND user_id <> NEW.id;
    IF NOT FOUND THEN v_ref_code := NULL; END IF;
  END IF;

  INSERT INTO public.profiles (id, username, avatar_seed, email, phone, full_name,
                               referred_by_affiliate_id, referred_by_code)
  VALUES (
    NEW.id, v_username, v_seed, NEW.email, NEW.phone,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name'),
    CASE WHEN v_aff.id IS NOT NULL THEN v_aff.id ELSE NULL END,
    v_ref_code
  );

  IF v_aff.id IS NOT NULL THEN
    INSERT INTO public.affiliate_referrals(affiliate_id, user_id, code)
      VALUES (v_aff.id, NEW.id, v_aff.code)
      ON CONFLICT (user_id) DO NOTHING;
    INSERT INTO public.notifications(user_id, title, body)
      VALUES (v_aff.user_id, 'New signup', 'A new user signed up with your referral code.');
  END IF;

  INSERT INTO public.wallets (user_id, balance_kobo) VALUES (NEW.id, 0);
  INSERT INTO public.user_stats (user_id) VALUES (NEW.id);
  RETURN NEW;
END;
$$;

-- Claim admin role for support@esnaked.com on confirmed sign-in.
CREATE OR REPLACE FUNCTION public.claim_support_admin()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_email TEXT;
  v_confirmed TIMESTAMPTZ;
BEGIN
  IF v_uid IS NULL THEN RETURN FALSE; END IF;
  SELECT lower(email), email_confirmed_at INTO v_email, v_confirmed
    FROM auth.users WHERE id = v_uid;
  IF v_email <> 'support@esnaked.com' OR v_confirmed IS NULL THEN RETURN FALSE; END IF;
  INSERT INTO public.user_roles (user_id, role) VALUES (v_uid, 'admin')
    ON CONFLICT (user_id, role) DO NOTHING;
  RETURN TRUE;
END;
$$;

-- Affiliate withdrawal request
CREATE OR REPLACE FUNCTION public.affiliate_request_withdrawal(_amount BIGINT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_aff RECORD;
  v_earned BIGINT;
  v_paid BIGINT;
  v_avail BIGINT;
  v_id UUID;
  v_admin RECORD;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF _amount <= 0 THEN RAISE EXCEPTION 'Amount must be positive'; END IF;
  SELECT * INTO v_aff FROM public.affiliates WHERE user_id = v_uid;
  IF NOT FOUND OR v_aff.status <> 'active' THEN RAISE EXCEPTION 'Affiliate account not active'; END IF;
  IF v_aff.bank_name IS NULL OR v_aff.account_number IS NULL OR v_aff.account_name IS NULL THEN
    RAISE EXCEPTION 'Add your bank details first';
  END IF;
  SELECT COALESCE(SUM(commission_kobo),0) INTO v_earned FROM public.commission_ledger WHERE affiliate_id = v_aff.id;
  SELECT COALESCE(SUM(amount_kobo),0) INTO v_paid FROM public.affiliate_withdrawals
    WHERE affiliate_id = v_aff.id AND status IN ('pending','approved','paid');
  v_avail := v_earned - v_paid;
  IF _amount > v_avail THEN RAISE EXCEPTION 'Insufficient available balance'; END IF;

  INSERT INTO public.affiliate_withdrawals(affiliate_id, amount_kobo, bank_name, account_number, account_name)
    VALUES (v_aff.id, _amount, v_aff.bank_name, v_aff.account_number, v_aff.account_name)
    RETURNING id INTO v_id;

  FOR v_admin IN SELECT user_id FROM public.user_roles WHERE role = 'admin' LOOP
    INSERT INTO public.notifications(user_id, title, body)
      VALUES (v_admin.user_id, 'Affiliate withdrawal request',
              v_aff.full_name || ' requested ₦' || (_amount/100)::TEXT);
  END LOOP;
  RETURN v_id;
END;
$$;

-- Admin process withdrawal
CREATE OR REPLACE FUNCTION public.affiliate_process_withdrawal(_wid UUID, _approve BOOLEAN, _note TEXT, _ref TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin UUID := auth.uid();
  w RECORD;
  v_aff RECORD;
  v_new_status public.affiliate_withdrawal_status;
BEGIN
  IF v_admin IS NULL OR NOT public.has_role(v_admin,'admin') THEN RAISE EXCEPTION 'Forbidden'; END IF;
  SELECT * INTO w FROM public.affiliate_withdrawals WHERE id = _wid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Withdrawal not found'; END IF;
  IF w.status <> 'pending' THEN RAISE EXCEPTION 'Already processed'; END IF;
  v_new_status := CASE WHEN _approve THEN 'paid'::public.affiliate_withdrawal_status
                       ELSE 'rejected'::public.affiliate_withdrawal_status END;
  UPDATE public.affiliate_withdrawals
    SET status = v_new_status, admin_note = _note, processed_by = v_admin,
        processed_at = now(), transaction_ref = _ref
    WHERE id = _wid;
  SELECT * INTO v_aff FROM public.affiliates WHERE id = w.affiliate_id;
  INSERT INTO public.notifications(user_id, title, body)
    VALUES (v_aff.user_id,
            CASE WHEN _approve THEN 'Withdrawal paid' ELSE 'Withdrawal rejected' END,
            '₦' || (w.amount_kobo/100)::TEXT || COALESCE(' — ' || _note, ''));
  INSERT INTO public.audit_log(actor_id, action, target_table, target_id, details)
    VALUES (v_admin, 'affiliate_withdrawal_' || v_new_status::text,
            'affiliate_withdrawals', _wid::text,
            jsonb_build_object('amount', w.amount_kobo, 'ref', _ref));
END;
$$;

-- Public click recorder (called from server route)
CREATE OR REPLACE FUNCTION public.affiliate_record_click(_code CITEXT, _ip_hash TEXT, _ua TEXT, _ref TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_aff_id UUID;
BEGIN
  SELECT id INTO v_aff_id FROM public.affiliates WHERE code = _code AND status = 'active';
  INSERT INTO public.affiliate_clicks(code, affiliate_id, ip_hash, user_agent, referer)
    VALUES (_code, v_aff_id, _ip_hash, _ua, _ref);
END;
$$;

GRANT EXECUTE ON FUNCTION public.affiliate_request_withdrawal(BIGINT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.affiliate_process_withdrawal(UUID, BOOLEAN, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_support_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.affiliate_record_click(CITEXT, TEXT, TEXT, TEXT) TO service_role;
