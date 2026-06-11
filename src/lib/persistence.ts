// Thin, fire-and-forget persistence helpers. Every call is wrapped so a
// backend failure NEVER blocks the UI — errors are logged to console only.
// Local React state remains the source of truth during a session; this
// module mirrors it to Lovable Cloud for durability and cross-device sync
// after sign-in.

import { supabase } from "@/integrations/supabase/client";
import { getSessionId } from "./session";

// Attach the device session id as an HTTP header on every PostgREST request so
// RLS policies can scope guest rows to one device. The header object is shared
// across requests; setting it once at module load is sufficient.
if (typeof window !== "undefined") {
  try {
    const sid = getSessionId();
    const rest: any = (supabase as any).rest;
    if (rest && rest.headers) rest.headers["x-session-id"] = sid;
  } catch (e) {
    console.warn("[persistence] failed to attach x-session-id header:", e);
  }
}

async function getScope(): Promise<{ session_id: string; user_id: string | null }> {
  const session_id = getSessionId();
  try {
    const { data } = await supabase.auth.getUser();
    return { session_id, user_id: data?.user?.id ?? null };
  } catch {
    return { session_id, user_id: null };
  }
}

function scopeQuery(q: any, scope: { session_id: string; user_id: string | null }) {
  return scope.user_id
    ? q.eq("user_id", scope.user_id)
    : q.is("user_id", null).eq("session_id", scope.session_id);
}

async function safe<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (e) {
    console.warn("[persistence] failed:", e);
    return null;
  }
}

// ---------- Profile ----------
export function savePersistedProfile(patch: {
  language?: string;
  user_gender?: string | null;
  has_completed_onboarding?: boolean;
  data?: Record<string, unknown>;
}) {
  void safe(async () => {
    const { session_id } = ctx();
    // Upsert by (session_id, user_id) — use simple find-or-insert.
    const { data: existing } = await supabase
      .from("profiles")
      .select("id")
      .eq("session_id", session_id)
      .is("user_id", null)
      .maybeSingle();
    if (existing?.id) {
      await supabase.from("profiles").update(patch as any).eq("id", existing.id);
    } else {
      await supabase.from("profiles").insert({ session_id, ...patch } as any);
    }
  });
}

// ---------- Analysis (colour + kibbe + meaning) ----------
export function savePersistedAnalysis(patch: {
  colour?: unknown;
  kibbe?: unknown;
  meaning?: unknown;
}) {
  void safe(async () => {
    const { session_id } = ctx();
    const { data: existing } = await supabase
      .from("analysis_features")
      .select("id")
      .eq("session_id", session_id)
      .is("user_id", null)
      .maybeSingle();
    if (existing?.id) {
      await supabase.from("analysis_features").update(patch as any).eq("id", existing.id);
    } else {
      await supabase.from("analysis_features").insert({ session_id, ...patch } as any);
    }
  });
}

// ---------- Wardrobe ----------
export function savePersistedWardrobeItem(item: { id: string; [k: string]: unknown }) {
  void safe(async () => {
    const { session_id } = ctx();
    const { data: existing } = await supabase
      .from("wardrobe_items")
      .select("id")
      .eq("session_id", session_id)
      .eq("client_id", item.id)
      .is("user_id", null)
      .maybeSingle();
    if (existing?.id) {
      await supabase.from("wardrobe_items").update({ item } as any).eq("id", existing.id);
    } else {
      await supabase
        .from("wardrobe_items")
        .insert({ session_id, client_id: item.id, item } as any);
    }
  });
}

export function deletePersistedWardrobeItem(clientId: string) {
  void safe(async () => {
    const { session_id } = ctx();
    await supabase
      .from("wardrobe_items")
      .delete()
      .eq("session_id", session_id)
      .eq("client_id", clientId);
  });
}

// ---------- Outfits ----------
export function savePersistedOutfit(outfit: {
  id: string;
  anchorItemId?: string | null;
  direction?: string;
  weatherCategory?: string;
  outfitScore?: number;
  heroImageUrl?: string;
  suggestedItems?: unknown;
  isSaved?: boolean;
  [k: string]: unknown;
}) {
  void safe(async () => {
    const { session_id } = ctx();
    const row = {
      session_id,
      client_id: outfit.id,
      anchor_item_id: outfit.anchorItemId ?? null,
      direction: outfit.direction ?? null,
      weather_category: outfit.weatherCategory ?? null,
      outfit_score: outfit.outfitScore ?? null,
      hero_image_url: outfit.heroImageUrl ?? null,
      suggested_items: outfit.suggestedItems ?? null,
      outfit_data: outfit,
      is_saved: outfit.isSaved ?? false,
    };
    const { data: existing } = await supabase
      .from("generated_outfits")
      .select("id")
      .eq("session_id", session_id)
      .eq("client_id", outfit.id)
      .is("user_id", null)
      .maybeSingle();
    if (existing?.id) {
      await supabase.from("generated_outfits").update(row as any).eq("id", existing.id);
    } else {
      await supabase.from("generated_outfits").insert(row as any);
    }
  });
}

