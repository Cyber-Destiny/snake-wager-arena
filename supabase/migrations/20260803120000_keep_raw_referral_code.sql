-- Keep the raw referral code on the profile even when no local affiliate matches.
--
-- partners.esnaked.com (Neon Postgres) is the system of record for creator
-- payouts, and its affiliates do not exist in this database. The previous
-- version of handle_new_user cleared referred_by_code whenever the code failed
-- to resolve against public.affiliates, which discarded the attribution for
-- every Neon-only creator and left their dashboards permanently empty.
--
-- We now store the code as captured. referred_by_affiliate_id still only gets
-- set for a local affiliate, so the Supabase-side affiliate_referrals flow is
-- unchanged; the code column simply stops throwing away information the
-- application layer needs to mirror the signup to the portal.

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
  v_aff_id UUID := NULL;
  v_aff_user_id UUID := NULL;
  v_aff_code CITEXT := NULL;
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

  -- Discard anything that is not a plausible referral code, so this column
  -- cannot be used to smuggle arbitrary text out of signup metadata.
  IF v_ref_code IS NOT NULL AND v_ref_code !~ '^[a-zA-Z0-9_-]{2,40}$' THEN
    v_ref_code := NULL;
  END IF;

  IF v_ref_code IS NOT NULL THEN
    SELECT id, user_id, code
      INTO v_aff_id, v_aff_user_id, v_aff_code
      FROM public.affiliates
      WHERE code = v_ref_code AND status = 'active' AND user_id <> NEW.id;
    -- Deliberately no longer clears v_ref_code when v_aff_id IS NULL: the code
    -- may belong to an affiliate that only exists in the Neon portal.
  END IF;

  INSERT INTO public.profiles (id, username, avatar_seed, email, phone, full_name,
                               referred_by_affiliate_id, referred_by_code)
  VALUES (
    NEW.id, v_username, v_seed, NEW.email, NEW.phone,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name'),
    v_aff_id,
    v_ref_code
  );

  IF v_aff_id IS NOT NULL THEN
    INSERT INTO public.affiliate_referrals(affiliate_id, user_id, code)
      VALUES (v_aff_id, NEW.id, v_aff_code)
      ON CONFLICT (user_id) DO NOTHING;
    INSERT INTO public.notifications(user_id, title, body)
      VALUES (v_aff_user_id, 'New signup', 'A new user signed up with your referral code.');
  END IF;

  INSERT INTO public.wallets (user_id, balance_kobo) VALUES (NEW.id, 0);
  INSERT INTO public.user_stats (user_id) VALUES (NEW.id);
  RETURN NEW;
END;
$$;
