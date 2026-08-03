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
  IF v_ref_code IS NOT NULL AND v_ref_code !~ '^[a-zA-Z0-9_-]{2,40}$' THEN
    v_ref_code := NULL;
  END IF;
  IF v_ref_code IS NOT NULL THEN
    SELECT id, user_id, code
      INTO v_aff_id, v_aff_user_id, v_aff_code
      FROM public.affiliates
      WHERE code = v_ref_code AND status = 'active' AND user_id <> NEW.id;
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