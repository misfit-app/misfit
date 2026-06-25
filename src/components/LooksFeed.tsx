// LooksFeed — browses resolved looks from the outfit engine.
// Database is the source of truth: every card here came from the inspiration
// library, then had its pieces resolved against the user's wardrobe.
import { useCallback, useEffect, useRef, useState } from "react";
import { useT, useI18n } from "@/lib/i18n";
import { getLooksFeed } from "@/lib/inspiration/outfitEngine";
import type {
  OutfitContext,
  ResolvedLook,
  WardrobeLike,
} from "@/lib/inspiration/types";

const PAGE_SIZE = 4;
const CHARTREUSE = "#C8E600";
const BLACK = "#0D0D0D";
const OFFWHITE = "#F0F0EB";

type LooksFeedProps = {
  wardrobeItems: WardrobeLike[];
  userSeason: string | null | undefined;
  userKibbeFamily: string | null | undefined;
  anchorItem?: WardrobeLike | null;
  anchorLabel?: string | null;
  onClearAnchor?: () => void;
  onOpenLook: (look: ResolvedLook) => void;
  shoppingListCount?: number;
  onOpenShoppingList?: () => void;
};

function prettify(s: string): string {
  return String(s ?? "").replace(/_/g, " ").trim();
}

function pieceSummary(look: ResolvedLook): string {
  return look.slots
    .slice(0, 2)
    .map((s) => `${prettify(s.colour)} ${s.slot.toLowerCase()}`.trim())
    .filter(Boolean)
    .join(" + ");
}

function ownedCount(look: ResolvedLook): { owned: number; total: number } {
  const total = look.slots.length;
  const owned = look.slots.filter((s) => s.source === "wardrobe").length;
  return { owned, total };
}

