CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_username TEXT;
  v_seed TEXT;
  v_base TEXT;
  v_attempt INT := 0;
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

  INSERT INTO public.profiles (id, username, avatar_seed, email, phone, full_name)
  VALUES (
    NEW.id,
    v_username,
    v_seed,
    NEW.email,
    NEW.phone,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name')
  );

  -- No starter bonus: new wallets begin at zero.
  INSERT INTO public.wallets (user_id, balance_kobo) VALUES (NEW.id, 0);
  INSERT INTO public.user_stats (user_id) VALUES (NEW.id);

  RETURN NEW;
END;
$function$;