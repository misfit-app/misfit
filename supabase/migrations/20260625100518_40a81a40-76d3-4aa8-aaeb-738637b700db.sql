
DROP POLICY "analysis guest rw" ON public.analysis_features;
CREATE POLICY "analysis guest rw" ON public.analysis_features
  FOR ALL
  USING (user_id IS NULL AND session_id = (current_setting('request.headers', true)::json ->> 'x-session-id'))
  WITH CHECK (user_id IS NULL AND session_id = (current_setting('request.headers', true)::json ->> 'x-session-id'));

DROP POLICY "feedback guest rw" ON public.feedback;
CREATE POLICY "feedback guest rw" ON public.feedback
  FOR ALL
  USING (user_id IS NULL AND session_id = (current_setting('request.headers', true)::json ->> 'x-session-id'))
  WITH CHECK (user_id IS NULL AND session_id = (current_setting('request.headers', true)::json ->> 'x-session-id'));

DROP POLICY "outfits guest rw" ON public.generated_outfits;
CREATE POLICY "outfits guest rw" ON public.generated_outfits
  FOR ALL
  USING (user_id IS NULL AND session_id = (current_setting('request.headers', true)::json ->> 'x-session-id'))
  WITH CHECK (user_id IS NULL AND session_id = (current_setting('request.headers', true)::json ->> 'x-session-id'));

DROP POLICY "profiles guest rw" ON public.profiles;
CREATE POLICY "profiles guest rw" ON public.profiles
  FOR ALL
  USING (user_id IS NULL AND session_id = (current_setting('request.headers', true)::json ->> 'x-session-id'))
  WITH CHECK (user_id IS NULL AND session_id = (current_setting('request.headers', true)::json ->> 'x-session-id'));

DROP POLICY "shopping guest rw" ON public.shopping_list_items;
CREATE POLICY "shopping guest rw" ON public.shopping_list_items
  FOR ALL
  USING (user_id IS NULL AND session_id = (current_setting('request.headers', true)::json ->> 'x-session-id'))
  WITH CHECK (user_id IS NULL AND session_id = (current_setting('request.headers', true)::json ->> 'x-session-id'));

DROP POLICY "wardrobe guest rw" ON public.wardrobe_items;
CREATE POLICY "wardrobe guest rw" ON public.wardrobe_items
  FOR ALL
  USING (user_id IS NULL AND session_id = (current_setting('request.headers', true)::json ->> 'x-session-id'))
  WITH CHECK (user_id IS NULL AND session_id = (current_setting('request.headers', true)::json ->> 'x-session-id'));
