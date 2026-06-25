// CompleteTheLook — renders any ResolvedLook produced by the outfit engine.
// Every slot is already resolved (wardrobe / inspiration / generated). This
// component is a pure renderer — it does no matching of its own.
import { useMemo } from "react";
import type { ResolvedLook, ResolvedSuggestion } from "@/lib/inspiration/types";
import { useT } from "@/lib/i18n";

const CHARTREUSE = "#C8E600";
const BLACK = "#0D0D0D";
const OFFWHITE = "#F0F0EB";
const FAINT = "#2A2A2A";

export type CompleteTheLookProps = {
  look: ResolvedLook;
  shoppingListCount: number;
  shoppingListSuggestionIds: Set<string>;
  onBack: () => void;
  onViewWardrobeItem: (wardrobeItemId: string) => void;
  onAddSuggestion: (
    suggestion: ResolvedSuggestion,
    ctx: { lookId: string; season: string }
  ) => void;
};

function prettify(s: string | null | undefined): string {
  return String(s ?? "").replace(/_/g, " ").trim();
}

function ownedCount(look: ResolvedLook): { owned: number; total: number } {
  const total = look.slots.length;
  const owned = look.slots.filter((s) => s.source === "wardrobe").length;
  return { owned, total };
}

export function CompleteTheLook(props: CompleteTheLookProps) {
  const t = useT();
  const {
    look, shoppingListCount, shoppingListSuggestionIds,
    onBack, onViewWardrobeItem, onAddSuggestion,
  } = props;

  const { owned, total } = useMemo(() => ownedCount(look), [look]);
  const vibe = prettify(look.vibe) || "a quiet look";
  const kibbeChip = prettify(look.kibbeAffinity[0] || "");
  const seasonLabel = prettify(look.season);
  const everyday = t("looks.detail.everyday");
  const hero = look.heroImageUrl;

  const composedThumbs = useMemo(
    () => look.slots.map((s) => s.imageUrl).filter(Boolean).slice(0, 4),
    [look.slots],
  );

  return (
    <div style={{ minHeight: "100vh", background: BLACK, color: OFFWHITE, paddingBottom: 120 }}>
      <style>{`@keyframes misfit-skel { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }`}</style>

      <header style={{ position: "relative", width: "100%" }}>
        <BackButton onClick={onBack} label={t("looks.detail.back")} floating />
        {hero ? (
          <div style={{ position: "relative", width: "100%", aspectRatio: "4 / 5", overflow: "hidden", background: "#1a1a1a" }}>
            <img src={hero} alt={vibe} loading="lazy" referrerPolicy="no-referrer"
              style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
            <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(13,13,13,0.35) 0%, rgba(13,13,13,0) 35%, rgba(13,13,13,0) 55%, rgba(13,13,13,0.95) 100%)" }} />
            <HeaderTitle vibe={vibe} chips={[seasonLabel, kibbeChip, everyday]} />
          </div>
        ) : (
          <div style={{ position: "relative", width: "100%", aspectRatio: "4 / 5", overflow: "hidden", background: BLACK }}>
            <ComposedPreview thumbs={composedThumbs} />
            <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(13,13,13,0.25) 0%, rgba(13,13,13,0) 35%, rgba(13,13,13,0) 55%, rgba(13,13,13,0.95) 100%)", pointerEvents: "none" }} />
            <div style={{
              position: "absolute", top: 16, right: 16, background: CHARTREUSE, color: BLACK,
              fontFamily: '"Space Mono", monospace', fontSize: 10, letterSpacing: "0.12em",
              textTransform: "uppercase", padding: "5px 10px", borderRadius: 999,
              fontWeight: 700, lineHeight: 1,
            }}>{t("looks.styledForYou")}</div>
            <HeaderTitle vibe={vibe} chips={[seasonLabel, kibbeChip, everyday]} />
          </div>
        )}
      </header>

      <section style={{ background: BLACK, padding: "20px 16px", borderBottom: `1px solid ${FAINT}` }}>
        <div style={{
          fontFamily: '"Space Mono", monospace', fontSize: 11, letterSpacing: "0.1em",
          textTransform: "uppercase", color: OFFWHITE, marginBottom: 10,
        }}>
          {t("looks.detail.progress").replace("{owned}", String(owned)).replace("{total}", String(total))}
        </div>
        <SegmentedBar owned={owned} total={total} />
      </section>

      <section style={{ padding: "20px 16px", display: "flex", flexDirection: "column", gap: 14 }}>
        {look.slots.map((s, idx) => {
          if (s.source === "wardrobe") {
            return (
              <SuggestionCard
                key={`own-${idx}`}
                suggestion={s}
                pillBg={CHARTREUSE}
                pillColor={BLACK}
                pillLabel={`✓ ${t("looks.detail.pill.own")}`}
                actionLabel={t("looks.detail.action.view")}
                onAction={() => onViewWardrobeItem(s.itemId)}
              />
            );
          }
          const suggestionId = `look-item-${s.itemId}`;
          const already = shoppingListSuggestionIds.has(suggestionId);
          const cap = shoppingListCount >= 10;
          const disabled = cap && !already;
          const addLabel = disabled
            ? t("looks.detail.shoppingFull")
            : already
              ? t("looks.detail.added")
              : t("looks.detail.add");
          return (
            <SuggestionCard
              key={`gap-${idx}`}
              suggestion={s}
              pillBg={BLACK}
              pillColor={OFFWHITE}
              pillLabel={s.source === "generated"
                ? `+ ${t("looks.detail.pill.gap")} · ${t("looks.detail.illustration")}`
                : `+ ${t("looks.detail.pill.gap")}`}
              actionLabel={addLabel}
              actionDisabled={disabled || already}
              borderColor={BLACK}
              onAction={() => {
                if (disabled || already) return;
                onAddSuggestion(s, { lookId: look.id, season: look.season });
              }}
            />
          );
        })}

        {look.slots.length === 0 && (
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
// Subcomponents — all pure presentational.

function SuggestionCard({
  suggestion, pillBg, pillColor, pillLabel,
  actionLabel, actionDisabled, borderColor, onAction,
}: {
  suggestion: ResolvedSuggestion;
  pillBg: string; pillColor: string; pillLabel: string;
  actionLabel: string; actionDisabled?: boolean;
  borderColor?: string;
  onAction: () => void;
}) {
  const isGenerated = suggestion.source === "generated";
  return (
    <article style={{
      background: OFFWHITE, color: BLACK,
      borderLeft: `5px solid ${borderColor ?? CHARTREUSE}`,
      padding: 14, display: "flex", gap: 12,
    }}>
      <button onClick={onAction} aria-label={actionLabel} disabled={actionDisabled}
        style={{
          flexShrink: 0, width: 72, height: 90, padding: 0,
          border: `1px solid ${BLACK}`, background: suggestion.colourHex || "#E4E4DE",
          cursor: actionDisabled ? "default" : "pointer", overflow: "hidden", display: "block",
        }}>
        {suggestion.imageUrl ? (
          <img src={suggestion.imageUrl} alt={suggestion.name}
            loading="lazy" referrerPolicy="no-referrer"
            style={{
              width: "100%", height: "100%", objectFit: "cover", display: "block",
              filter: isGenerated ? "saturate(0.85)" : undefined,
            }} />
        ) : null}
      </button>
      <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1, minWidth: 0 }}>
        <Pill bg={pillBg} color={pillColor}>{pillLabel}</Pill>
        <div style={{
          fontFamily: '"Space Grotesk", sans-serif', fontWeight: 600, fontSize: 16,
          color: BLACK, lineHeight: 1.25, textTransform: "lowercase",
        }}>{prettify(suggestion.name)}</div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span aria-hidden style={{
            width: 14, height: 14, borderRadius: 999,
            background: suggestion.colourHex || "#9A9A9A",
            border: `1px solid ${BLACK}`,
          }} />
          <span style={{
            fontFamily: '"Space Mono", monospace', fontSize: 10,
            letterSpacing: "0.08em", textTransform: "uppercase", color: "#3A3A3A",
          }}>{prettify(suggestion.colour)}</span>
        </div>
        <button onClick={onAction} disabled={actionDisabled}
          style={{
            alignSelf: "flex-start", background: "transparent", border: "none",
            color: BLACK, fontFamily: '"Space Mono", monospace', fontSize: 11,
            letterSpacing: "0.12em", textTransform: "uppercase",
            cursor: actionDisabled ? "default" : "pointer", padding: 0,
            textDecoration: "underline", textUnderlineOffset: 3,
            opacity: actionDisabled ? 0.5 : 1,
          }}>{actionLabel} →</button>
      </div>
    </article>
  );
}

