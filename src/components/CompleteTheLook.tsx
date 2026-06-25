// CompleteTheLook — detail view shown when a user taps a look in LooksFeed.
// Accepts any StyledLook (database OR AI-generated), runs matchLookToWardrobe,
// renders own / gap pieces with shopping-list integration.
import { useEffect, useMemo, useState } from "react";
import { type InspirationLibraryEntry } from "@/lib/inspirationData";
import {
  matchLookToWardrobe,
  countOwnedPieces,
  enrichGapsWithIllustrations,
  type LookMatch,
  type PieceIllustration,
} from "@/lib/lookMatcher";
import type { StyledLook } from "@/lib/stylingEngine";
import { useT } from "@/lib/i18n";

const CHARTREUSE = "#C8E600";
const BLACK = "#0D0D0D";
const OFFWHITE = "#F0F0EB";
const FAINT = "#2A2A2A";

type WardrobeLike = {
  id: string;
  category: string;
  garmentType?: string;
  colour: string;
  colourHex?: string;
  name?: string;
  thumb?: string;
  sourceThumb?: string;
};

export type CompleteTheLookProps = {
  look: StyledLook;
  wardrobeItems: WardrobeLike[];
  shoppingListCount: number;
  shoppingListSuggestionIds: Set<string>;
  onBack: () => void;
  onViewWardrobeItem: (wardrobeItemId: string) => void;
  onAddInspirationItem: (
    item: InspirationLibraryEntry,
    ctx: { lookId: string; season: string; slot: string; category: string }
  ) => void;
  onAddIllustrationPiece?: (
    illustration: PieceIllustration,
    ctx: { lookId: string; season: string; slot: string; category: string; colour: string }
  ) => void;
};

function prettify(s: string | null | undefined): string {
  return String(s ?? "").replace(/_/g, " ").trim();
}

function vibeName(look: StyledLook): string {
  const v = (look.vibe ?? "").trim();
  if (v) return prettify(v);
  return "a quiet look";
}

