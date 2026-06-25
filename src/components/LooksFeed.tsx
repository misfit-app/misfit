// LooksFeed — primary "looks made for you" surface, plus the "style this"
// anchor flow. Calls getStyledLooks (Tier 1 database + Tier 2 AI fallback)
// and renders 4 at a time with "show me more" pagination.
import { useCallback, useEffect, useRef, useState } from "react";
import {
  getStyledLooks,
  type AnchorItem,
  type StyledLook,
} from "@/lib/stylingEngine";
import {
  countOwnedPieces,
  matchLookToWardrobe,
} from "@/lib/lookMatcher";
import { useT, useI18n } from "@/lib/i18n";

const PAGE_SIZE = 4;

const CHARTREUSE = "#C8E600";
const BLACK = "#0D0D0D";
const OFFWHITE = "#F0F0EB";

type WardrobeLike = {
  id: string;
  category: string;
  garmentType?: string;
  colour: string;
  colourHex?: string;
  thumb?: string;
  sourceThumb?: string;
  name?: string;
};

type LooksFeedProps = {
  wardrobeItems: WardrobeLike[];
  userSeason: string | null | undefined;
  userKibbeFamily: string | null | undefined;
  anchorItem?: AnchorItem | null;
  anchorLabel?: string | null;
  onClearAnchor?: () => void;
  onOpenLook: (look: StyledLook) => void;
  shoppingListCount?: number;
  onOpenShoppingList?: () => void;
};

function prettify(s: string): string {
  return String(s ?? "").replace(/_/g, " ").trim();
}

type RenderRow = {
  look: StyledLook;
  owned: number;
  total: number;
  composedThumbs: string[]; // for AI looks: matched wardrobe / suggestion thumbnails
};

function vibeName(look: StyledLook): string {
  const v = (look.vibe ?? "").trim();
  return prettify(v) || "a quiet look";
}

function pieceSummary(look: StyledLook): string {
  const parts = look.pieces.slice(0, 2).map(
    (p) => `${prettify(p.colour)} ${prettify(p.category)}`.trim(),
  );
  return parts.filter(Boolean).join(" + ");
}

