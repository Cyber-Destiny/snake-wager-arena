
-- payment_intents
CREATE TYPE payment_intent_type AS ENUM ('deposit','withdraw');
CREATE TYPE payment_intent_status AS ENUM ('pending','success','failed','reversed');

CREATE TABLE public.payment_intents (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type payment_intent_type NOT NULL,
  amount_kobo BIGINT NOT NULL CHECK (amount_kobo > 0),
  status payment_intent_status NOT NULL DEFAULT 'pending',
  provider TEXT NOT NULL DEFAULT 'paystack',
  provider_ref TEXT,
  meta JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX payment_intents_provider_ref_idx ON public.payment_intents(provider, provider_ref) WHERE provider_ref IS NOT NULL;
CREATE INDEX payment_intents_user_idx ON public.payment_intents(user_id, created_at DESC);

GRANT SELECT ON public.payment_intents TO authenticated;
GRANT ALL ON public.payment_intents TO service_role;
ALTER TABLE public.payment_intents ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users view own intents" ON public.payment_intents FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'));
CREATE TRIGGER pi_touch_updated BEFORE UPDATE ON public.payment_intents FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- bank_accounts
CREATE TABLE public.bank_accounts (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  bank_code TEXT NOT NULL,
  bank_name TEXT NOT NULL,
  account_number TEXT NOT NULL,
  account_name TEXT NOT NULL,
  recipient_code TEXT,
  is_default BOOLEAN NOT NULL DEFAULT TRUE,
  verified_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, bank_code, account_number)
);
GRANT SELECT, INSERT, DELETE ON public.bank_accounts TO authenticated;
GRANT ALL ON public.bank_accounts TO service_role;
ALTER TABLE public.bank_accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users view own banks" ON public.bank_accounts FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users add own banks" ON public.bank_accounts FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users delete own banks" ON public.bank_accounts FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- kyc_verifications (BVN hashed, never raw)
CREATE TABLE public.kyc_verifications (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  bvn_hash TEXT NOT NULL,
  bvn_last4 TEXT,
  first_name TEXT,
  last_name TEXT,
  dob DATE,
  status TEXT NOT NULL DEFAULT 'pending',
  provider TEXT NOT NULL DEFAULT 'paystack',
  provider_ref TEXT,
  meta JSONB NOT NULL DEFAULT '{}'::jsonb,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX kyc_user_idx ON public.kyc_verifications(user_id, created_at DESC);

GRANT SELECT ON public.kyc_verifications TO authenticated;
GRANT ALL ON public.kyc_verifications TO service_role;
ALTER TABLE public.kyc_verifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users view own kyc" ON public.kyc_verifications FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'));

-- app_config for feature flags
CREATE TABLE public.app_config (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT ON public.app_config TO authenticated;
GRANT ALL ON public.app_config TO service_role;
ALTER TABLE public.app_config ENABLE ROW LEVEL SECURITY;
CREATE POLICY "All can read config" ON public.app_config FOR SELECT TO authenticated USING (true);

INSERT INTO public.app_config (key, value) VALUES
  ('paystack_live_enabled', 'false'::jsonb),
  ('withdrawal_daily_cap_kobo', '50000000'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- transactions: add payment_intent_id
ALTER TABLE public.transactions ADD COLUMN payment_intent_id UUID REFERENCES public.payment_intents(id) ON DELETE SET NULL;
CREATE INDEX transactions_payment_intent_idx ON public.transactions(payment_intent_id) WHERE payment_intent_id IS NOT NULL;

-- withdrawal_requests: add payment_intent_id, transfer_code
ALTER TABLE public.withdrawal_requests
  ADD COLUMN payment_intent_id UUID REFERENCES public.payment_intents(id) ON DELETE SET NULL,
  ADD COLUMN transfer_code TEXT,
  ADD COLUMN bank_code TEXT,
  ADD COLUMN recipient_code TEXT;
CREATE INDEX withdrawal_transfer_code_idx ON public.withdrawal_requests(transfer_code) WHERE transfer_code IS NOT NULL;