function ComposedPreview({ thumbs }: { thumbs: string[] }) {
  const tiles = [...thumbs.slice(0, 4)];
  while (tiles.length < 4) tiles.push("");
  return (
    <div style={{
      position: "absolute", inset: 0,
      display: "grid", gridTemplateColumns: "1fr 1fr", gridTemplateRows: "1fr 1fr",
      background: BLACK, gap: 2, padding: 2,
    }}>
      {tiles.map((src, i) => (
        <div key={i} style={{
          background: "#1f1f1f", overflow: "hidden",
          display: "flex", alignItems: "center", justifyContent: "center",
        }}>
          {src ? (
            <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer"
              style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          ) : null}
        </div>
      ))}
    </div>
  );
}

function HeaderTitle({ vibe, chips }: { vibe: string; chips: string[] }) {
  return (
    <div style={{ position: "absolute", left: 16, right: 16, bottom: 16 }}>
      <div style={{
        fontFamily: '"DM Serif Display", serif', fontStyle: "italic",
        fontSize: 36, lineHeight: 1.05, color: OFFWHITE, marginBottom: 6,
      }}>{vibe}</div>
      <div style={{
        fontFamily: '"Space Mono", monospace', fontSize: 11,
        letterSpacing: "0.1em", textTransform: "uppercase", color: CHARTREUSE,
      }}>{chips.filter(Boolean).join(" · ")}</div>
    </div>
  );
}