function LookCard({
  row,
  onOpen,
  ctaLabel,
  ownPrefix,
  ownJoin,
  imgErrorLabel,
  imgLoadingLabel,
  styledForYouLabel,
}: {
  row: RenderRow;
  onOpen: () => void;
  ctaLabel: string;
  ownPrefix: string;
  ownJoin: string;
  imgErrorLabel: string;
  imgLoadingLabel: string;
  styledForYouLabel: string;
}) {
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const { look, owned, total, composedThumbs } = row;
  const isAi = look.source === "ai";
  const hasHero = !isAi && Boolean(look.heroImageUrl);
  const summary = pieceSummary(look);

  return (
    <article
      style={{
        background: OFFWHITE,
        color: BLACK,
        borderRadius: 0,
        overflow: "hidden",
        border: `1px solid ${BLACK}`,
        display: "flex",
        flexDirection: "column",
      }}
    >
      <div
        style={{
          position: "relative",
          width: "100%",
          aspectRatio: "3 / 4",
          background: "#E4E4DE",
          overflow: "hidden",
        }}
      >
        {hasHero && !imgFailed && (
          <img
            src={look.heroImageUrl}
            alt={vibeName(look)}
            loading="lazy"
            referrerPolicy="no-referrer"
            onLoad={() => setImgLoaded(true)}
            onError={() => setImgFailed(true)}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              display: "block",
              opacity: imgLoaded ? 1 : 0,
              transition: "opacity 220ms ease-out",
            }}
          />
        )}

        {isAi && <ComposedPreview thumbs={composedThumbs} />}

        {/* loading skeleton + label for DB image */}
        {hasHero && !imgFailed && !imgLoaded && (
          <>
            <div
              style={{
                position: "absolute",
                inset: 0,
                background:
                  "linear-gradient(110deg, #E4E4DE 30%, #ECECE5 50%, #E4E4DE 70%)",
                backgroundSize: "200% 100%",
                animation: "misfit-skel 1.2s linear infinite",
              }}
            />
            <div
              style={{
                position: "absolute",
                left: 12,
                bottom: 12,
                fontFamily: '"Space Mono", monospace',
                fontSize: 10,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                color: "#666",
              }}
            >
              {imgLoadingLabel}
            </div>
          </>
        )}

        {/* failed / no-hero fallback */}
        {!isAi && (!hasHero || imgFailed) && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-start",
              justifyContent: "flex-end",
              padding: 16,
              gap: 6,
              background:
                "linear-gradient(180deg, #ECECE5 0%, #DEDED7 100%)",
              color: BLACK,
            }}
          >
            <div
              style={{
                fontFamily: '"DM Serif Display", serif',
                fontStyle: "italic",
                fontSize: 22,
                lineHeight: 1.1,
              }}
            >
              {vibeName(look)}
            </div>
            {summary && (
              <div
                style={{
                  fontFamily: '"Space Grotesk", sans-serif',
                  fontSize: 12,
                  color: "#3A3A3A",
                  lineHeight: 1.3,
                }}
              >
                {summary}
              </div>
            )}
            <div
              style={{
                marginTop: 4,
                fontFamily: '"Space Mono", monospace',
                fontSize: 10,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                color: "#666",
              }}
            >
              {imgErrorLabel}
            </div>
          </div>
        )}

        {/* chartreuse pill badge */}
        <div
          style={{
            position: "absolute",
            top: 12,
            left: 12,
            background: CHARTREUSE,
            color: BLACK,
            fontFamily: '"Space Mono", monospace',
            fontSize: 11,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            padding: "5px 10px",
            borderRadius: 999,
            fontWeight: 700,
            lineHeight: 1,
          }}
        >
          {ownPrefix} {owned} {ownJoin} {total}
        </div>

        {isAi && (
          <div
            style={{
              position: "absolute",
              top: 12,
              right: 12,
              background: BLACK,
              color: OFFWHITE,
              fontFamily: '"Space Mono", monospace',
              fontSize: 10,
              letterSpacing: "0.1em",
              textTransform: "uppercase",
              padding: "4px 8px",
              borderRadius: 0,
              border: `1px solid ${CHARTREUSE}`,
              lineHeight: 1,
            }}
          >
            {styledForYouLabel}
          </div>
        )}
      </div>


      <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {(look.kibbe || []).slice(0, 3).map((k) => (
            <span
              key={k}
              style={{
                fontFamily: '"Space Mono", monospace',
                fontSize: 10,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                padding: "3px 8px",
                border: `1px solid ${BLACK}`,
                borderRadius: 0,
                color: BLACK,
                background: "transparent",
                lineHeight: 1.4,
              }}
            >
              {k}
            </span>
          ))}
        </div>

        <div
          style={{
            fontFamily: '"DM Serif Display", serif',
            fontStyle: "italic",
            fontSize: 26,
            lineHeight: 1.1,
            color: BLACK,
          }}
        >
          {vibeName(look)}
        </div>

        <div
          style={{
            fontFamily: '"Space Grotesk", sans-serif',
            fontSize: 13,
            color: "#3A3A3A",
            lineHeight: 1.4,
          }}
        >
          {pieceSummary(look)}
        </div>

        <button
          onClick={onOpen}
          style={{
            marginTop: 6,
            alignSelf: "flex-start",
            background: BLACK,
            color: OFFWHITE,
            fontFamily: '"Space Grotesk", sans-serif',
            fontWeight: 600,
            fontSize: 13,
            letterSpacing: "0.04em",
            textTransform: "lowercase",
            padding: "10px 16px",
            border: "none",
            borderRadius: 0,
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          {ctaLabel} <span aria-hidden>→</span>
        </button>
      </div>
    </article>
  );
}

