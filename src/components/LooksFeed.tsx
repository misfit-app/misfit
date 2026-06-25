// LooksFeed — a Kibbe + season filtered feed of inspiration looks, with a
// per-look ownership badge powered by lookMatcher.
import { useEffect, useMemo, useState } from "react";
import { getInspirationLooks, type InspirationLibraryEntry } from "@/lib/inspirationData";
import { countOwnedPieces } from "@/lib/lookMatcher";
import { dbEntryToStyledLook } from "@/lib/stylingEngine";
import { useT, useI18n } from "@/lib/i18n";

const PAGE_SIZE = 4;

type WardrobeLike = {
  id: string;
  category: string;
  garmentType?: string;
  colour: string;
};

type LooksFeedProps = {
  wardrobeItems: WardrobeLike[];
  userSeason: string | null | undefined;
  userKibbeFamily: string | null | undefined;
  onOpenLook: (lookId: number) => void;
};

const CHARTREUSE = "#C8E600";
const BLACK = "#0D0D0D";
const OFFWHITE = "#F0F0EB";

function prettify(s: string): string {
  return String(s ?? "").replace(/_/g, " ").trim();
}

function vibeNameFromTags(tags: string[]): string {
  if (!tags || tags.length === 0) return "a quiet look";
  // Prefer descriptive tags over generic structural ones.
  const preferred = tags.find((t) => /luxury|romantic|coastal|editorial|minimal|gamine|dramatic|softness|elevated|effortless|bohemian|streetwear|preppy|coquette|grunge|cottagecore/i.test(t));
  return prettify(preferred ?? tags[0]);
}

function pieceSummary(look: InspirationLibraryEntry): string {
  const primary = `${prettify(look.dominant_color)} ${prettify(look.primary_category)}`.trim();
  const secColour = (look.secondary_colors && look.secondary_colors[0]) || "";
  const secCat = look.secondary_category || "";
  if (secCat && String(secCat).trim().length > 0) {
    const secondary = `${prettify(secColour)} ${prettify(secCat)}`.trim();
    return `${primary} + ${secondary}`;
  }
  return primary;
}

type RenderRow = {
  look: InspirationLibraryEntry;
  owned: number;
  total: number;
};