export function setOutfitSavedFlag(clientId: string, isSaved: boolean) {
  void safe(async () => {
    const { session_id } = ctx();
    await supabase
      .from("generated_outfits")
      .update({ is_saved: isSaved })
      .eq("session_id", session_id)
      .eq("client_id", clientId);
  });
}

// ---------- Shopping list ----------
export function savePersistedShoppingItem(item: { id: string; [k: string]: unknown }) {
  void safe(async () => {
    const { session_id } = ctx();
    const { data: existing } = await supabase
      .from("shopping_list_items")
      .select("id")
      .eq("session_id", session_id)
      .eq("client_id", item.id)
      .is("user_id", null)
      .maybeSingle();
    if (existing?.id) {
      await supabase.from("shopping_list_items").update({ item } as any).eq("id", existing.id);
    } else {
      await supabase
        .from("shopping_list_items")
        .insert({ session_id, client_id: item.id, item } as any);
    }
  });
}

export function deletePersistedShoppingItem(clientId: string) {
  void safe(async () => {
    const { session_id } = ctx();
    await supabase
      .from("shopping_list_items")
      .delete()
      .eq("session_id", session_id)
      .eq("client_id", clientId);
  });
}

// ---------- Feedback ----------
export function savePersistedFeedback(kind: string, payload: unknown) {
  void safe(async () => {
    const { session_id } = ctx();
    await supabase.from("feedback").insert({ session_id, kind, payload } as any);
  });
}

// ---------- Hydration ----------
export type HydratedSnapshot = {
  profile: { language?: string | null; user_gender?: string | null; has_completed_onboarding?: boolean | null; data?: Record<string, unknown> | null } | null;
  analysis: { colour?: unknown; kibbe?: unknown; meaning?: unknown } | null;
  wardrobe: Array<Record<string, unknown>>;
  outfits: Array<Record<string, unknown> & { isSaved?: boolean }>;
  shopping: Array<Record<string, unknown>>;
};

export async function hydrateFromCloud(): Promise<HydratedSnapshot | null> {
  return safe(async () => {
    const { session_id } = ctx();
    const { data: userData } = await supabase.auth.getUser();
    const userId = userData?.user?.id ?? null;

    console.log("[hydrate] session_id", session_id);
    console.log("[hydrate] user_id", userId);

    // Strict isolation:
    // - Guest: user_id IS NULL AND session_id = current
    // - Logged in: user_id = current auth uid
    const scope = (q: any): any =>
      userId ? q.eq("user_id", userId) : q.is("user_id", null).eq("session_id", session_id);

    const [{ data: profileRows }, { data: analysisRows }, { data: wardrobeRows }, { data: outfitRows }, { data: shoppingRows }] = await Promise.all([
      scope(supabase.from("profiles").select("*")).order("updated_at", { ascending: false }).limit(1),
      scope(supabase.from("analysis_features").select("*")).order("updated_at", { ascending: false }).limit(1),
      scope(supabase.from("wardrobe_items").select("*")).order("created_at", { ascending: false }).limit(50),
      scope(supabase.from("generated_outfits").select("*")).order("created_at", { ascending: false }).limit(50),
      scope(supabase.from("shopping_list_items").select("*")).order("created_at", { ascending: false }).limit(100),
    ]);

    console.log("[hydrate] loaded wardrobe rows", wardrobeRows);
    console.log("[hydrate] loaded outfit rows", outfitRows);
    console.log("[hydrate] loaded shopping rows", shoppingRows);

    const profile = profileRows?.[0]
      ? {
          language: profileRows[0].language,
          user_gender: profileRows[0].user_gender,
          has_completed_onboarding: profileRows[0].has_completed_onboarding,
          data: (profileRows[0].data ?? null) as Record<string, unknown> | null,
        }
      : null;

    const analysis = analysisRows?.[0]
      ? {
          colour: analysisRows[0].colour,
          kibbe: analysisRows[0].kibbe,
          meaning: analysisRows[0].meaning,
        }
      : null;

    const wardrobe = ((wardrobeRows ?? []) as any[])
      .map((r: any) => (r.item ?? null) as Record<string, unknown> | null)
      .filter((x): x is Record<string, unknown> => !!x);

    const outfits = ((outfitRows ?? []) as any[])
      .map((r: any) => {
        const o = (r.outfit_data ?? null) as Record<string, unknown> | null;
        return o ? { ...o, isSaved: r.is_saved } : null;
      })
      .filter((x): x is Record<string, unknown> & { isSaved: boolean } => !!x);

    const shopping = ((shoppingRows ?? []) as any[])
      .map((r: any) => (r.item ?? null) as Record<string, unknown> | null)
      .filter((x): x is Record<string, unknown> => !!x);


    return { profile, analysis, wardrobe, outfits, shopping };
  });
}

// ---------- Claim ----------
export async function claimGuestDataNow(): Promise<void> {
  await safe(async () => {
    const session_id = getSessionId();
    await supabase.rpc("claim_guest_data", { p_session_id: session_id });
  });
}