function ComposedPreview({ thumbs }: { thumbs: string[] }) {
  const tiles = thumbs.slice(0, 4);
  while (tiles.length < 4) tiles.push("");
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        display: "grid",
        gridTemplateColumns: "1fr 1fr",
        gridTemplateRows: "1fr 1fr",
        background: BLACK,
        gap: 2,
        padding: 2,
      }}
    >
      {tiles.map((src, i) => (
        <div
          key={i}
          style={{
            background: "#1f1f1f",
            overflow: "hidden",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {src ? (
            <img
              src={src}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          ) : (
            <span
              style={{
                fontFamily: '"Space Mono", monospace',
                fontSize: 9,
                color: "#666",
                letterSpacing: "0.1em",
                textTransform: "uppercase",
              }}
            >
              ·
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

export function LooksFeed({
  wardrobeItems,
  userSeason,
  userKibbeFamily,
  anchorItem,
  anchorLabel,
  onClearAnchor,
  onOpenLook,
  shoppingListCount = 0,
  onOpenShoppingList,
}: LooksFeedProps) {
  const t = useT();
  const { lang } = useI18n();
  const isPt = lang === "pt-BR";

  const [requestedLimit, setRequestedLimit] = useState(PAGE_SIZE);
  const [rows, setRows] = useState<RenderRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [tier1Count, setTier1Count] = useState(0);
  const reqIdRef = useRef(0);

  const seasonNorm = String(userSeason ?? "").trim().toLowerCase();
  const kibbeNorm = String(userKibbeFamily ?? "").trim().toLowerCase();
  const anchorKey = anchorItem ? `${anchorItem.id ?? ""}|${anchorItem.category}|${anchorItem.colour ?? ""}` : "";

  // Reset paging when profile / anchor changes
  useEffect(() => {
    setRequestedLimit(PAGE_SIZE);
    setRows(null);
    setTier1Count(0);
  }, [seasonNorm, kibbeNorm, anchorKey]);

  const computeComposedThumbs = useCallback(
    (look: StyledLook): string[] => {
      if (look.source !== "ai") return [];
      const matches = matchLookToWardrobe(look, wardrobeItems);
      const out: string[] = [];
      for (const m of matches) {
        if (m.state === "own") {
          const w = wardrobeItems.find((it) => it.id === m.wardrobeItemId);
          const thumb = w?.thumb || w?.sourceThumb;
          if (thumb) out.push(thumb);
        } else if (m.suggestions.length > 0) {
          const s0 = m.suggestions[0];
          if (s0?.image_url) out.push(s0.image_url);
        }
        if (out.length >= 4) break;
      }
      return out;
    },
    [wardrobeItems],
  );

  // Fetch when profile or limit changes
  useEffect(() => {
    if (!kibbeNorm || !seasonNorm) {
      setRows([]);
      return;
    }
    const reqId = ++reqIdRef.current;
    setLoading(true);
    (async () => {
      try {
        const result = await getStyledLooks({
          anchorItem: anchorItem ?? null,
          season: userSeason ?? "",
          kibbe: userKibbeFamily ?? "",
          limit: requestedLimit,
        });
        if (reqId !== reqIdRef.current) return;
        setTier1Count(result.tier1Count);
        const computed: RenderRow[] = result.looks.map((look) => {
          const { owned, total } = countOwnedPieces(look, wardrobeItems);
          const composedThumbs = computeComposedThumbs(look);
          return { look, owned, total, composedThumbs };
        });
        setRows(computed);
      } catch (e) {
        console.warn("[LooksFeed] getStyledLooks failed", e);
        if (reqId === reqIdRef.current) setRows([]);
      } finally {
        if (reqId === reqIdRef.current) setLoading(false);
      }
    })();
  }, [seasonNorm, kibbeNorm, anchorKey, requestedLimit, anchorItem, userSeason, userKibbeFamily, wardrobeItems, computeComposedThumbs]);

  const visibleRows = rows ?? null;
  const hasMore = (rows?.length ?? 0) >= requestedLimit && tier1Count > requestedLimit;

  const seasonLabel = String(userSeason ?? "").replace(/_/g, " ").trim() || (isPt ? "estação" : "season");
  const kibbeLabel = String(userKibbeFamily ?? "").replace(/_/g, " ").trim() || "kibbe";

  const copy = isPt
    ? {
        zero: `seu edit ${seasonLabel} · ${kibbeLabel} ainda está crescendo.`,
        broaden: "ampliar para silhuetas próximas",
        showMore: t("looks.showMore"),
      }
    : {
        zero: `your ${seasonLabel} · ${kibbeLabel} edit is still growing.`,
        broaden: "broaden to nearby silhouettes",
        showMore: t("looks.showMore"),
      };

  const headerTitle = anchorLabel
    ? t("looks.headerAnchor").replace("{item}", anchorLabel)
    : t("looks.title");

  return (
    <div
      style={{
        minHeight: "100vh",
        background: BLACK,
        color: OFFWHITE,
        padding: "24px 16px 100px",
      }}
    >
      <style>{`
        @keyframes misfit-skel {
          0% { background-position: 200% 0; }
          100% { background-position: -200% 0; }
        }
      `}</style>

      <header style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 6 }}>
          <div
            style={{
              fontFamily: '"Space Mono", monospace',
              fontSize: 11,
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              color: CHARTREUSE,
            }}
          >
            {t("looks.eyebrow")}
          </div>
          {onOpenShoppingList && (
            <button
              onClick={onOpenShoppingList}
              aria-label={t("looks.shoppingList")}
              style={{
                background: "transparent",
                border: `1px solid ${CHARTREUSE}`,
                color: CHARTREUSE,
                fontFamily: '"Space Mono", monospace',
                fontSize: 10,
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                padding: "5px 10px",
                borderRadius: 0,
                cursor: "pointer",
                lineHeight: 1,
              }}
            >
              {t("looks.shoppingList")} ({shoppingListCount})
            </button>
          )}
        </div>
        <h1
          style={{
            fontFamily: '"DM Serif Display", serif',
            fontStyle: "italic",
            fontSize: 36,
            lineHeight: 1.05,
            color: OFFWHITE,
            margin: 0,
          }}
        >
          {headerTitle}
        </h1>
        <p
          style={{
            fontFamily: '"Space Grotesk", sans-serif',
            fontSize: 13,
            color: "#B5B5AE",
            marginTop: 8,
            maxWidth: 360,
          }}
        >
          {t("looks.subtitle")}
        </p>
        {anchorItem && onClearAnchor && (
          <button
            onClick={onClearAnchor}
            style={{
              marginTop: 12,
              background: "transparent",
              color: CHARTREUSE,
              fontFamily: '"Space Mono", monospace',
              fontSize: 11,
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              padding: "8px 12px",
              border: `1px solid ${CHARTREUSE}`,
              borderRadius: 0,
              cursor: "pointer",
            }}
          >
            × {t("looks.clearAnchor")}
          </button>
        )}
      </header>

      {(rows === null || loading) && (
        <div
          style={{
            fontFamily: '"Space Mono", monospace',
            fontSize: 11,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            color: "#B5B5AE",
          }}
        >
          {t("looks.loading")}
        </div>
      )}

      {rows !== null && !loading && (!kibbeNorm || !seasonNorm) && (
        <div
          style={{
            border: `1px solid ${OFFWHITE}`,
            padding: 20,
            color: OFFWHITE,
            fontFamily: '"Space Grotesk", sans-serif',
            fontSize: 14,
            lineHeight: 1.5,
          }}
        >
          {t("looks.empty")}
        </div>
      )}

      {rows !== null && !loading && kibbeNorm && seasonNorm && (
        <>
          {visibleRows && visibleRows.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              {visibleRows.map((row) => (
                <LookCard
                  key={row.look.id}
                  row={row}
                  onOpen={() => onOpenLook(row.look)}
                  ctaLabel={t("looks.cta")}
                  ownPrefix={t("looks.youOwn")}
                  ownJoin={t("looks.of")}
                  imgErrorLabel={t("looks.imageMissing")}
                  imgLoadingLabel={t("looks.imageLoading")}
                  styledForYouLabel={t("looks.styledForYou")}
                />
              ))}
            </div>
          )}

          {hasMore && (
            <button
              onClick={() => setRequestedLimit((v) => v + PAGE_SIZE)}
              style={{
                marginTop: 24,
                width: "100%",
                background: "transparent",
                color: CHARTREUSE,
                fontFamily: '"Space Mono", monospace',
                fontSize: 11,
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                padding: "14px 16px",
                border: `1px solid ${CHARTREUSE}`,
                borderRadius: 0,
                cursor: "pointer",
              }}
            >
              {copy.showMore} →
            </button>
          )}

          {visibleRows && visibleRows.length === 0 && (
            <div
              style={{
                marginTop: 28,
                padding: 20,
                border: `1px solid ${OFFWHITE}`,
                fontFamily: '"Space Grotesk", sans-serif',
                fontSize: 14,
                lineHeight: 1.5,
                color: OFFWHITE,
              }}
            >
              {copy.zero}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default LooksFeed;
