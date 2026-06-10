
CREATE OR REPLACE FUNCTION public.claim_guest_data(p_session_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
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