function BackButton({ onClick, label, floating }: { onClick: () => void; label: string; floating?: boolean }) {
  return (
    <button onClick={onClick} style={{
      position: floating ? "absolute" : "static",
      top: floating ? 16 : undefined, left: floating ? 16 : undefined, zIndex: 2,
      background: floating ? "rgba(13,13,13,0.6)" : "transparent",
      border: "none", color: CHARTREUSE,
      fontFamily: '"Space Mono", monospace', fontSize: 11,
      letterSpacing: "0.1em", textTransform: "uppercase",
      cursor: "pointer", padding: floating ? "8px 12px" : "16px",
      marginBottom: floating ? 0 : 8,
    }}>← {label}</button>
  );
}

function SegmentedBar({ owned, total }: { owned: number; total: number }) {
  const segments = Math.max(total, 1);
  return (
    <div style={{ display: "flex", gap: 4, width: "100%" }}>
      {Array.from({ length: segments }).map((_, i) => (
        <div key={i} style={{
          flex: 1, height: 6,
          background: i < owned ? CHARTREUSE : "#2A2A2A",
          borderRadius: 0,
        }} />
      ))}
    </div>
  );
}

function Pill({ bg, color, children }: { bg: string; color: string; children: React.ReactNode }) {
  return (
    <span style={{
      display: "inline-block", background: bg, color,
      fontFamily: '"Space Mono", monospace', fontSize: 10,
      letterSpacing: "0.1em", textTransform: "uppercase",
      padding: "4px 9px", borderRadius: 999, fontWeight: 700, lineHeight: 1,
    }}>{children}</span>
  );
}
