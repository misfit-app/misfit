
-- Shared updated_at trigger
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$ LANGUAGE plpgsql SET search_path = public;

-- profiles
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id text NOT NULL,
  user_id uuid NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  language text,
  user_gender text,
  has_completed_onboarding boolean DEFAULT false,
  data jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX profiles_session_idx ON public.profiles(session_id);
CREATE INDEX profiles_user_idx ON public.profiles(user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO anon, authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "profiles guest rw" ON public.profiles FOR ALL TO anon USING (user_id IS NULL) WITH CHECK (user_id IS NULL);
CREATE POLICY "profiles user rw" ON public.profiles FOR ALL TO authenticated USING (user_id = auth.uid() OR user_id IS NULL) WITH CHECK (user_id = auth.uid() OR user_id IS NULL);
CREATE TRIGGER profiles_touch BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- analysis_features (colour + kibbe combined)
CREATE TABLE public.analysis_features (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id text NOT NULL,
  user_id uuid NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  colour jsonb,
  kibbe jsonb,
  meaning jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX analysis_session_idx ON public.analysis_features(session_id);
CREATE INDEX analysis_user_idx ON public.analysis_features(user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.analysis_features TO anon, authenticated;
GRANT ALL ON public.analysis_features TO service_role;
ALTER TABLE public.analysis_features ENABLE ROW LEVEL SECURITY;
CREATE POLICY "analysis guest rw" ON public.analysis_features FOR ALL TO anon USING (user_id IS NULL) WITH CHECK (user_id IS NULL);
CREATE POLICY "analysis user rw" ON public.analysis_features FOR ALL TO authenticated USING (user_id = auth.uid() OR user_id IS NULL) WITH CHECK (user_id = auth.uid() OR user_id IS NULL);
CREATE TRIGGER analysis_touch BEFORE UPDATE ON public.analysis_features FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- wardrobe_items
CREATE TABLE public.wardrobe_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id text NOT NULL,
  user_id uuid NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  client_id text,
  item jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX wardrobe_session_idx ON public.wardrobe_items(session_id);
CREATE INDEX wardrobe_user_idx ON public.wardrobe_items(user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wardrobe_items TO anon, authenticated;
GRANT ALL ON public.wardrobe_items TO service_role;
ALTER TABLE public.wardrobe_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "wardrobe guest rw" ON public.wardrobe_items FOR ALL TO anon USING (user_id IS NULL) WITH CHECK (user_id IS NULL);
CREATE POLICY "wardrobe user rw" ON public.wardrobe_items FOR ALL TO authenticated USING (user_id = auth.uid() OR user_id IS NULL) WITH CHECK (user_id = auth.uid() OR user_id IS NULL);
CREATE TRIGGER wardrobe_touch BEFORE UPDATE ON public.wardrobe_items FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- generated_outfits
CREATE TABLE public.generated_outfits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id text NOT NULL,
  user_id uuid NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  client_id text,
  anchor_item_id text,
  direction text,
  weather_category text,
  outfit_score numeric,
  hero_image_url text,
  suggested_items jsonb,
  outfit_data jsonb,
  is_saved boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX outfits_session_idx ON public.generated_outfits(session_id);
CREATE INDEX outfits_user_idx ON public.generated_outfits(user_id);
CREATE INDEX outfits_saved_idx ON public.generated_outfits(is_saved);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.generated_outfits TO anon, authenticated;
GRANT ALL ON public.generated_outfits TO service_role;
ALTER TABLE public.generated_outfits ENABLE ROW LEVEL SECURITY;
CREATE POLICY "outfits guest rw" ON public.generated_outfits FOR ALL TO anon USING (user_id IS NULL) WITH CHECK (user_id IS NULL);
CREATE POLICY "outfits user rw" ON public.generated_outfits FOR ALL TO authenticated USING (user_id = auth.uid() OR user_id IS NULL) WITH CHECK (user_id = auth.uid() OR user_id IS NULL);
CREATE TRIGGER outfits_touch BEFORE UPDATE ON public.generated_outfits FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- shopping_list_items
CREATE TABLE public.shopping_list_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id text NOT NULL,
  user_id uuid NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  client_id text,
  item jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX shopping_session_idx ON public.shopping_list_items(session_id);
CREATE INDEX shopping_user_idx ON public.shopping_list_items(user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shopping_list_items TO anon, authenticated;
GRANT ALL ON public.shopping_list_items TO service_role;
ALTER TABLE public.shopping_list_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "shopping guest rw" ON public.shopping_list_items FOR ALL TO anon USING (user_id IS NULL) WITH CHECK (user_id IS NULL);
CREATE POLICY "shopping user rw" ON public.shopping_list_items FOR ALL TO authenticated USING (user_id = auth.uid() OR user_id IS NULL) WITH CHECK (user_id = auth.uid() OR user_id IS NULL);
CREATE TRIGGER shopping_touch BEFORE UPDATE ON public.shopping_list_items FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- feedback
CREATE TABLE public.feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id text NOT NULL,
  user_id uuid NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text,
  payload jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX feedback_session_idx ON public.feedback(session_id);
CREATE INDEX feedback_user_idx ON public.feedback(user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.feedback TO anon, authenticated;
GRANT ALL ON public.feedback TO service_role;
ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;
CREATE POLICY "feedback guest rw" ON public.feedback FOR ALL TO anon USING (user_id IS NULL) WITH CHECK (user_id IS NULL);
CREATE POLICY "feedback user rw" ON public.feedback FOR ALL TO authenticated USING (user_id = auth.uid() OR user_id IS NULL) WITH CHECK (user_id = auth.uid() OR user_id IS NULL);
CREATE TRIGGER feedback_touch BEFORE UPDATE ON public.feedback FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Claim guest data: attach all rows with given session_id to the authenticated user.
CREATE OR REPLACE FUNCTION public.claim_guest_data(p_session_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'must be authenticated'; END IF;
  IF p_session_id IS NULL OR length(p_session_id) = 0 THEN RETURN; END IF;
  UPDATE public.profiles            SET user_id = uid WHERE session_id = p_session_id AND user_id IS NULL;
  UPDATE public.analysis_features   SET user_id = uid WHERE session_id = p_session_id AND user_id IS NULL;
  UPDATE public.wardrobe_items      SET user_id = uid WHERE session_id = p_session_id AND user_id IS NULL;
  UPDATE public.generated_outfits   SET user_id = uid WHERE session_id = p_session_id AND user_id IS NULL;
  UPDATE public.shopping_list_items SET user_id = uid WHERE session_id = p_session_id AND user_id IS NULL;
  UPDATE public.feedback            SET user_id = uid WHERE session_id = p_session_id AND user_id IS NULL;
END;
$$;
GRANT EXECUTE ON FUNCTION public.claim_guest_data(text) TO authenticated;