function LookCard({
  look,
  onOpen,
  ctaLabel,
  ownPrefix,
  ownJoin,
  imgErrorLabel,
  imgLoadingLabel,
}: {
  look: ResolvedLook;
  onOpen: () => void;
  ctaLabel: string;
  ownPrefix: string;
  ownJoin: string;
  imgErrorLabel: string;
  imgLoadingLabel: string;
}) {
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const { owned, total } = ownedCount(look);
  const hero = look.heroImageUrl;
  const summary = pieceSummary(look);
  const vibe = prettify(look.vibe) || "a quiet look";

  return (
    <article
      style={{
        background: OFFWHITE,
        color: BLACK,
        border: `1px solid ${BLACK}`,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <div style={{ position: "relative", width: "100%", aspectRatio: "3 / 4", background: "#E4E4DE", overflow: "hidden" }}>
        {hero && !imgFailed && (
          <img
            src={hero}
            alt={vibe}
            loading="lazy"
            referrerPolicy="no-referrer"
            onLoad={() => setImgLoaded(true)}
            onError={() => setImgFailed(true)}
            style={{
              width: "100%", height: "100%", objectFit: "cover", display: "block",
              opacity: imgLoaded ? 1 : 0, transition: "opacity 220ms ease-out",
            }}
          />
        )}
        {hero && !imgFailed && !imgLoaded && (
          <>
            <div style={{
              position: "absolute", inset: 0,
              background: "linear-gradient(110deg, #E4E4DE 30%, #ECECE5 50%, #E4E4DE 70%)",
              backgroundSize: "200% 100%",
              animation: "misfit-skel 1.2s linear infinite",
            }} />
            <div style={{
              position: "absolute", left: 12, bottom: 12,
              fontFamily: '"Space Mono", monospace', fontSize: 10,
              letterSpacing: "0.1em", textTransform: "uppercase", color: "#666",
            }}>{imgLoadingLabel}</div>
          </>
        )}
        {(!hero || imgFailed) && (
          <div style={{
            position: "absolute", inset: 0, padding: 16, gap: 6,
            display: "flex", flexDirection: "column",
            alignItems: "flex-start", justifyContent: "flex-end",
            background: "linear-gradient(180deg, #ECECE5 0%, #DEDED7 100%)", color: BLACK,
          }}>
            <div style={{ fontFamily: '"DM Serif Display", serif', fontStyle: "italic", fontSize: 22, lineHeight: 1.1 }}>{vibe}</div>
            {summary && <div style={{ fontFamily: '"Space Grotesk", sans-serif', fontSize: 12, color: "#3A3A3A" }}>{summary}</div>}
            <div style={{ marginTop: 4, fontFamily: '"Space Mono", monospace', fontSize: 10, letterSpacing: "0.1em", textTransform: "uppercase", color: "#666" }}>{imgErrorLabel}</div>
          </div>
        )}

        <div style={{
          position: "absolute", top: 12, left: 12, background: CHARTREUSE, color: BLACK,
          fontFamily: '"Space Mono", monospace', fontSize: 11, letterSpacing: "0.08em",
          textTransform: "uppercase", padding: "5px 10px", borderRadius: 999,
          fontWeight: 700, lineHeight: 1,
        }}>{ownPrefix} {owned} {ownJoin} {total}</div>
      </div>

      <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {look.kibbeAffinity.slice(0, 3).map((k) => (
            <span key={k} style={{
              fontFamily: '"Space Mono", monospace', fontSize: 10, letterSpacing: "0.1em",
              textTransform: "uppercase", padding: "3px 8px", border: `1px solid ${BLACK}`,
              color: BLACK, background: "transparent", lineHeight: 1.4,
            }}>{k}</span>
          ))}
        </div>
        <div style={{ fontFamily: '"DM Serif Display", serif', fontStyle: "italic", fontSize: 26, lineHeight: 1.1, color: BLACK }}>{vibe}</div>
        <div style={{ fontFamily: '"Space Grotesk", sans-serif', fontSize: 13, color: "#3A3A3A", lineHeight: 1.4 }}>{summary}</div>
        <button onClick={onOpen} style={{
          marginTop: 6, alignSelf: "flex-start", background: BLACK, color: OFFWHITE,
          fontFamily: '"Space Grotesk", sans-serif', fontWeight: 600, fontSize: 13,
          letterSpacing: "0.04em", textTransform: "lowercase", padding: "10px 16px",
          border: "none", borderRadius: 0, cursor: "pointer",
          display: "inline-flex", alignItems: "center", gap: 8,
        }}>{ctaLabel} <span aria-hidden>→</span></button>
      </div>
    </article>
  );
}

export function LooksFeed({
  wardrobeItems, userSeason, userKibbeFamily,
  anchorItem, anchorLabel, onClearAnchor,
  onOpenLook, shoppingListCount = 0, onOpenShoppingList,
}: LooksFeedProps) {
  const t = useT();
  const { lang } = useI18n();
  const isPt = lang === "pt-BR";

  const [requestedLimit, setRequestedLimit] = useState(PAGE_SIZE);
  const [rows, setRows] = useState<ResolvedLook[] | null>(null);
  const [loading, setLoading] = useState(false);
  const reqIdRef = useRef(0);

  const seasonNorm = String(userSeason ?? "").trim().toLowerCase();
  const kibbeNorm = String(userKibbeFamily ?? "").trim().toLowerCase();
  const anchorKey = anchorItem ? `${anchorItem.id}|${anchorItem.category}|${anchorItem.colour}` : "";

  useEffect(() => {
    setRequestedLimit(PAGE_SIZE);
    setRows(null);
  }, [seasonNorm, kibbeNorm, anchorKey]);

  const ctx: OutfitContext = { season: seasonNorm, kibbeFamily: kibbeNorm };
  const ctxKey = `${ctx.season}|${ctx.kibbeFamily}`;

  const fetchLooks = useCallback(async () => {
    if (!kibbeNorm || !seasonNorm) { setRows([]); return; }
    const reqId = ++reqIdRef.current;
    setLoading(true);
    try {
      const looks = await getLooksFeed({
        wardrobe: wardrobeItems,
        ctx,
        limit: requestedLimit,
      });
      if (reqId !== reqIdRef.current) return;
      // Anchor mode: keep only looks whose pieces include the anchor's slot.
      // The wardrobe-first matcher will already pick the anchor for that slot
      // when it's the best colour match.
      const filtered = anchorItem
        ? looks.filter((l) =>
            l.slots.some((s) =>
              s.source === "wardrobe" && s.itemId === anchorItem.id,
            ),
          )
        : looks;
      setRows(filtered);
    } catch (e) {
      console.warn("[LooksFeed] getLooksFeed failed", e);
      if (reqId === reqIdRef.current) setRows([]);
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctxKey, anchorKey, requestedLimit, wardrobeItems]);

  useEffect(() => { fetchLooks(); }, [fetchLooks]);

  const visibleRows = rows ?? null;
  const hasMore = (rows?.length ?? 0) >= requestedLimit;

  const seasonLabel = String(userSeason ?? "").replace(/_/g, " ").trim() || (isPt ? "estação" : "season");
  const kibbeLabel = String(userKibbeFamily ?? "").replace(/_/g, " ").trim() || "kibbe";
  const copy = isPt
    ? { zero: `seu edit ${seasonLabel} · ${kibbeLabel} ainda está crescendo.`, showMore: t("looks.showMore") }
    : { zero: `your ${seasonLabel} · ${kibbeLabel} edit is still growing.`, showMore: t("looks.showMore") };

  const headerTitle = anchorLabel
    ? t("looks.headerAnchor").replace("{item}", anchorLabel)
    : t("looks.title");

  return (
    <div style={{ minHeight: "100vh", background: BLACK, color: OFFWHITE, padding: "24px 16px 100px" }}>
      <style>{`@keyframes misfit-skel { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }`}</style>

      <header style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 6 }}>
          <div style={{
            fontFamily: '"Space Mono", monospace', fontSize: 11,
            letterSpacing: "0.12em", textTransform: "uppercase", color: CHARTREUSE,
          }}>{t("looks.eyebrow")}</div>
          {onOpenShoppingList && (
            <button onClick={onOpenShoppingList} aria-label={t("looks.shoppingList")} style={{
              background: "transparent", border: `1px solid ${CHARTREUSE}`, color: CHARTREUSE,
              fontFamily: '"Space Mono", monospace', fontSize: 10, letterSpacing: "0.12em",
              textTransform: "uppercase", padding: "5px 10px", borderRadius: 0, cursor: "pointer", lineHeight: 1,
            }}>{t("looks.shoppingList")} ({shoppingListCount})</button>
          )}
        </div>
        <h1 style={{
          fontFamily: '"DM Serif Display", serif', fontStyle: "italic",
          fontSize: 36, lineHeight: 1.05, color: OFFWHITE, margin: 0,
        }}>{headerTitle}</h1>
        <p style={{
          fontFamily: '"Space Grotesk", sans-serif', fontSize: 13,
          color: "#B5B5AE", marginTop: 8, maxWidth: 360,
        }}>{t("looks.subtitle")}</p>
        {anchorItem && onClearAnchor && (
          <button onClick={onClearAnchor} style={{
            marginTop: 12, background: "transparent", color: CHARTREUSE,
            fontFamily: '"Space Mono", monospace', fontSize: 11, letterSpacing: "0.12em",
            textTransform: "uppercase", padding: "8px 12px",
            border: `1px solid ${CHARTREUSE}`, borderRadius: 0, cursor: "pointer",
          }}>× {t("looks.clearAnchor")}</button>
        )}
      </header>

      {(rows === null || loading) && (
        <div style={{
          fontFamily: '"Space Mono", monospace', fontSize: 11, letterSpacing: "0.1em",
          textTransform: "uppercase", color: "#B5B5AE",
        }}>{t("looks.loading")}</div>
      )}

      {rows !== null && !loading && (!kibbeNorm || !seasonNorm) && (
        <div style={{
          border: `1px solid ${OFFWHITE}`, padding: 20, color: OFFWHITE,
          fontFamily: '"Space Grotesk", sans-serif', fontSize: 14, lineHeight: 1.5,
        }}>{t("looks.empty")}</div>
      )}

      {rows !== null && !loading && kibbeNorm && seasonNorm && (
        <>
          {visibleRows && visibleRows.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              {visibleRows.map((look) => (
                <LookCard
                  key={look.id}
                  look={look}
                  onOpen={() => onOpenLook(look)}
                  ctaLabel={t("looks.cta")}
                  ownPrefix={t("looks.youOwn")}
                  ownJoin={t("looks.of")}
                  imgErrorLabel={t("looks.imageMissing")}
                  imgLoadingLabel={t("looks.imageLoading")}
                />
              ))}
            </div>
          )}

          {hasMore && (
            <button onClick={() => setRequestedLimit((v) => v + PAGE_SIZE)} style={{
              marginTop: 24, width: "100%", background: "transparent", color: CHARTREUSE,
              fontFamily: '"Space Mono", monospace', fontSize: 11, letterSpacing: "0.12em",
              textTransform: "uppercase", padding: "14px 16px",
              border: `1px solid ${CHARTREUSE}`, borderRadius: 0, cursor: "pointer",
            }}>{copy.showMore} →</button>
          )}

          {visibleRows && visibleRows.length === 0 && (
            <div style={{
              marginTop: 28, padding: 20, border: `1px solid ${OFFWHITE}`,
              fontFamily: '"Space Grotesk", sans-serif', fontSize: 14, lineHeight: 1.5, color: OFFWHITE,
            }}>{copy.zero}</div>
          )}
        </>
      )}
    </div>
  );
}

export default LooksFeed;