export function CompleteTheLook(props: CompleteTheLookProps) {
  const t = useT();
  const {
    look,
    wardrobeItems,
    shoppingListCount,
    shoppingListSuggestionIds,
    onBack,
    onViewWardrobeItem,
    onAddInspirationItem,
    onAddIllustrationPiece,
  } = props;

  const matches = useMemo(
    () => matchLookToWardrobe(look, wardrobeItems),
    [look, wardrobeItems]
  );
  const [enrichedMatches, setEnrichedMatches] = useState<LookMatch[]>(matches);
  const [enriching, setEnriching] = useState(false);
  useEffect(() => {
    setEnrichedMatches(matches);
    if (matches.length === 0) { setEnriching(false); return; }
    const needsIllustration = matches.some(
      (m) => m.state === "gap" && m.suggestions.length === 0
    );
    if (!needsIllustration) { setEnriching(false); return; }
    let cancelled = false;
    setEnriching(true);
    (async () => {
      const enriched = await enrichGapsWithIllustrations(matches, look.season);
      if (!cancelled) { setEnrichedMatches(enriched); setEnriching(false); }
    })();
    return () => {
      cancelled = true;
    };
  }, [matches, look.season]);
  const { owned, total } = useMemo(
    () => countOwnedPieces(look, wardrobeItems),
    [look, wardrobeItems]
  );

  const vibe = vibeName(look);
  const kibbeChip = prettify((look.kibbe && look.kibbe[0]) || "");
  const seasonLabel = prettify(look.season);
  const everyday = t("looks.detail.everyday");
  const isAi = look.source === "ai";

  // Composed-preview thumbs for AI looks: wardrobe thumb for owned pieces,
  // first real suggestion image for gaps, illustration only as last resort.
  const composedThumbs = useMemo(() => {
    if (!isAi) return [];
    const out: string[] = [];
    for (const m of enrichedMatches) {
      if (m.state === "own") {
        const w = wardrobeItems.find((it) => it.id === m.wardrobeItemId);
        const thumb = w?.thumb || w?.sourceThumb;
        if (thumb) out.push(thumb);
      } else {
        const s0 = m.suggestions[0];
        if (s0?.image_url) out.push(s0.image_url);
        else if (m.illustration?.imageUrl) out.push(m.illustration.imageUrl);
      }
      if (out.length >= 4) break;
    }
    return out;
  }, [isAi, enrichedMatches, wardrobeItems]);

  return (
    <div style={{ minHeight: "100vh", background: BLACK, color: OFFWHITE, paddingBottom: 120 }}>
      <style>{`@keyframes misfit-skel { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }`}</style>
      {/* ── Header ─────────────────────────── */}
      <header style={{ position: "relative", width: "100%" }}>
        <BackButton onClick={onBack} label={t("looks.detail.back")} floating />
        {look.heroImageUrl && !isAi ? (
          <div style={{ position: "relative", width: "100%", aspectRatio: "4 / 5", overflow: "hidden", background: "#1a1a1a" }}>
            <img
              src={look.heroImageUrl}
              alt={vibe}
              loading="lazy"
              referrerPolicy="no-referrer"
              style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
            />
            <div
              style={{
                position: "absolute",
                inset: 0,
                background: "linear-gradient(180deg, rgba(13,13,13,0.35) 0%, rgba(13,13,13,0) 35%, rgba(13,13,13,0) 55%, rgba(13,13,13,0.95) 100%)",
              }}
            />
            <HeaderTitle vibe={vibe} chips={[seasonLabel, kibbeChip, everyday]} />
          </div>
        ) : (
          <div style={{ position: "relative", width: "100%", aspectRatio: "4 / 5", overflow: "hidden", background: BLACK }}>
            <ComposedPreview thumbs={composedThumbs} />
            <div
              style={{
                position: "absolute",
                inset: 0,
                background: "linear-gradient(180deg, rgba(13,13,13,0.25) 0%, rgba(13,13,13,0) 35%, rgba(13,13,13,0) 55%, rgba(13,13,13,0.95) 100%)",
                pointerEvents: "none",
              }}
            />
            <div
              style={{
                position: "absolute",
                top: 16,
                right: 16,
                background: CHARTREUSE,
                color: BLACK,
                fontFamily: '"Space Mono", monospace',
                fontSize: 10,
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                padding: "5px 10px",
                borderRadius: 999,
                fontWeight: 700,
                lineHeight: 1,
              }}
            >
              {t("looks.styledForYou")}
            </div>
            <HeaderTitle vibe={vibe} chips={[seasonLabel, kibbeChip, everyday]} />
          </div>
        )}
      </header>


      {/* ── Progress strip ─────────────────── */}
      <section style={{ background: BLACK, padding: "20px 16px", borderBottom: `1px solid ${FAINT}` }}>
        <div
          style={{
            fontFamily: '"Space Mono", monospace',
            fontSize: 11,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            color: OFFWHITE,
            marginBottom: 10,
          }}
        >
          {t("looks.detail.progress")
            .replace("{owned}", String(owned))
            .replace("{total}", String(total))}
        </div>
        <SegmentedBar owned={owned} total={total} />
      </section>

      {/* ── Pieces list ────────────────────── */}
      <section style={{ padding: "20px 16px", display: "flex", flexDirection: "column", gap: 14 }}>
        {enrichedMatches.map((m, idx) => {
          if (m.state === "own") {
            const wItem = wardrobeItems.find((w) => w.id === m.wardrobeItemId);
            const itemLabel = wItem?.name || `${prettify(wItem?.colour)} ${prettify(wItem?.category)}`.trim();
            return (
              <PieceCard
                key={`own-${idx}`}
                borderColor={CHARTREUSE}
                pillBg={CHARTREUSE}
                pillColor={BLACK}
                pillLabel={`✓ ${t("looks.detail.pill.own")}`}
                title={itemLabel}
                body={m.reason}
                thumb={wItem?.thumb || wItem?.sourceThumb}
                thumbFallbackHex={wItem?.colourHex}
                action={{
                  label: t("looks.detail.action.view"),
                  onClick: () => onViewWardrobeItem(m.wardrobeItemId),
                }}
              />
            );
          }
          const gapCategory = prettify(m.piece.category);
          const seasonForCopy = prettify(look.season);
          const intro = t("looks.detail.gap.intro")
            .replace("{category}", gapCategory)
            .replace("{season}", seasonForCopy);
          const illustrationSuggestionId = m.illustration
            ? `look-illus-${look.id}-${m.piece.slot}-${m.piece.category}-${m.piece.colour}`
            : "";
          const illustrationAlreadyAdded = illustrationSuggestionId
            ? shoppingListSuggestionIds.has(illustrationSuggestionId)
            : false;
          return (
            <GapCard
              key={`gap-${idx}`}
              categoryLabel={gapCategory}
              pieceColour={prettify(m.piece.colour)}
              pillLabel={`+ ${t("looks.detail.pill.gap")}`}
              intro={intro}
              suggestions={m.suggestions}
              illustration={m.illustration}
              illustrationLabel={t("looks.detail.illustration")}
              illustrationLoading={enriching && !m.illustration}
              creatingIllustrationLabel={t("looks.creatingIllustration")}
              illustrationAlreadyAdded={illustrationAlreadyAdded}
              shoppingListCount={shoppingListCount}
              shoppingListSuggestionIds={shoppingListSuggestionIds}
              addedLabel={t("looks.detail.added")}
              addLabel={t("looks.detail.add")}
              fullLabel={t("looks.detail.shoppingFull")}
              imgMissingLabel={t("looks.imageMissing")}
              onAdd={(item) =>
                onAddInspirationItem(item, {
                  lookId: look.id,
                  season: look.season,
                  slot: m.piece.slot,
                  category: m.piece.category,
                })
              }
              onAddIllustration={
                onAddIllustrationPiece && m.illustration
                  ? () =>
                      onAddIllustrationPiece(m.illustration!, {
                        lookId: look.id,
                        season: look.season,
                        slot: m.piece.slot,
                        category: m.piece.category,
                        colour: m.piece.colour,
                      })
                  : undefined
              }
            />
          );
        })}

        {matches.length === 0 && (
          <p style={{ fontFamily: '"Space Grotesk", sans-serif', fontSize: 14, color: "#B5B5AE" }}>
            {t("looks.detail.noPieces")}
          </p>
        )}
      </section>
    </div>
  );
}