function LookCard({
  row,
  onOpen,
  ctaLabel,
  ownPrefix,
  ownJoin,
  imgErrorLabel,
}: {
  row: RenderRow;
  onOpen: () => void;
  ctaLabel: string;
  ownPrefix: string;
  ownJoin: string;
  imgErrorLabel: string;
}) {
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const { look, owned, total } = row;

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
        {!imgFailed ? (
          <img
            src={look.image_url}
            alt={vibeNameFromTags(look.style_tags)}
            loading="lazy"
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
        ) : (
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: '"Space Mono", monospace',
              fontSize: 11,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: "#666",
              background: "#E4E4DE",
            }}
          >
            {imgErrorLabel}
          </div>
        )}

        {!imgFailed && !imgLoaded && (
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
      </div>

      <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
        {/* Kibbe chip(s) */}
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {(look.kibbe_tags || []).slice(0, 3).map((k) => (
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

        {/* vibe name */}
        <div
          style={{
            fontFamily: '"DM Serif Display", serif',
            fontStyle: "italic",
            fontSize: 26,
            lineHeight: 1.1,
            color: BLACK,
          }}
        >
          {vibeNameFromTags(look.style_tags)}
        </div>

        {/* piece summary */}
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

        {/* CTA */}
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

export function LooksFeed({
  wardrobeItems,
  userSeason,
  userKibbeFamily,
  onOpenLook,
}: LooksFeedProps) {
  const t = useT();
  const { lang } = useI18n();
  const isPt = lang === "pt-BR";

  const [broadened, setBroadened] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [rows, setRows] = useState<RenderRow[] | null>(null);

  const seasonNorm = String(userSeason ?? "").trim().toLowerCase();
  const kibbeNorm = String(userKibbeFamily ?? "").trim().toLowerCase();

  // Reset pagination + broaden state when the user's profile changes.
  useEffect(() => {
    setBroadened(false);
    setVisibleCount(PAGE_SIZE);
  }, [seasonNorm, kibbeNorm]);

  // Strict matches: Kibbe AND season must both match. No silent fallback.
  const strictLooks = useMemo(() => {
    if (!kibbeNorm || !seasonNorm) return [] as InspirationLibraryEntry[];
    const all = getInspirationLooks();
    return all
      .filter((l) =>
        (l.kibbe_tags || []).some((k) => String(k).trim().toLowerCase() === kibbeNorm) &&
        String(l.primary_season ?? "").trim().toLowerCase() === seasonNorm,
      )
      .sort((a, b) => (b.match_confidence ?? 0) - (a.match_confidence ?? 0));
  }, [seasonNorm, kibbeNorm]);

  // Broadened matches: same season, any Kibbe. Only used if the user opts in.
  const broadenedLooks = useMemo(() => {
    if (!seasonNorm) return [] as InspirationLibraryEntry[];
    const strictIds = new Set(strictLooks.map((l) => l.id));
    const all = getInspirationLooks();
    return all
      .filter((l) =>
        !strictIds.has(l.id) &&
        String(l.primary_season ?? "").trim().toLowerCase() === seasonNorm,
      )
      .sort((a, b) => (b.match_confidence ?? 0) - (a.match_confidence ?? 0));
  }, [seasonNorm, strictLooks]);

  const looks = useMemo(() => {
    return broadened ? [...strictLooks, ...broadenedLooks] : strictLooks;
  }, [broadened, strictLooks, broadenedLooks]);

  // Compute ownership badges once per mount / when inputs change.
  useEffect(() => {
    const computed: RenderRow[] = looks.map((look) => {
      const { owned, total } = countOwnedPieces(dbEntryToStyledLook(look), wardrobeItems);
      return { look, owned, total };
    });
    setRows(computed);
  }, [looks, wardrobeItems]);

  const visibleRows = rows ? rows.slice(0, visibleCount) : null;
  const hasMore = rows ? rows.length > visibleCount : false;

  const strictCount = strictLooks.length;
  const seasonLabel = String(userSeason ?? "").replace(/_/g, " ").trim() || (isPt ? "estação" : "season");
  const kibbeLabel = String(userKibbeFamily ?? "").replace(/_/g, " ").trim() || "kibbe";

  // Inline copy (kept in-file to honour the "only these three files" constraint).
  const copy = isPt
    ? {
        thin: `Apenas ${strictCount} look${strictCount === 1 ? "" : "s"} combina${strictCount === 1 ? "" : "m"} com seu perfil ${seasonLabel} · ${kibbeLabel} agora. seu acervo ainda está crescendo.`,
        zero: `seu edit ${seasonLabel} · ${kibbeLabel} ainda está sendo construído.`,
        broaden: "mostrar looks da sua paleta em um estilo próximo",
        showMore: "ver mais looks",
        broadenedBanner: "agora mostrando looks na sua paleta com silhuetas próximas.",
      }
    : {
        thin: `Only ${strictCount} look${strictCount === 1 ? "" : "s"} match your ${seasonLabel} · ${kibbeLabel} profile right now. Your edit is still growing.`,
        zero: `Your ${seasonLabel} · ${kibbeLabel} edit is still being built.`,
        broaden: "Show looks for your palette in a nearby style",
        showMore: "show me more looks",
        broadenedBanner: "now showing looks in your palette with nearby silhouettes.",
      };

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
        <div
          style={{
            fontFamily: '"Space Mono", monospace',
            fontSize: 11,
            letterSpacing: "0.12em",
            textTransform: "uppercase",
            color: CHARTREUSE,
            marginBottom: 6,
          }}
        >
          {t("looks.eyebrow")}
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
          {t("looks.title")}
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
      </header>

      {rows === null && (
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

      {/* No profile yet — show the existing empty copy. */}
      {rows !== null && (!kibbeNorm || !seasonNorm) && (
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

      {rows !== null && kibbeNorm && seasonNorm && (
        <>
          {visibleRows && visibleRows.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              {visibleRows.map((row) => (
                <LookCard
                  key={row.look.id}
                  row={row}
                  onOpen={() => onOpenLook(row.look.id)}
                  ctaLabel={t("looks.cta")}
                  ownPrefix={t("looks.youOwn")}
                  ownJoin={t("looks.of")}
                  imgErrorLabel={t("looks.imageMissing")}
                />
              ))}
            </div>
          )}

          {/* Show-more pager (only inside the current scope: strict OR broadened). */}
          {hasMore && (
            <button
              onClick={() => setVisibleCount((v) => v + PAGE_SIZE)}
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

          {/* Honest thin / empty messaging — only after we've shown what we have. */}
          {!broadened && strictCount > 0 && strictCount < 4 && visibleCount >= strictCount && (
            <ThinStateBlock message={copy.thin} buttonLabel={copy.broaden} onBroaden={() => { setBroadened(true); setVisibleCount(PAGE_SIZE); }} />
          )}

          {!broadened && strictCount === 0 && (
            <ThinStateBlock message={copy.zero} buttonLabel={copy.broaden} onBroaden={() => { setBroadened(true); setVisibleCount(PAGE_SIZE); }} />
          )}

          {broadened && (
            <div
              style={{
                marginTop: 24,
                padding: "12px 14px",
                border: `1px dashed ${OLIVE_LIGHT}`,
                color: "#B5B5AE",
                fontFamily: '"Space Mono", monospace',
                fontSize: 11,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                lineHeight: 1.4,
              }}
            >
              {copy.broadenedBanner}
            </div>
          )}
        </>
      )}
    </div>
  );
}

const OLIVE_LIGHT = "#8B9A46";

function ThinStateBlock({
  message,
  buttonLabel,
  onBroaden,
}: {
  message: string;
  buttonLabel: string;
  onBroaden: () => void;
}) {
  return (
    <div
      style={{
        marginTop: 28,
        padding: 20,
        border: `1px solid ${OFFWHITE}`,
        display: "flex",
        flexDirection: "column",
        gap: 14,
      }}
    >
      <p
        style={{
          margin: 0,
          fontFamily: '"Space Grotesk", sans-serif',
          fontSize: 14,
          lineHeight: 1.5,
          color: OFFWHITE,
        }}
      >
        {message}
      </p>
      <button
        onClick={onBroaden}
        style={{
          alignSelf: "flex-start",
          background: CHARTREUSE,
          color: BLACK,
          fontFamily: '"Space Grotesk", sans-serif',
          fontWeight: 600,
          fontSize: 13,
          letterSpacing: "0.04em",
          textTransform: "lowercase",
          padding: "10px 16px",
          border: "none",
          borderRadius: 0,
          cursor: "pointer",
        }}
      >
        {buttonLabel} →
      </button>
    </div>
  );
}

export default LooksFeed;
