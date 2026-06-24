// LooksFeed — a Kibbe + season filtered feed of inspiration looks, with a
// per-look ownership badge powered by lookMatcher.
import { useEffect, useMemo, useState } from "react";
import { getInspirationLooks, type InspirationLibraryEntry } from "@/lib/inspirationData";
import { countOwnedPieces } from "@/lib/lookMatcher";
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
  const [rows, setRows] = useState<RenderRow[] | null>(null);

  const looks = useMemo(() => {
    const all = getInspirationLooks();
    const seasonNorm = String(userSeason ?? "").trim().toLowerCase();
    const kibbeNorm = String(userKibbeFamily ?? "").trim().toLowerCase();
    if (!kibbeNorm) return [] as InspirationLibraryEntry[];

    const matchesKibbe = (look: InspirationLibraryEntry) =>
      (look.kibbe_tags || []).some((k) => String(k).trim().toLowerCase() === kibbeNorm);

    let filtered = all.filter(
      (l) =>
        matchesKibbe(l) &&
        (!seasonNorm || String(l.primary_season ?? "").trim().toLowerCase() === seasonNorm),
    );

    // Broaden by dropping season if we don't have enough results.
    if (filtered.length < 8) {
      filtered = all.filter(matchesKibbe);
    }

    return filtered.sort(
      (a, b) => (b.match_confidence ?? 0) - (a.match_confidence ?? 0),
    );
  }, [userSeason, userKibbeFamily]);

  // Compute ownership badges once per mount / when inputs change.
  useEffect(() => {
    const computed: RenderRow[] = looks.map((look) => {
      const { owned, total } = countOwnedPieces(look, wardrobeItems);
      return { look, owned, total };
    });
    setRows(computed);
  }, [looks, wardrobeItems]);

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

      {rows !== null && rows.length === 0 && (
        <div
          style={{
            border: `1px solid ${OFFWHITE}`,
            padding: 20,
            background: "transparent",
            color: OFFWHITE,
            fontFamily: '"Space Grotesk", sans-serif',
            fontSize: 14,
            lineHeight: 1.5,
          }}
        >
          {t("looks.empty")}
        </div>
      )}

      {rows !== null && rows.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {rows.map((row) => (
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
    </div>
  );
}

export default LooksFeed;