export default CompleteTheLook;

// ─────────────────────────────────────────────────────────────────────
// ComposedPreview — 2x2 grid of piece thumbnails (wardrobe / inspiration /
// illustration). Used as the visual for AI-generated looks that have no
// heroImageUrl.
function ComposedPreview({ thumbs }: { thumbs: string[] }) {
  const tiles = [...thumbs.slice(0, 4)];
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

// ─────────────────────────────────────────────────────────────────────
// Subcomponents

function HeaderTitle({ vibe, chips, inline }: { vibe: string; chips: string[]; inline?: boolean }) {
  return (
    <div style={inline ? {} : { position: "absolute", left: 16, right: 16, bottom: 16 }}>
      <div
        style={{
          fontFamily: '"DM Serif Display", serif',
          fontStyle: "italic",
          fontSize: 36,
          lineHeight: 1.05,
          color: OFFWHITE,
          marginBottom: 6,
        }}
      >
        {vibe}
      </div>
      <div
        style={{
          fontFamily: '"Space Mono", monospace',
          fontSize: 11,
          letterSpacing: "0.1em",
          textTransform: "uppercase",
          color: CHARTREUSE,
        }}
      >
        {chips.filter(Boolean).join(" · ")}
      </div>
    </div>
  );
}

function BackButton({ onClick, label, floating }: { onClick: () => void; label: string; floating?: boolean }) {
  return (
    <button
      onClick={onClick}
      style={{
        position: floating ? "absolute" : "static",
        top: floating ? 16 : undefined,
        left: floating ? 16 : undefined,
        zIndex: 2,
        background: floating ? "rgba(13,13,13,0.6)" : "transparent",
        border: "none",
        color: CHARTREUSE,
        fontFamily: '"Space Mono", monospace',
        fontSize: 11,
        letterSpacing: "0.1em",
        textTransform: "uppercase",
        cursor: "pointer",
        padding: floating ? "8px 12px" : "16px",
        marginBottom: floating ? 0 : 8,
      }}
    >
      ← {label}
    </button>
  );
}

function SegmentedBar({ owned, total }: { owned: number; total: number }) {
  const segments = Math.max(total, 1);
  return (
    <div style={{ display: "flex", gap: 4, width: "100%" }}>
      {Array.from({ length: segments }).map((_, i) => (
        <div
          key={i}
          style={{
            flex: 1,
            height: 6,
            background: i < owned ? CHARTREUSE : "#2A2A2A",
            borderRadius: 0,
          }}
        />
      ))}
    </div>
  );
}

function Pill({ bg, color, children }: { bg: string; color: string; children: React.ReactNode }) {
  return (
    <span
      style={{
        display: "inline-block",
        background: bg,
        color,
        fontFamily: '"Space Mono", monospace',
        fontSize: 10,
        letterSpacing: "0.1em",
        textTransform: "uppercase",
        padding: "4px 9px",
        borderRadius: 999,
        fontWeight: 700,
        lineHeight: 1,
      }}
    >
      {children}
    </span>
  );
}

function PieceCard({
  borderColor,
  pillBg,
  pillColor,
  pillLabel,
  title,
  body,
  thumb,
  thumbFallbackHex,
  action,
}: {
  borderColor: string;
  pillBg: string;
  pillColor: string;
  pillLabel: string;
  title: string;
  body: string;
  thumb?: string;
  thumbFallbackHex?: string;
  action: { label: string; onClick: () => void };
}) {
  return (
    <article
      style={{
        background: OFFWHITE,
        color: BLACK,
        borderLeft: `5px solid ${borderColor}`,
        padding: "14px 14px 14px 14px",
        display: "flex",
        gap: 12,
      }}
    >
      <button
        onClick={action.onClick}
        aria-label={action.label}
        style={{
          flexShrink: 0,
          width: 72,
          height: 90,
          padding: 0,
          border: `1px solid ${BLACK}`,
          background: thumbFallbackHex || "#E4E4DE",
          cursor: "pointer",
          overflow: "hidden",
          display: "block",
        }}
      >
        {thumb ? (
          <img
            src={thumb}
            alt={title}
            loading="lazy"
            referrerPolicy="no-referrer"
            style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
          />
        ) : null}
      </button>
      <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1, minWidth: 0 }}>
        <Pill bg={pillBg} color={pillColor}>{pillLabel}</Pill>
        <div
          style={{
            fontFamily: '"Space Grotesk", sans-serif',
            fontWeight: 600,
            fontSize: 16,
            color: BLACK,
            lineHeight: 1.25,
            textTransform: "lowercase",
          }}
        >
          {title}
        </div>
        <div
          style={{
            fontFamily: '"Space Grotesk", sans-serif',
            fontSize: 13,
            color: "#3A3A3A",
            lineHeight: 1.4,
          }}
        >
          {body}
        </div>
        <button
          onClick={action.onClick}
          style={{
            alignSelf: "flex-start",
            background: "transparent",
            border: "none",
            color: BLACK,
            fontFamily: '"Space Mono", monospace',
            fontSize: 11,
            letterSpacing: "0.12em",
            textTransform: "uppercase",
            cursor: "pointer",
            padding: 0,
            textDecoration: "underline",
            textUnderlineOffset: 3,
          }}
        >
          {action.label} →
        </button>
      </div>
    </article>
  );
}

