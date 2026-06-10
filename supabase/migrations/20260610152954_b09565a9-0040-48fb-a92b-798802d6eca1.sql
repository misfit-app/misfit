
-- Tighten authenticated policies: drop the "OR user_id IS NULL" branch so
-- signed-in users cannot read or modify rows belonging to guest sessions.

DROP POLICY IF EXISTS "profiles user rw" ON public.profiles;
CREATE POLICY "profiles user rw" ON public.profiles
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "analysis user rw" ON public.analysis_features;
CREATE POLICY "analysis user rw" ON public.analysis_features
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "wardrobe user rw" ON public.wardrobe_items;
CREATE POLICY "wardrobe user rw" ON public.wardrobe_items
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "outfits user rw" ON public.generated_outfits;
CREATE POLICY "outfits user rw" ON public.generated_outfits
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "shopping user rw" ON public.shopping_list_items;
CREATE POLICY "shopping user rw" ON public.shopping_list_items
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "feedback user rw" ON public.feedback;
CREATE POLICY "feedback user rw" ON public.feedback
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- claim_guest_data already runs as security definer, so it continues to be
-- able to flip user_id from NULL to auth.uid() at sign-in time.
