
-- Profiles: own row only (server uses service role for cross-user reads)
DROP POLICY IF EXISTS "Profiles are viewable by authenticated users" ON public.profiles;
CREATE POLICY "Users view own profile"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

-- Matches: participant, admin, or open public match
DROP POLICY IF EXISTS "Matches are viewable by authenticated users" ON public.matches;
CREATE POLICY "Matches visible to participants, admins, and open lobby"
  ON public.matches FOR SELECT
  TO authenticated
  USING (
    auth.uid() = host_id
    OR auth.uid() = opponent_id
    OR public.has_role(auth.uid(), 'admin')
    OR (status = 'open' AND visibility = 'public')
  );

-- User stats: own row only
DROP POLICY IF EXISTS "Stats are viewable by authenticated users" ON public.user_stats;
CREATE POLICY "Users view own stats"
  ON public.user_stats FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'));