function GapCard({
  categoryLabel,
  pieceColour,
  pillLabel,
  intro,
  suggestions,
  illustration,
  illustrationLabel,
  illustrationLoading,
  creatingIllustrationLabel,
  illustrationAlreadyAdded,
  shoppingListCount,
  shoppingListSuggestionIds,
  addedLabel,
  addLabel,
  fullLabel,
  imgMissingLabel,
  onAdd,
  onAddIllustration,
}: {
  categoryLabel: string;
  pieceColour?: string;
  pillLabel: string;
  intro: string;
  suggestions: InspirationLibraryEntry[];
  illustration?: PieceIllustration;
  illustrationLabel: string;
  illustrationLoading?: boolean;
  creatingIllustrationLabel?: string;
  illustrationAlreadyAdded?: boolean;
  shoppingListCount: number;
  shoppingListSuggestionIds: Set<string>;
  addedLabel: string;
  addLabel: string;
  fullLabel: string;
  imgMissingLabel: string;
  onAdd: (item: InspirationLibraryEntry) => void;
  onAddIllustration?: () => void;
}) {
  const cap = shoppingListCount >= 10;
  void pieceColour;
  const illusAddDisabled = cap && !illustrationAlreadyAdded;
  const illusAddLabel = cap && !illustrationAlreadyAdded
    ? fullLabel
    : (illustrationAlreadyAdded ? addedLabel : addLabel);
  return (
    <article
      style={{
        background: OFFWHITE,
        color: BLACK,
        borderLeft: `5px solid ${BLACK}`,
        padding: 14,
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      <Pill bg={BLACK} color={OFFWHITE}>{pillLabel}</Pill>
      <div
        style={{
          fontFamily: '"Space Grotesk", sans-serif',
          fontWeight: 600,
          fontSize: 16,
          color: BLACK,
          lineHeight: 1.25,
          textTransform: "lowercase",
        }}
      >
        {categoryLabel}
      </div>
      <div
        style={{
          fontFamily: '"Space Grotesk", sans-serif',
          fontSize: 13,
          color: "#3A3A3A",
          lineHeight: 1.4,
        }}
      >
        {intro}
      </div>

      {suggestions.length === 0 ? (
        illustration ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 4 }}>
            <div
              style={{
                position: "relative",
                width: "100%",
                aspectRatio: "1 / 1",
                background: "#E4E4DE",
                overflow: "hidden",
                border: `1px solid ${FAINT}`,
              }}
            >
              <img
                src={illustration.imageUrl}
                alt={illustrationLabel}
                loading="lazy"
                referrerPolicy="no-referrer"
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  display: "block",
                  filter: "saturate(0.35) contrast(0.95)",
                  opacity: 0.92,
                }}
              />
              {onAddIllustration && (
                <button
                  onClick={onAddIllustration}
                  disabled={illusAddDisabled || illustrationAlreadyAdded}
                  aria-label={illusAddLabel}
                  style={{
                    position: "absolute",
                    right: 8,
                    bottom: 8,
                    width: 36,
                    height: 36,
                    background: illustrationAlreadyAdded ? OFFWHITE : CHARTREUSE,
                    color: BLACK,
                    border: `1px solid ${BLACK}`,
                    borderRadius: 999,
                    cursor: (illusAddDisabled || illustrationAlreadyAdded) ? "default" : "pointer",
                    fontFamily: '"Space Grotesk", sans-serif',
                    fontWeight: 700,
                    fontSize: 20,
                    lineHeight: 1,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    opacity: illusAddDisabled && !illustrationAlreadyAdded ? 0.5 : 1,
                  }}
                >
                  {illustrationAlreadyAdded ? "✓" : "+"}
                </button>
              )}
            </div>
            <div
              style={{
                fontFamily: '"Space Mono", monospace',
                fontSize: 10,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                color: "#666",
              }}
            >
              {illustrationLabel}
            </div>
            {onAddIllustration && (
              <div
                style={{
                  fontFamily: '"Space Grotesk", sans-serif',
                  fontSize: 11,
                  color: "#3A3A3A",
                  lineHeight: 1.3,
                }}
              >
                {illusAddLabel}
              </div>
            )}
          </div>
        ) : illustrationLoading ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 4 }}>
            <div
              style={{
                position: "relative",
                width: "100%",
                aspectRatio: "1 / 1",
                background:
                  "linear-gradient(110deg, #E4E4DE 30%, #ECECE5 50%, #E4E4DE 70%)",
                backgroundSize: "200% 100%",
                animation: "misfit-skel 1.2s linear infinite",
                border: `1px solid ${FAINT}`,
                overflow: "hidden",
              }}
            />
            <div
              style={{
                fontFamily: '"Space Mono", monospace',
                fontSize: 10,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                color: "#666",
              }}
            >
              {creatingIllustrationLabel || "creating illustration…"}
            </div>
          </div>
        ) : (
          <div
            style={{
              fontFamily: '"Space Mono", monospace',
              fontSize: 11,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: "#666",
              padding: "12px 0",
            }}
          >
            {imgMissingLabel}
          </div>
        )
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 4 }}>
          {suggestions.slice(0, 2).map((item) => {
            const suggestionId = `look-item-${item.id}`;
            const already = shoppingListSuggestionIds.has(suggestionId);
            return (
              <SuggestionTile
                key={item.id}
                item={item}
                already={already}
                disabled={cap && !already}
                addLabel={cap && !already ? fullLabel : (already ? addedLabel : addLabel)}
                imgMissingLabel={imgMissingLabel}
                onAdd={() => {
                  if (already || cap) return;
                  onAdd(item);
                }}
              />
            );
          })}
        </div>
      )}
    </article>
  );
}

