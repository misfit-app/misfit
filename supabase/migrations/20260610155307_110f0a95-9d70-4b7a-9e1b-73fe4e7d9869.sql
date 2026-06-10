
-- Scope anon guest policies by session_id read from request header.
-- PostgREST exposes per-request headers via current_setting('request.header.<name>', true).
-- The client sets 'x-session-id' to the device's misfit_session_id.

-- profiles
DROP POLICY IF EXISTS "profiles guest rw" ON public.profiles;
CREATE POLICY "profiles guest rw" ON public.profiles
  FOR ALL TO anon
  USING (user_id IS NULL AND session_id = current_setting('request.header.x-session-id', true))
  WITH CHECK (user_id IS NULL AND session_id = current_setting('request.header.x-session-id', true));

-- analysis_features
DROP POLICY IF EXISTS "analysis guest rw" ON public.analysis_features;
CREATE POLICY "analysis guest rw" ON public.analysis_features
  FOR ALL TO anon
  USING (user_id IS NULL AND session_id = current_setting('request.header.x-session-id', true))
  WITH CHECK (user_id IS NULL AND session_id = current_setting('request.header.x-session-id', true));

-- wardrobe_items
DROP POLICY IF EXISTS "wardrobe guest rw" ON public.wardrobe_items;
CREATE POLICY "wardrobe guest rw" ON public.wardrobe_items
  FOR ALL TO anon
  USING (user_id IS NULL AND session_id = current_setting('request.header.x-session-id', true))
  WITH CHECK (user_id IS NULL AND session_id = current_setting('request.header.x-session-id', true));

-- generated_outfits
DROP POLICY IF EXISTS "outfits guest rw" ON public.generated_outfits;
CREATE POLICY "outfits guest rw" ON public.generated_outfits
  FOR ALL TO anon
  USING (user_id IS NULL AND session_id = current_setting('request.header.x-session-id', true))
  WITH CHECK (user_id IS NULL AND session_id = current_setting('request.header.x-session-id', true));

-- shopping_list_items
DROP POLICY IF EXISTS "shopping guest rw" ON public.shopping_list_items;
CREATE POLICY "shopping guest rw" ON public.shopping_list_items
  FOR ALL TO anon
  USING (user_id IS NULL AND session_id = current_setting('request.header.x-session-id', true))
  WITH CHECK (user_id IS NULL AND session_id = current_setting('request.header.x-session-id', true));

-- feedback
DROP POLICY IF EXISTS "feedback guest rw" ON public.feedback;
CREATE POLICY "feedback guest rw" ON public.feedback
  FOR ALL TO anon
  USING (user_id IS NULL AND session_id = current_setting('request.header.x-session-id', true))
  WITH CHECK (user_id IS NULL AND session_id = current_setting('request.header.x-session-id', true));