function SuggestionTile({
  item,
  already,
  disabled,
  addLabel,
  imgMissingLabel,
  onAdd,
}: {
  item: InspirationLibraryEntry;
  already: boolean;
  disabled: boolean;
  addLabel: string;
  imgMissingLabel: string;
  onAdd: () => void;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div
        style={{
          position: "relative",
          width: "100%",
          aspectRatio: "3 / 4",
          background: "#E4E4DE",
          overflow: "hidden",
          border: `1px solid ${BLACK}`,
        }}
      >
        {!failed ? (
          <img
            src={item.image_url}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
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
              fontSize: 10,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: "#666",
              textAlign: "center",
              padding: 8,
            }}
          >
            {imgMissingLabel}
          </div>
        )}
        <button
          onClick={onAdd}
          disabled={disabled || already}
          aria-label={addLabel}
          style={{
            position: "absolute",
            right: 6,
            bottom: 6,
            width: 32,
            height: 32,
            background: already ? OFFWHITE : CHARTREUSE,
            color: BLACK,
            border: `1px solid ${BLACK}`,
            borderRadius: 999,
            cursor: disabled || already ? "default" : "pointer",
            fontFamily: '"Space Grotesk", sans-serif',
            fontWeight: 700,
            fontSize: 18,
            lineHeight: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            opacity: disabled && !already ? 0.5 : 1,
          }}
        >
          {already ? "✓" : "+"}
        </button>
      </div>
      <div
        style={{
          fontFamily: '"Space Mono", monospace',
          fontSize: 10,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          color: BLACK,
          lineHeight: 1.2,
        }}
      >
        {prettify(item.dominant_color)} {prettify(item.primary_category)}
      </div>
      <div
        style={{
          fontFamily: '"Space Grotesk", sans-serif',
          fontSize: 11,
          color: "#3A3A3A",
          lineHeight: 1.3,
        }}
      >
        {addLabel}
      </div>
    </div>
  );
}
