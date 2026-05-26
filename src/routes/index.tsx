import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/")({
  component: App,
  head: () => ({
    meta: [
      { title: "misfit — dress like yourself" },
      { name: "description", content: "Two photos. Real answers. Score every item against your colour season and Kibbe type." },
    ],
  }),
});

// ──────────────────────────────────────────────────────────────────────────
// Types
type Confidence = "clear" | "borderline" | "unclear";
type ColourResult = {
  season: string;
  confidence: Confidence;
  alternateSeason: string | null;
  features: {
    skinUndertone: string;
    skinUndertoneOptions?: string[];
    eyeColour: string;
    eyeColourOptions?: string[];
    hairColour: string;
    hairColourOptions?: string[];
  };
  featureSwatches?: { skinUndertone: string; eyeColour: string; hairColour: string };
  palette: string[];
  reasoning: string;
};
type KibbeResult = {
  type: string;
  confidence: Confidence;
  alternateType: string | null;
  features: {
    boneStructure: string;
    boneStructureOptions?: string[];
    bodyFlesh: string;
    bodyFleshOptions?: string[];
    verticalLine: string;
    verticalLineOptions?: string[];
    overallImpression: string;
  };
  reasoning: string;
};
type StyleMeaning = {
  headline: string;
  palette: { hero: string[]; neutrals: string[]; avoid: string[] };
  silhouette: { lines: string; fabrics: string; avoid: string };
  narrative: string;
  wearMore: string[];
  avoid: string[];
  kibbeDescription: string;
  colourDescription: string;
  kibbeKeywords: string[];
  colourKeywords: string[];
  finalSeason?: string;
  finalType?: string;
};
type WardrobeItem = {
  id: string;
  thumb: string;
  category: string;
  colour: string;
  colourHex: string;
  paletteScore: number;
  kibbeScore: number;
  paletteNote: string;
  kibbeNote: string;
};

type Screen =
  | "01" | "02" | "03"
  | "04a" | "04b" | "04c" | "04d"
  | "05" | "06" | "07" | "08" | "09" | "10"
  | "11" | "12" | "12s" | "13" | "14" | "15" | "16" | "17";

// Constant lists
const SEASONS_BY_GROUP: Record<string, string[]> = {
  Spring: ["Light Spring", "Bright Spring", "Warm Spring", "True Spring"],
  Summer: ["Light Summer", "Cool Summer", "Soft Summer", "True Summer"],
  Autumn: ["Soft Autumn", "Warm Autumn", "Deep Autumn", "True Autumn"],
  Winter: ["Bright Winter", "Cool Winter", "Deep Winter", "True Winter"],
};
const KIBBE_BY_GROUP: Record<string, string[]> = {
  Dramatic: ["Dramatic", "Soft Dramatic"],
  Natural: ["Natural", "Soft Natural", "Flamboyant Natural"],
  Classic: ["Classic", "Soft Classic", "Dramatic Classic"],
  Gamine: ["Gamine", "Soft Gamine", "Flamboyant Gamine"],
  Romantic: ["Romantic", "Theatrical Romantic"],
};

// ──────────────────────────────────────────────────────────────────────────
// API helper
async function callClaude<T>(payload: {
  system: string;
  user: string;
  imageBase64?: string;
  imageMediaType?: string;
}): Promise<T> {
  const res = await fetch("/api/claude", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  if (!res.ok) {
    let msg = text;
    try {
      const parsed = JSON.parse(text);
      msg = parsed?.error || text;
    } catch {
      /* keep raw */
    }
    console.error("[callClaude] failed", res.status, msg);
    throw new Error(msg || `Request failed (${res.status})`);
  }
  return JSON.parse(text) as T;
}

function fileToBase64(file: File): Promise<{ data: string; mime: string; url: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      const result = reader.result as string;
      const data = result.split(",")[1] || "";
      resolve({ data, mime: file.type || "image/jpeg", url: result });
    };
    reader.readAsDataURL(file);
  });
}

// ──────────────────────────────────────────────────────────────────────────
function App() {
  const [screen, setScreen] = useState<Screen>("01");
  const [navTab, setNavTab] = useState<"wardrobe" | "outfits" | "results" | "profile">("wardrobe");

  // Onboarding choices
  const [colourKnown, setColourKnown] = useState(false);
  const [kibbeKnown, setKibbeKnown] = useState(false);
  const [selfie, setSelfie] = useState<{ data: string; mime: string; url: string } | null>(null);
  const [fullbody, setFullbody] = useState<{ data: string; mime: string; url: string } | null>(null);
  const [height, setHeight] = useState("");
  const [heightUnit, setHeightUnit] = useState<"cm" | "ft">("cm");
  const [knownSeason, setKnownSeason] = useState("");
  const [knownKibbe, setKnownKibbe] = useState("");

  // Results
  const [colour, setColour] = useState<ColourResult | null>(null);
  const [kibbe, setKibbe] = useState<KibbeResult | null>(null);
  const [meaning, setMeaning] = useState<StyleMeaning | null>(null);

  // Wardrobe
  const [wardrobe, setWardrobe] = useState<WardrobeItem[]>([]);
  const [pendingItems, setPendingItems] = useState<WardrobeItem[]>([]);
  const [flatlayImage, setFlatlayImage] = useState<{ data: string; mime: string; url: string } | null>(null);

  // Confirmation states for screens 06/07
  const [colourConfirmed, setColourConfirmed] = useState<Record<string, boolean>>({});
  const [kibbeConfirmed, setKibbeConfirmed] = useState<Record<string, boolean>>({});
  // Per-row overrides chosen by the user
  const [colourOverrides, setColourOverrides] = useState<Record<string, string>>({});
  const [kibbeOverrides, setKibbeOverrides] = useState<Record<string, string>>({});
  const [meaningLoading, setMeaningLoading] = useState(false);

  const goto = (s: Screen) => {
    window.scrollTo(0, 0);
    setScreen(s);
  };

  // route on confidence
  const routeAfterAnalysis = (c: ColourResult, k: KibbeResult) => {
    // both unclear → 08
    if (c.confidence === "unclear" && k.confidence === "unclear") return goto("08");
    if (c.confidence === "unclear") return goto("07");
    if (k.confidence === "unclear") return goto("06");
    return goto("06");
  };

  const fireAnalysis = async () => {
    goto("05");
    try {
      const tasks: Promise<unknown>[] = [];
      if (colourKnown) {
        tasks.push(
          Promise.resolve({
            season: knownSeason,
            confidence: "clear" as const,
            alternateSeason: null,
            features: { skinUndertone: "—", eyeColour: "—", hairColour: "—" },
            palette: ["#d8c2a8", "#a87560", "#5b3a2e", "#e8d5c0", "#3a2820", "#c89a7a"],
            reasoning: "User-provided.",
          }),
        );
      } else if (selfie) {
        tasks.push(
          callClaude<ColourResult>({
            system: `You are an expert colour season analyst trained in 12-season and 16-season colour theory. Analyse the portrait photo — focus only on natural features: skin undertone, eye colour, natural hair colour. DO NOT let clothing colour influence your assessment.\n\nFor each feature, return your best reading PLUS 3-4 ADJACENT alternatives that are plausible given what you see — not the full range of all possibilities. Think of it as a confidence range: options the person might reasonably correct you to. For example, if you read Medium brown hair, offer Light brown / Dark blonde / Dark brown — not Platinum blonde or Black. If you read Warm undertone, offer Neutral-warm / Neutral — not Cool or Olive. The original reading should NOT appear in the options array (only the alternatives).\n\nAllowed values:\n- Skin undertone: Warm | Cool | Neutral | Neutral-warm | Neutral-cool | Olive\n- Eye colour: Blue | Blue-grey | Grey | Green | Hazel-green | Hazel-brown | Light brown | Medium brown | Dark brown | Black-brown\n- Hair colour: Platinum blonde | Light blonde | Dark blonde | Light brown | Medium brown | Dark brown | Black | Red | Auburn\n\nAlso return a representative hex colour for each feature based on what you actually see in the photo (e.g. warm peachy skin = #E8B89A, cool = #C8BAD8, olive = #8B9B6A; eye colour hex matching the iris; hair colour hex matching the natural hair).\n\nReturn ONLY valid JSON, no other text:\n{\n  "season": string,\n  "confidence": "clear" | "borderline" | "unclear",\n  "alternateSeason": string | null,\n  "features": {\n    "skinUndertone": string,\n    "skinUndertoneOptions": [3-4 adjacent strings],\n    "eyeColour": string,\n    "eyeColourOptions": [3-4 adjacent strings],\n    "hairColour": string,\n    "hairColourOptions": [3-4 adjacent strings]\n  },\n  "featureSwatches": {\n    "skinUndertone": string (hex),\n    "eyeColour": string (hex),\n    "hairColour": string (hex)\n  },\n  "palette": [array of 6 hex colour codes],\n  "reasoning": string\n}`,
            user: "Please analyse the colour season from this portrait photo.",
            imageBase64: selfie.data,
            imageMediaType: selfie.mime,
          }),
        );
      }
      if (kibbeKnown) {
        tasks.push(
          Promise.resolve({
            type: knownKibbe,
            confidence: "clear" as const,
            alternateType: null,
            features: {
              boneStructure: "—",
              verticalLine: "—",
              bodyFlesh: "—",
              overallImpression: "User-provided",
            },
            reasoning: "User-provided.",
          }),
        );
      } else if (fullbody) {
        tasks.push(
          callClaude<KibbeResult>({
            system: `You are an expert Kibbe body type analyst with deep knowledge of all 13 Kibbe types. Analyse the full-body photo provided. Factor the user's height heavily in your vertical line assessment. Each feature reading must be a CONCISE LABEL of MAX 5 WORDS — not a sentence, not a paragraph. Each *Options array contains 3-4 short adjacent alternatives (also max 5 words each), excluding the chosen value. Return ONLY valid JSON, no other text:\n{\n  "type": string,\n  "confidence": "clear" | "borderline" | "unclear",\n  "alternateType": string | null,\n  "features": {\n    "boneStructure": string (max 5 words, e.g. "Delicate, narrow, rounded shoulders"),\n    "boneStructureOptions": [3-4 adjacent short alternatives],\n    "bodyFlesh": string (max 5 words, e.g. "Soft, curved, yin-dominant"),\n    "bodyFleshOptions": [3-4 adjacent short alternatives],\n    "verticalLine": string (max 5 words, e.g. "Petite, compact, short"),\n    "verticalLineOptions": [3-4 adjacent short alternatives],\n    "overallImpression": string (max 5 words)\n  },\n  "reasoning": string\n}`,
            user: `User height: ${height} ${heightUnit}. Please analyse this photo.`,
            imageBase64: fullbody.data,
            imageMediaType: fullbody.mime,
          }),
        );
      }
      const [c, k] = (await Promise.all(tasks)) as [ColourResult, KibbeResult];
      setColour(c);
      setKibbe(k);
      routeAfterAnalysis(c, k);
    } catch (e) {
      const msg = (e as Error).message || "Unknown error";
      toast(msg.slice(0, 100), {
        action: { label: "Retry", onClick: () => fireAnalysis() },
      });
      goto("04a");
    }
  };

  // Compute final feature values (override if user picked one, else original AI value)
  const finalColourFeatures = colour ? {
    skinUndertone: colourOverrides.skin ?? colour.features.skinUndertone,
    eyeColour: colourOverrides.eye ?? colour.features.eyeColour,
    hairColour: colourOverrides.hair ?? colour.features.hairColour,
  } : null;
  const finalKibbeFeatures = kibbe ? {
    boneStructure: kibbeOverrides.bone ?? kibbe.features.boneStructure,
    bodyFlesh: kibbeOverrides.flesh ?? kibbe.features.bodyFlesh,
    verticalLine: kibbeOverrides.line ?? kibbe.features.verticalLine,
  } : null;

  // API Call 3 — re-determine final type/season from confirmed features, then meaning.
  const runMeaning = async () => {
    if (!colour || !kibbe || !finalColourFeatures || !finalKibbeFeatures) return;
    setMeaningLoading(true);
    try {
      const m = await callClaude<StyleMeaning>({
        system: `You are a personal stylist expert in colour theory and Kibbe body typing. The user has confirmed/corrected the underlying feature readings. FIRST, re-determine the final colour season and final Kibbe type using the CONFIRMED features (not the original AI guesses) — return them as finalSeason and finalType. THEN write a personalised style narrative grounded in those confirmed features. Return ONLY valid JSON, no other text:\n{\n  "finalSeason": string,\n  "finalType": string,\n  "headline": string,\n  "palette": { "hero": [3 hex codes], "neutrals": [3 hex codes], "avoid": [2 hex codes] },\n  "silhouette": { "lines": string, "fabrics": string, "avoid": string },\n  "narrative": string,\n  "wearMore": [3 strings],\n  "avoid": [2 strings],\n  "kibbeDescription": string (exactly 2 sentences: what the type means + its key clothing principle),\n  "colourDescription": string (exactly 2 sentences: what the season means + its key palette characteristic),\n  "kibbeKeywords": [3 single-word tags],\n  "colourKeywords": [3 single-word tags]\n}`,
        user: `Colour season: ${colour.season} (confidence: ${colour.confidence}). Confirmed features: skin undertone ${finalColourFeatures.skinUndertone}, eye colour ${finalColourFeatures.eyeColour}, hair colour ${finalColourFeatures.hairColour}. Kibbe type: ${kibbe.type} (confidence: ${kibbe.confidence}). Confirmed features: bone structure ${finalKibbeFeatures.boneStructure}, body flesh ${finalKibbeFeatures.bodyFlesh}, vertical line ${finalKibbeFeatures.verticalLine}. Generate style meaning based on these confirmed values.`,
      });
      setMeaning(m);
      if (m.finalSeason) setColour({ ...colour, season: m.finalSeason });
      if (m.finalType) setKibbe({ ...kibbe, type: m.finalType });
    } catch (e) {
      toast(((e as Error).message || "Failed to generate meaning").slice(0, 100));
    } finally {
      setMeaningLoading(false);
    }
  };


  // ──────────────────────────────────────────────────────────────────────
  // Render
  let content: React.ReactNode = null;
  switch (screen) {
    case "01": content = <Screen01 onStart={() => goto("02")} />; break;
    case "02": content = <Screen02 onNext={() => goto("03")} />; break;
    case "03": content = <Screen03 onNext={() => goto("04a")} />; break;
    case "04a":
    case "04b":
    case "04c":
    case "04d":
      content = (
        <Screen04
          variant={screen}
          colourKnown={colourKnown}
          kibbeKnown={kibbeKnown}
          setColourKnown={(v) => { setColourKnown(v); updateUploadVariant(v, kibbeKnown, goto); }}
          setKibbeKnown={(v) => { setKibbeKnown(v); updateUploadVariant(colourKnown, v, goto); }}
          selfie={selfie}
          setSelfie={setSelfie}
          fullbody={fullbody}
          setFullbody={setFullbody}
          height={height}
          setHeight={setHeight}
          heightUnit={heightUnit}
          setHeightUnit={setHeightUnit}
          knownSeason={knownSeason}
          setKnownSeason={setKnownSeason}
          knownKibbe={knownKibbe}
          setKnownKibbe={setKnownKibbe}
          onAnalyse={fireAnalysis}
          onSkip={() => {
            // 04d — fabricate results from known values then jump
            setColour({
              season: knownSeason,
              confidence: "clear",
              alternateSeason: null,
              features: { skinUndertone: "—", eyeColour: "—", hairColour: "—" },
              palette: ["#d8c2a8", "#a87560", "#5b3a2e", "#e8d5c0", "#3a2820", "#c89a7a"],
              reasoning: "User-provided.",
            });
            setKibbe({
              type: knownKibbe,
              confidence: "clear",
              alternateType: null,
              features: { boneStructure: "—", verticalLine: "—", bodyFlesh: "—", overallImpression: "—" },
              reasoning: "User-provided.",
            });
            goto("11");
          }}
        />
      );
      break;
    case "05": content = <Screen05 fire={fireAnalysis} ready={!!colour && !!kibbe} onContinue={() => colour && kibbe && routeAfterAnalysis(colour, kibbe)} />; break;
    case "06": content = colour ? <Screen06 colour={colour} confirmed={colourConfirmed} setConfirmed={setColourConfirmed} overrides={colourOverrides} setOverrides={setColourOverrides} onContinue={() => { if (kibbe?.confidence === "unclear") { runMeaning(); goto("08"); } else { goto("07"); } }} /> : null; break;
    case "07": content = kibbe ? <Screen07 kibbe={kibbe} confirmed={kibbeConfirmed} setConfirmed={setKibbeConfirmed} overrides={kibbeOverrides} setOverrides={setKibbeOverrides} onContinue={() => { runMeaning(); goto("08"); }} /> : null; break;
    case "08": content = colour && kibbe ? <Screen08 colour={colour} kibbe={kibbe} meaning={meaning} loading={meaningLoading} onContinue={() => goto("09")} /> : null; break;
    case "09": content = meaning ? <Screen09 meaning={meaning} onContinue={() => goto("10")} /> : null; break;
    case "10": content = <Screen10 onContinue={() => goto("11")} />; break;
    case "11":
    case "16":
      content = <ScreenWardrobe items={wardrobe} onAdd={() => goto("12")} />;
      break;
    case "12": content = <Screen12 onFlatlay={() => goto("13")} onSingle={() => goto("12s")} />; break;
    case "12s": content = <Screen12Single colour={colour} kibbe={kibbe} onDone={(item) => { setWardrobe((w) => [item, ...w]); goto("16"); }} onCancel={() => goto("12")} />; break;
    case "13": content = <Screen13 onPhoto={(img) => { setFlatlayImage(img); goto("14"); }} />; break;
    case "14": content = <Screen14 image={flatlayImage} items={pendingItems} setItems={setPendingItems} colour={colour} kibbe={kibbe} onDone={() => goto("15")} />; break;
    case "15": content = <Screen15 items={pendingItems} setItems={setPendingItems} onSave={() => { setWardrobe((w) => [...pendingItems, ...w]); setPendingItems([]); goto("16"); }} />; break;
    case "17": content = colour && kibbe ? <Screen17 colour={colour} kibbe={kibbe} wardrobe={wardrobe} onRetakeColour={() => { setColourKnown(false); goto("04b"); }} onRetakeKibbe={() => { setKibbeKnown(false); goto("04c"); }} /> : null; break;
  }

  const showNav = ["11", "16", "17"].includes(screen) || (screen === "11" && wardrobe.length === 0);
  // include nav padding on these screens
  const hasNavClass = ["11", "16", "17"].includes(screen);

  return (
    <div className={hasNavClass ? "" : ""}>
      {content}
      {showNav && (
        <BottomNav
          tab={navTab}
          setTab={(t) => {
            setNavTab(t);
            if (t === "wardrobe") goto(wardrobe.length === 0 ? "11" : "16");
            else if (t === "results") goto("08");
            else if (t === "profile") goto("17");
            else if (t === "outfits") toast("Outfits — coming soon.");
          }}
        />
      )}
    </div>
  );
}

function updateUploadVariant(c: boolean, k: boolean, goto: (s: Screen) => void) {
  if (c && k) goto("04d");
  else if (c) goto("04b");
  else if (k) goto("04c");
  else goto("04a");
}

// ──────────────────────────────────────────────────────────────────────────
// Screens

function Screen01({ onStart }: { onStart: () => void }) {
  return (
    <div className="screen dark" style={{ justifyContent: "space-between" }}>
      <div>
        <div
          style={{
            width: 30,
            height: 30,
            borderRadius: "50%",
            background: "var(--color-primary)",
            color: "#0d0d0d",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontWeight: 700,
            fontSize: 17,
          }}
        >
          m
        </div>
      </div>
      <div style={{ textAlign: "center" }}>
        <h1
          style={{
            fontSize: 38,
            fontWeight: 700,
            letterSpacing: "-0.05em",
            margin: 0,
          }}
        >
          <span style={{ color: "#F0F0EB" }}>mis</span>
          <span style={{ color: "var(--color-primary)" }}>fit</span>
        </h1>
        <p style={{ marginTop: 16, color: "#555", fontSize: 9, letterSpacing: "0.16em", textTransform: "uppercase" }}>
          dress like yourself.
        </p>
      </div>
      <div>
        <button className="btn btn-primary-dark" onClick={onStart}>Get started</button>
        <a className="link-grey" href="#" onClick={(e) => { e.preventDefault(); toast("Already have account — coming soon."); }}>
          I already have an account
        </a>
      </div>
    </div>
  );
}

function Screen02({ onNext }: { onNext: () => void }) {
  const rows = [
    ["01", "Colour season", "From your selfie"],
    ["02", "Kibbe body type", "From your full-body photo"],
    ["03", "Wardrobe scoring", "Every item scored against both"],
  ];
  return (
    <div className="screen dark" style={{ justifyContent: "space-between" }}>
      <div>
        <div className="eyebrow">how it works</div>
        <h1 className="h1">Two photos.<br />Real answers.</h1>
        <div style={{ marginTop: 36, display: "flex", flexDirection: "column", gap: 24 }}>
          {rows.map(([n, label, sub]) => (
            <div key={n} style={{ display: "flex", gap: 18, alignItems: "baseline" }}>
              <div style={{ color: "var(--color-primary)", fontFamily: "var(--font-mono)", fontWeight: 700, fontSize: 17 }}>{n}</div>
              <div>
                <div style={{ fontWeight: 700, fontSize: 17 }}>{label}</div>
                <div style={{ color: "var(--color-grey)", fontSize: 13, marginTop: 2 }}>{sub}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
      <button className="btn btn-primary-dark" onClick={onNext}>Continue</button>
    </div>
  );
}

function Screen03({ onNext }: { onNext: () => void }) {
  const rows: [string, string][] = [
    ["check", "Deleted immediately after analysis"],
    ["check", "We store your results, not photos"],
    ["x", "Never used to train AI without consent"],
    ["x", "Never sold or shared"],
  ];
  return (
    <div className="screen" style={{ justifyContent: "space-between" }}>
      <div>
        <div style={{ background: "var(--color-primary)", padding: 20, display: "flex", gap: 14, alignItems: "center" }}>
          <i className="ti ti-shield-check" style={{ fontSize: 28 }} />
          <div style={{ fontWeight: 700, fontSize: 18 }}>Your photos stay yours</div>
        </div>
        <div style={{ marginTop: 24, display: "flex", flexDirection: "column", gap: 16 }}>
          {rows.map(([icon, text], i) => (
            <div key={i} style={{ display: "flex", gap: 12, alignItems: "center" }}>
              <i className={`ti ti-${icon}`} style={{ fontSize: 20, color: icon === "check" ? "#3a8a00" : "#aa3333" }} />
              <div style={{ fontSize: 15 }}>{text}</div>
            </div>
          ))}
        </div>
      </div>
      <button className="btn btn-primary-light" onClick={onNext}>Got it, let's go</button>
    </div>
  );
}

function Screen04(props: {
  variant: "04a" | "04b" | "04c" | "04d";
  colourKnown: boolean;
  kibbeKnown: boolean;
  setColourKnown: (v: boolean) => void;
  setKibbeKnown: (v: boolean) => void;
  selfie: { data: string; mime: string; url: string } | null;
  setSelfie: (v: { data: string; mime: string; url: string } | null) => void;
  fullbody: { data: string; mime: string; url: string } | null;
  setFullbody: (v: { data: string; mime: string; url: string } | null) => void;
  height: string;
  setHeight: (v: string) => void;
  heightUnit: "cm" | "ft";
  setHeightUnit: (v: "cm" | "ft") => void;
  knownSeason: string;
  setKnownSeason: (v: string) => void;
  knownKibbe: string;
  setKnownKibbe: (v: string) => void;
  onAnalyse: () => void;
  onSkip: () => void;
}) {
  const { variant } = props;
  const both = variant === "04d";
  const colourReady = props.colourKnown ? !!props.knownSeason : !!props.selfie;
  const kibbeReady = props.kibbeKnown ? !!props.knownKibbe : !!props.fullbody && !!props.height;
  const ready = colourReady && kibbeReady;

  const ctaLabel =
    variant === "04a" ? "Analyse my photos"
    : variant === "04b" ? "Analyse Kibbe only"
    : variant === "04c" ? "Analyse colour only"
    : "Go to my wardrobe";

  return (
    <div className="screen">
      <div className="eyebrow light">Step 1 of 3</div>
      <h1 className="h1">Upload your photos</h1>

      {/* Colour block */}
      <BlockUpload
        title="Colour season"
        known={props.colourKnown}
        setKnown={props.setColourKnown}
        photo={props.selfie}
        setPhoto={props.setSelfie}
        knownValue={props.knownSeason}
        setKnownValue={props.setKnownSeason}
        groups={SEASONS_BY_GROUP}
        icon="ti-face-id"
        photoLabel="Selfie"
        photoSub="Natural light · no filters"
        knownHint="Taken as your result — no photo needed."
      />

      <div style={{ height: 18 }} />

      {/* Kibbe block */}
      <BlockUpload
        title="Kibbe body type"
        known={props.kibbeKnown}
        setKnown={props.setKibbeKnown}
        photo={props.fullbody}
        setPhoto={props.setFullbody}
        knownValue={props.knownKibbe}
        setKnownValue={props.setKnownKibbe}
        groups={KIBBE_BY_GROUP}
        icon="ti-camera"
        photoLabel="Full-body photo"
        photoSub="Fitted clothing, head to toe"
        knownHint="Taken as your result — no photo needed."
        extra={!props.kibbeKnown ? (
          <div style={{ marginTop: 14 }}>
            <label style={{ fontSize: 11, letterSpacing: "0.06em", textTransform: "uppercase", color: "#666" }}>Height</label>
            <div style={{ display: "flex", gap: 10, marginTop: 6 }}>
              <input
                value={props.height}
                onChange={(e) => props.setHeight(e.target.value)}
                placeholder={props.heightUnit === "cm" ? "e.g. 168" : "e.g. 5'6\""}
                style={{ flex: 1, padding: 12, border: "1px solid #d0d0c8", background: "#fff", borderRadius: 0 }}
              />
              <div className="toggle-row" style={{ width: 110 }}>
                <button className={props.heightUnit === "cm" ? "active" : ""} onClick={() => props.setHeightUnit("cm")}>cm</button>
                <button className={props.heightUnit === "ft" ? "active" : ""} onClick={() => props.setHeightUnit("ft")}>ft</button>
              </div>
            </div>
          </div>
        ) : null}
      />

      {both && (
        <div style={{ marginTop: 20, borderLeft: "3px solid var(--color-primary)", padding: "10px 14px", background: "#fafaf6", fontSize: 13 }}>
          No photos needed. You'll go straight to your results.
        </div>
      )}

      <div style={{ marginTop: 28 }}>
        <button
          className={`btn ${ready ? "btn-primary-light" : "btn-disabled"}`}
          disabled={!ready}
          onClick={() => (both ? props.onSkip() : props.onAnalyse())}
        >
          {ctaLabel}
        </button>
      </div>
    </div>
  );
}

function BlockUpload(props: {
  title: string;
  known: boolean;
  setKnown: (v: boolean) => void;
  photo: { data: string; mime: string; url: string } | null;
  setPhoto: (v: { data: string; mime: string; url: string } | null) => void;
  knownValue: string;
  setKnownValue: (v: string) => void;
  groups: Record<string, string[]>;
  icon: string;
  photoLabel: string;
  photoSub: string;
  knownHint: string;
  extra?: React.ReactNode;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div style={{ border: "1px solid #d8d8d0", padding: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <div style={{ fontWeight: 700, fontSize: 15 }}>{props.title}</div>
        <div className="toggle-row" style={{ width: 160 }}>
          <button className={!props.known ? "active" : ""} onClick={() => props.setKnown(false)}>Analyse</button>
          <button className={props.known ? "active" : ""} onClick={() => props.setKnown(true)}>I know it</button>
        </div>
      </div>

      {!props.known ? (
        <>
          <div className="upload-zone" onClick={() => inputRef.current?.click()}>
            {props.photo ? (
              <img src={props.photo.url} alt="" style={{ maxHeight: 140, margin: "0 auto", display: "block" }} />
            ) : (
              <>
                <i className={`ti ${props.icon}`} style={{ fontSize: 32, color: "#888" }} />
                <div style={{ fontWeight: 600, marginTop: 8 }}>{props.photoLabel}</div>
                <div style={{ color: "#888", fontSize: 12, marginTop: 4 }}>{props.photoSub}</div>
              </>
            )}
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) props.setPhoto(await fileToBase64(f));
              }}
            />
          </div>
          {props.extra}
        </>
      ) : (
        <>
          <select
            value={props.knownValue}
            onChange={(e) => props.setKnownValue(e.target.value)}
            style={{ width: "100%", padding: 12, border: "1px solid #d0d0c8", background: "#fff", borderRadius: 0 }}
          >
            <option value="">Select…</option>
            {Object.entries(props.groups).map(([g, items]) => (
              <optgroup key={g} label={g}>
                {items.map((i) => <option key={i} value={i}>{i}</option>)}
              </optgroup>
            ))}
          </select>
          <div style={{ marginTop: 10, fontSize: 12, color: "#888" }}>{props.knownHint}</div>
        </>
      )}
    </div>
  );
}

function Screen05({ fire, ready, onContinue }: { fire: () => void; ready: boolean; onContinue: () => void }) {
  const firedRef = useRef(false);
  const [pct1, setPct1] = useState(8);
  const [pct2, setPct2] = useState(8);
  useEffect(() => {
    if (!firedRef.current) {
      firedRef.current = true;
      fire();
    }
    const t = setInterval(() => {
      setPct1((p) => (p < 95 ? p + Math.random() * 10 : p));
      setPct2((p) => (p < 95 ? p + Math.random() * 10 : p));
    }, 400);
    return () => clearInterval(t);
  }, [fire]);
  useEffect(() => {
    if (ready) {
      setPct1(100); setPct2(100);
      const t = setTimeout(onContinue, 300);
      return () => clearTimeout(t);
    }
  }, [ready, onContinue]);

  return (
    <div className="screen dark">
      <div className="eyebrow">Analysing</div>
      <h1 className="h1">Working on both at once…</h1>
      <div style={{ marginTop: 28, display: "flex", flexDirection: "column", gap: 16 }}>
        <div className="card">
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <div style={{ fontWeight: 700 }}>Colour analysis</div>
            <div style={{ fontSize: 12, color: "var(--color-grey)" }}>{Math.min(100, Math.round(pct1))}%</div>
          </div>
          <div className="progress-bar"><span style={{ width: `${Math.min(100, pct1)}%` }} /></div>
          <div style={{ fontSize: 12, color: "var(--color-grey)", marginTop: 8 }}>Reading skin, eye, hair tones</div>
        </div>
        <div className="card">
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <div style={{ fontWeight: 700 }}>Kibbe analysis</div>
            <div style={{ fontSize: 12, color: "var(--color-grey)" }}>{Math.min(100, Math.round(pct2))}%</div>
          </div>
          <div className="progress-bar"><span style={{ width: `${Math.min(100, pct2)}%` }} /></div>
          <div style={{ fontSize: 12, color: "var(--color-grey)", marginTop: 8 }}>Mapping bone, line, flesh</div>
        </div>
      </div>
      <div style={{ marginTop: 24, color: "#666", fontSize: 12, textAlign: "center" }}>~10 seconds</div>
    </div>
  );
}

function CheckRow({
  label,
  value,
  desc,
  swatch,
  confirmed,
  editing,
  onToggle,
  onEdit,
  options,
  onPick,
}: {
  label: string;
  value: string;
  desc?: string;
  swatch?: string;
  confirmed: boolean;
  editing: boolean;
  onToggle: () => void;
  onEdit: () => void;
  options?: string[];
  onPick?: (v: string) => void;
}) {
  return (
    <div
      onClick={() => !editing && onEdit()}
      style={{
        borderLeft: `3px solid ${editing ? "#fff" : confirmed ? "var(--color-primary)" : "#444"}`,
        background: confirmed && !editing ? "rgba(200,230,0,0.08)" : "transparent",
        padding: "14px 14px 14px 16px",
        marginBottom: 10,
        display: "flex",
        alignItems: "flex-start",
        gap: 12,
        cursor: "pointer",
      }}
    >
      <div style={{ flex: 1 }}>
        <div className="eyebrow" style={{ color: "var(--color-grey)" }}>{label}</div>
        <div style={{ fontWeight: 700, marginTop: 4, textDecoration: editing ? "line-through" : "none", opacity: editing ? 0.5 : 1 }}>
          {value} {editing && <i className="ti ti-pencil" style={{ marginLeft: 6, fontSize: 14 }} />}
        </div>
        {desc && <div style={{ fontSize: 12, color: "var(--color-grey)", marginTop: 2 }}>{desc}</div>}
        {editing && options && (
          <div style={{ marginTop: 10 }}>
            {options.map((o) => (
              <button
                key={o}
                className={`chip ${o === value ? "active" : ""}`}
                onClick={(e) => { e.stopPropagation(); onPick?.(o); }}
              >
                {o}
              </button>
            ))}
          </div>
        )}
      </div>
      {swatch && <div className="swatch" style={{ background: swatch }} />}
      <button
        onClick={(e) => { e.stopPropagation(); onToggle(); }}
        style={{
          width: 26,
          height: 26,
          borderRadius: "50%",
          background: confirmed ? "var(--color-primary)" : "transparent",
          border: confirmed ? "0" : "1.5px solid #444",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "#0d0d0d",
        }}
      >
        {confirmed && <i className="ti ti-check" style={{ fontSize: 14 }} />}
      </button>
    </div>
  );
}

function Screen06({
  colour,
  confirmed,
  setConfirmed,
  overrides,
  setOverrides,
  onContinue,
}: {
  colour: ColourResult;
  confirmed: Record<string, boolean>;
  setConfirmed: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  overrides: Record<string, string>;
  setOverrides: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  onContinue: () => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const rows = [
    {
      key: "skin",
      label: "Skin undertone",
      value: overrides.skin ?? colour.features.skinUndertone,
      desc: "Warm / cool / neutral cast",
      swatch: colour.featureSwatches?.skinUndertone,
      options: colour.features.skinUndertoneOptions ?? [],
    },
    {
      key: "eye",
      label: "Eye colour",
      value: overrides.eye ?? colour.features.eyeColour,
      swatch: colour.featureSwatches?.eyeColour ?? colour.palette[0],
      options: colour.features.eyeColourOptions ?? [],
    },
    {
      key: "hair",
      label: "Natural hair",
      value: overrides.hair ?? colour.features.hairColour,
      swatch: colour.featureSwatches?.hairColour ?? colour.palette[2],
      options: colour.features.hairColourOptions ?? [],
    },
  ];
  const allOk = rows.every((r) => confirmed[r.key]);

  return (
    <div className="screen dark">
      <div className="eyebrow">colour · check my read</div>
      <h1 className="h1">Does this look right?</h1>
      <div style={{ marginTop: 20 }}>
        {rows.map((r) => (
          <CheckRow
            key={r.key}
            label={r.label}
            value={r.value}
            swatch={r.swatch}
            desc={r.desc}
            confirmed={!!confirmed[r.key]}
            editing={editing === r.key}
            onEdit={() => setEditing(editing === r.key ? null : r.key)}
            onToggle={() => setConfirmed((c) => ({ ...c, [r.key]: !c[r.key] }))}
            options={editing === r.key ? r.options : undefined}
            onPick={(v) => {
              setOverrides((o) => ({ ...o, [r.key]: v }));
              setEditing(null);
              setConfirmed((c) => ({ ...c, [r.key]: true }));
            }}
          />
        ))}
      </div>
      <div style={{ marginTop: "auto" }}>
        <div style={{ fontSize: 12, color: "var(--color-grey)", textAlign: "center", padding: "12px 0" }}>
          {editing ? "Re-analysing with your correction…" : "Tap any row to correct it."}
        </div>
        <button
          className={`btn ${allOk ? "btn-primary-dark" : "btn-disabled"}`}
          disabled={!allOk}
          onClick={onContinue}
        >
          Confirm all to continue
        </button>
      </div>
    </div>
  );
}

function Screen07({
  kibbe, confirmed, setConfirmed, overrides, setOverrides, onContinue,
}: {
  kibbe: KibbeResult;
  confirmed: Record<string, boolean>;
  setConfirmed: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  overrides: Record<string, string>;
  setOverrides: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  onContinue: () => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const rows = [
    {
      key: "bone",
      label: "Bone structure",
      value: overrides.bone ?? kibbe.features.boneStructure,
      options: kibbe.features.boneStructureOptions ?? [],
    },
    {
      key: "flesh",
      label: "Body flesh",
      value: overrides.flesh ?? kibbe.features.bodyFlesh,
      options: kibbe.features.bodyFleshOptions ?? [],
    },
    {
      key: "line",
      label: "Vertical line",
      value: overrides.line ?? kibbe.features.verticalLine,
      options: kibbe.features.verticalLineOptions ?? [],
    },
  ];
  const allOk = rows.every((r) => confirmed[r.key]);
  return (
    <div className="screen dark">
      <div className="eyebrow">kibbe · check my read</div>
      <h1 className="h1">Does this look right?</h1>
      <div style={{ marginTop: 20 }}>
        {rows.map((r) => (
          <CheckRow
            key={r.key}
            label={r.label}
            value={r.value}
            confirmed={!!confirmed[r.key]}
            editing={editing === r.key}
            onEdit={() => setEditing(editing === r.key ? null : r.key)}
            onToggle={() => setConfirmed((c) => ({ ...c, [r.key]: !c[r.key] }))}
            options={editing === r.key ? r.options : undefined}
            onPick={(v) => {
              setOverrides((o) => ({ ...o, [r.key]: v }));
              setEditing(null);
              setConfirmed((c) => ({ ...c, [r.key]: true }));
            }}
          />
        ))}
      </div>
      <div style={{ marginTop: "auto" }}>
        <div style={{ fontSize: 12, color: "var(--color-grey)", textAlign: "center", padding: "12px 0" }}>
          {editing ? "Re-analysing with your correction…" : "Tap any row to correct it."}
        </div>
        <button
          className={`btn ${allOk ? "btn-primary-dark" : "btn-disabled"}`}
          disabled={!allOk}
          onClick={onContinue}
        >
          Confirm & find my type
        </button>
      </div>
    </div>
  );
}

function ConfBadge({ c }: { c: Confidence }) {
  const map = { clear: "badge-clear", borderline: "badge-borderline", unclear: "badge-unclear" } as const;
  return <span className={`badge ${map[c]}`}>{c}</span>;
}

function KeywordPills({ items, dark }: { items: string[]; dark?: boolean }) {
  return (
    <div style={{ marginTop: 12, display: "flex", gap: 6, flexWrap: "wrap" }}>
      {items.map((k) => (
        <span
          key={k}
          style={{
            display: "inline-block",
            padding: "4px 10px",
            borderRadius: 999,
            fontSize: 10,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            fontWeight: 700,
            background: dark ? "#1f1f1f" : "#f0f0eb",
            color: dark ? "var(--color-primary)" : "#333",
          }}
        >
          {k}
        </span>
      ))}
    </div>
  );
}

function Screen08({
  colour,
  kibbe,
  meaning,
  loading,
  onContinue,
}: {
  colour: ColourResult;
  kibbe: KibbeResult;
  meaning: StyleMeaning | null;
  loading: boolean;
  onContinue: () => void;
}) {
  return (
    <div className="screen" style={{ padding: 0, minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <div className="eyebrow" style={{ color: "var(--color-grey)", padding: "20px 20px 0" }}>Your results</div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", marginTop: 16, flex: 1, alignItems: "stretch" }}>
        <div style={{ background: "var(--color-dark)", color: "var(--color-cream)", padding: 20, minHeight: "100%" }}>
          <div className="eyebrow">Kibbe</div>
          <div className="serif-italic" style={{ fontSize: 28, lineHeight: 1.1, marginTop: 10 }}>{kibbe.type}</div>
          <div style={{ marginTop: 12 }}><ConfBadge c={kibbe.confidence} /></div>
          {kibbe.confidence === "borderline" && kibbe.alternateType && (
            <div className="serif-italic" style={{ marginTop: 12, fontSize: 13, color: "#bbb" }}>
              Between {kibbe.type} & {kibbe.alternateType} — proportions lean either way.
            </div>
          )}
          <div style={{ marginTop: 14, fontSize: 13, color: "#ddd", lineHeight: 1.5 }}>
            {loading && !meaning ? "Reading your style…" : meaning?.kibbeDescription || kibbe.features.overallImpression}
          </div>
          {meaning?.kibbeKeywords && <KeywordPills items={meaning.kibbeKeywords} dark />}
        </div>
        <div style={{ background: "#fff", padding: 20, minHeight: "100%" }}>
          <div className="eyebrow light">Colour</div>
          <div className="serif-italic" style={{ fontSize: 26, lineHeight: 1.1, marginTop: 10 }}>{colour.season}</div>
          <div style={{ marginTop: 12 }}><ConfBadge c={colour.confidence} /></div>
          <div style={{ marginTop: 14, fontSize: 13, color: "#555", lineHeight: 1.5 }}>
            {loading && !meaning ? "Reading your palette…" : meaning?.colourDescription || colour.features.skinUndertone}
          </div>
          {meaning?.colourKeywords && <KeywordPills items={meaning.colourKeywords} />}
          <div style={{ marginTop: 14, display: "flex", flexWrap: "wrap", gap: 8 }}>
            {colour.palette.slice(0, 6).map((c) => (
              <div key={c} className="swatch" style={{ background: c }} />
            ))}
          </div>
        </div>
      </div>
      <div style={{ background: "#fff", padding: 20 }}>
        <button
          className={`btn ${meaning ? "btn-primary-dark" : "btn-disabled"}`}
          disabled={!meaning}
          onClick={onContinue}
        >
          {meaning ? "What does this mean?" : "Generating…"}
        </button>
      </div>
    </div>
  );
}

function Screen09({ meaning, onContinue }: { meaning: StyleMeaning; onContinue: () => void }) {
  return (
    <div className="screen" style={{ padding: 0 }}>
      <div style={{ background: "var(--color-dark)", color: "#fff", padding: "28px 20px 36px" }}>
        <div className="eyebrow">your style story</div>
        <div className="serif-italic" style={{ fontSize: 26, lineHeight: 1.25, marginTop: 14 }}>
          “{meaning.headline}”
        </div>
      </div>
      <div style={{ padding: 22, flex: 1 }}>
        <div className="eyebrow light">Wear more of</div>
        <div style={{ marginTop: 12 }}>
          {meaning.wearMore.map((w, i) => (
            <div key={i} style={{ display: "flex", gap: 12, alignItems: "flex-start", marginBottom: 12 }}>
              <i className="ti ti-check" style={{ color: "#3a8a00", fontSize: 18, marginTop: 2 }} />
              <div>{w}</div>
            </div>
          ))}
        </div>
        <div className="eyebrow light" style={{ marginTop: 22 }}>Avoid</div>
        <div style={{ marginTop: 12 }}>
          {meaning.avoid.map((w, i) => (
            <div key={i} style={{ display: "flex", gap: 12, alignItems: "flex-start", marginBottom: 12 }}>
              <i className="ti ti-minus" style={{ color: "#888", fontSize: 18, marginTop: 2 }} />
              <div>{w}</div>
            </div>
          ))}
        </div>
      </div>
      <div style={{ padding: 20 }}>
        <button className="btn btn-primary-light" onClick={onContinue}>Continue</button>
      </div>
    </div>
  );
}

function Screen10({ onContinue }: { onContinue: () => void }) {
  const rows = [
    "A starting point, not a verdict",
    "Lighting affects accuracy — retake any time",
    "Borderline results are honest, not a failure",
    "Fashion is personal. Wear what you love.",
  ];
  return (
    <div className="screen" style={{ padding: 0 }}>
      <div style={{ background: "var(--color-primary)", padding: 28 }}>
        <div className="eyebrow" style={{ color: "#0d0d0d" }}>before you go</div>
        <div className="serif-italic" style={{ marginTop: 12, fontSize: 24, lineHeight: 1.2 }}>
          “These are guidelines, not a prison.”
        </div>
      </div>
      <div style={{ padding: 22, flex: 1 }}>
        {rows.map((r, i) => (
          <div key={i} style={{ display: "flex", gap: 12, alignItems: "flex-start", marginBottom: 14 }}>
            <span style={{ width: 6, height: 6, background: "#0d0d0d", borderRadius: "50%", marginTop: 8 }} />
            <div>{r}</div>
          </div>
        ))}
        <div className="serif-italic" style={{ color: "#666", marginTop: 18 }}>Use this as a lens, not a label.</div>
      </div>
      <div style={{ padding: 20 }}>
        <button className="btn btn-primary-light" onClick={onContinue}>Show my wardrobe</button>
      </div>
    </div>
  );
}

function ScreenWardrobe({ items, onAdd }: { items: WardrobeItem[]; onAdd: () => void }) {
  const [filter, setFilter] = useState("All");
  const filters = ["All", "Tops", "Bottoms", "Dresses", "Outerwear"];
  const filtered = items.filter((i) => filter === "All" || i.category.toLowerCase().startsWith(filter.toLowerCase().slice(0, -1)));
  return (
    <div className="screen has-nav">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>My wardrobe</h1>
        <div style={{ display: "flex", gap: 14 }}>
          {items.length > 0 && <i className="ti ti-search" style={{ fontSize: 22 }} />}
          <button onClick={onAdd}><i className="ti ti-plus" style={{ fontSize: 22 }} /></button>
        </div>
      </div>

      {items.length === 0 ? (
        <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center" }}>
          <i className="ti ti-hanger" style={{ fontSize: 64, color: "#d0d0ca" }} />
          <div style={{ fontWeight: 700, fontSize: 18, marginTop: 18 }}>No items yet</div>
          <div style={{ color: "var(--color-grey)", maxWidth: 280, marginTop: 8, fontSize: 14 }}>
            Add clothes and every piece gets scored against your colour season and Kibbe type.
          </div>
          <button className="btn btn-primary-light" style={{ marginTop: 24, maxWidth: 240 }} onClick={onAdd}>
            Add first items
          </button>
        </div>
      ) : (
        <>
          <div style={{ display: "flex", gap: 6, marginTop: 14, overflowX: "auto" }}>
            {filters.map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                style={{
                  padding: "8px 14px",
                  background: filter === f ? "#0d0d0d" : "#f0f0eb",
                  color: filter === f ? "#fff" : "#555",
                  fontSize: 12,
                  whiteSpace: "nowrap",
                }}
              >
                {f}
              </button>
            ))}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 16 }}>
            {filtered.map((it) => <ItemCard key={it.id} item={it} />)}
          </div>
          <div style={{ marginTop: 16, fontSize: 11, color: "#888", textAlign: "center" }}>
            Palette % · Kibbe match
          </div>
        </>
      )}
    </div>
  );
}

function ItemCard({ item, onRemove }: { item: WardrobeItem; onRemove?: () => void }) {
  return (
    <div style={{ background: "#fff", border: "1px solid #ececeb", padding: 10, position: "relative" }}>
      {onRemove && (
        <button onClick={onRemove} style={{ position: "absolute", top: 4, right: 6, fontSize: 16, color: "#888" }}>×</button>
      )}
      <div style={{ background: item.colourHex, height: 110, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <i className="ti ti-shirt" style={{ fontSize: 38, color: "rgba(255,255,255,0.7)" }} />
      </div>
      <div style={{ fontSize: 12, marginTop: 8, fontWeight: 600 }}>{item.colour} {item.category}</div>
      <div style={{ display: "flex", gap: 4, marginTop: 6 }}>
        <span style={{
          fontSize: 10,
          padding: "2px 6px",
          background: item.paletteScore >= 75 ? "#f0f9d0" : "#eee",
          color: item.paletteScore >= 75 ? "#3a5500" : "#777",
          fontWeight: 700,
        }}>
          {item.paletteScore}%
        </span>
        <span style={{ fontSize: 10, padding: "2px 6px", background: "#f0f9d0", color: "#3a5500", fontWeight: 700 }}>
          K {item.kibbeScore}
        </span>
      </div>
    </div>
  );
}

function Screen12({ onFlatlay, onSingle }: { onFlatlay: () => void; onSingle: () => void }) {
  return (
    <div className="screen">
      <div style={{ fontSize: 12, color: "#888", textTransform: "uppercase", letterSpacing: "0.08em" }}>Add items</div>
      <h1 className="h1">Choose how to add</h1>
      <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 20 }}>
        <button
          onClick={onFlatlay}
          style={{ background: "var(--color-primary)", padding: 18, display: "flex", alignItems: "center", gap: 14, textAlign: "left" }}
        >
          <i className="ti ti-stack-2" style={{ fontSize: 26 }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 700 }}>Flat-lay photo</div>
            <div style={{ fontSize: 12, color: "#333" }}>Multiple items at once</div>
          </div>
          <i className="ti ti-arrow-right" style={{ fontSize: 18 }} />
        </button>
        <button
          onClick={onSingle}
          style={{ background: "#fff", border: "1px solid #ececeb", padding: 18, display: "flex", alignItems: "center", gap: 14, textAlign: "left" }}
        >
          <i className="ti ti-shirt" style={{ fontSize: 26 }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 700 }}>Single item</div>
            <div style={{ fontSize: 12, color: "#777" }}>One at a time</div>
          </div>
          <i className="ti ti-arrow-right" style={{ fontSize: 18 }} />
        </button>
        <button
          disabled
          style={{ background: "#fff", border: "1px solid #ececeb", padding: 18, display: "flex", alignItems: "center", gap: 14, textAlign: "left", opacity: 0.4 }}
        >
          <i className="ti ti-link" style={{ fontSize: 26 }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 700 }}>Add by URL</div>
            <div style={{ fontSize: 12, color: "#777" }}>Paste a shop link</div>
          </div>
          <span style={{ background: "#eee", padding: "2px 8px", fontSize: 10, borderRadius: 999, textTransform: "uppercase", letterSpacing: "0.08em" }}>soon</span>
        </button>
      </div>
      <div style={{ marginTop: "auto", color: "#888", fontSize: 12, textAlign: "center" }}>
        Even 10 items is enough to start.
      </div>
    </div>
  );
}

function Screen13({ onPhoto }: { onPhoto: (img: { data: string; mime: string; url: string }) => void }) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const tips = [
    ["ti-sun", "Good light", "natural, no shadows"],
    ["ti-layout-grid", "No overlapping", "each piece visible"],
    ["ti-background", "Plain surface", "white floor or bed"],
    ["ti-camera", "Shoot overhead", "directly above"],
  ];
  const onPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const img = await fileToBase64(f);
    onPhoto(img);
  };
  return (
    <div className="screen">
      <h1 className="h1">Before you shoot</h1>
      <div style={{ marginTop: 18, display: "flex", flexDirection: "column", gap: 16 }}>
        {tips.map(([icon, label, sub]) => (
          <div key={icon} style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
            <i className={`ti ${icon}`} style={{ fontSize: 22, marginTop: 2 }} />
            <div>
              <div style={{ fontWeight: 700 }}>{label}</div>
              <div style={{ fontSize: 13, color: "#666" }}>{sub}</div>
            </div>
          </div>
        ))}
      </div>
      <div style={{ borderLeft: "3px solid var(--color-primary)", padding: "10px 14px", background: "#fafaf6", marginTop: 20, fontSize: 13 }}>
        Max 8 items per photo for best detection.
      </div>
      <div style={{ marginTop: "auto" }}>
        <input ref={inputRef} type="file" accept="image/*" capture="environment" style={{ display: "none" }} onChange={onPick} />
        <button className="btn btn-primary-light" onClick={() => inputRef.current?.click()}>Take flat-lay photo</button>
      </div>
    </div>
  );
}

function Screen12Single({
  colour, kibbe, onDone, onCancel,
}: {
  colour: ColourResult | null;
  kibbe: KibbeResult | null;
  onDone: (item: WardrobeItem) => void;
  onCancel: () => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [img, setImg] = useState<{ data: string; mime: string; url: string } | null>(null);
  const [category, setCategory] = useState("Top");
  const [loading, setLoading] = useState(false);
  const categories = ["Top", "Bottom", "Dress", "Outerwear", "Shoes", "Accessories"];

  const onPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setImg(await fileToBase64(f));
  };

  const onAnalyse = async () => {
    if (!img || !colour || !kibbe) return;
    setLoading(true);
    try {
      const r = await callClaude<Omit<WardrobeItem, "id" | "thumb">>({
        system: `You are a fashion analyst expert in colour theory and Kibbe styling. Analyse a clothing item photo against the user's colour season and Kibbe type. The user already labelled the category as "${category}" — use it. Return ONLY valid JSON:\n{\n  "category": "${category}",\n  "colour": string,\n  "colourHex": string,\n  "paletteScore": number (0-100),\n  "kibbeScore": number (0-100),\n  "paletteNote": string,\n  "kibbeNote": string\n}`,
        user: `User colour season: ${colour.season}. Kibbe type: ${kibbe.type}. Analyse this ${category}.`,
        imageBase64: img.data,
        imageMediaType: img.mime,
      });
      onDone({ ...r, id: crypto.randomUUID(), thumb: img.url, category, colourHex: r.colourHex || "#888" });
    } catch (e) {
      toast(((e as Error).message || "Unknown error").slice(0, 100));
      setLoading(false);
    }
  };

  return (
    <div className="screen">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <button onClick={onCancel} style={{ fontSize: 14, color: "#888" }}>← Back</button>
        <div className="eyebrow light">Single item</div>
      </div>
      <h1 className="h1">Add one item</h1>

      <input ref={inputRef} type="file" accept="image/*" capture="environment" style={{ display: "none" }} onChange={onPick} />
      <div
        onClick={() => inputRef.current?.click()}
        className="upload-zone"
        style={{ marginTop: 16, minHeight: 220, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", overflow: "hidden" }}
      >
        {img ? (
          <img src={img.url} alt="" style={{ maxWidth: "100%", maxHeight: 280, objectFit: "contain" }} />
        ) : (
          <div style={{ textAlign: "center", color: "#888" }}>
            <i className="ti ti-camera" style={{ fontSize: 36 }} />
            <div style={{ marginTop: 8, fontSize: 13 }}>Tap to take or choose a photo</div>
          </div>
        )}
      </div>

      <div style={{ marginTop: 18, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.08em", color: "#888" }}>Category</div>
      <div style={{ display: "flex", flexWrap: "wrap", marginTop: 8 }}>
        {categories.map((c) => (
          <button
            key={c}
            onClick={() => setCategory(c)}
            className={`chip ${category === c ? "active" : ""}`}
          >
            {c}
          </button>
        ))}
      </div>

      <div style={{ marginTop: "auto", paddingTop: 24 }}>
        <button
          className={`btn ${img && !loading ? "btn-primary-light" : "btn-disabled"}`}
          disabled={!img || loading}
          onClick={onAnalyse}
        >
          {loading ? "Analysing…" : "Analyse this item"}
        </button>
      </div>
    </div>
  );
}

function Screen14({
  image, items, setItems, colour, kibbe, onDone,
}: {
  image: { data: string; mime: string; url: string } | null;
  items: WardrobeItem[];
  setItems: React.Dispatch<React.SetStateAction<WardrobeItem[]>>;
  colour: ColourResult | null;
  kibbe: KibbeResult | null;
  onDone: () => void;
}) {
  const steps = ["Detecting items", "Cropping each item", "Scoring palette & Kibbe fit", "Saving to wardrobe"];
  const [active, setActive] = useState(0);
  const startedRef = useRef(false);

  useEffect(() => {
    const t = setInterval(() => setActive((a) => Math.min(a + 1, steps.length - 1)), 800);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    setItems([]);
    if (!colour || !kibbe || !image) {
      const t = setTimeout(onDone, 1200);
      return () => clearTimeout(t);
    }
    (async () => {
      // Simulated detection: run API Call 4 once per detected item, all on
      // the same uploaded flat-lay image. The model returns one item's data
      // per call; we run a few to mimic multi-item detection.
      const detections = 4;
      for (let i = 0; i < detections; i++) {
        try {
          const r = await callClaude<Omit<WardrobeItem, "id" | "thumb">>({
            system: `You are a fashion analyst expert in colour theory and Kibbe styling. Look at this flat-lay photo and pick item #${i + 1} (different from the others). Analyse it against the user's colour season and Kibbe type. Return ONLY valid JSON for that single item:\n{\n  "category": "Top" | "Bottom" | "Dress" | "Outerwear" | "Shoes" | "Accessories",\n  "colour": string,\n  "colourHex": string,\n  "paletteScore": number (0-100),\n  "kibbeScore": number (0-100),\n  "paletteNote": string,\n  "kibbeNote": string\n}`,
            user: `User colour season: ${colour.season}. Kibbe type: ${kibbe.type}. Analyse item ${i + 1} from this flat-lay.`,
            imageBase64: image.data,
            imageMediaType: image.mime,
          });
          setItems((arr) => [...arr, { ...r, id: crypto.randomUUID(), thumb: image.url, colourHex: r.colourHex || "#888" }]);
        } catch (e) {
          toast(((e as Error).message || "Unknown error").slice(0, 100));
          break;
        }
      }
      setTimeout(onDone, 600);
    })();
  }, [image, colour, kibbe, onDone, setItems]);

  return (
    <div className="screen dark">
      <div className="eyebrow">Analysing flat-lay</div>
      <h1 className="h1">Detecting & scoring</h1>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginTop: 16 }}>
        {Array.from({ length: 6 }).map((_, i) => {
          const detected = i < items.length;
          return (
            <div
              key={i}
              style={{
                aspectRatio: "1",
                background: detected ? "#1a2a0a" : "#1a1a1a",
                position: "relative",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <i className="ti ti-shirt" style={{ fontSize: 26, color: detected ? "var(--color-primary)" : "rgba(255,255,255,0.18)" }} />
              {detected && (
                <span style={{ position: "absolute", top: 6, right: 6, width: 6, height: 6, borderRadius: "50%", background: "var(--color-primary)" }} />
              )}
            </div>
          );
        })}
      </div>
      <div style={{ marginTop: 24, display: "flex", flexDirection: "column", gap: 10 }}>
        {steps.map((s, i) => (
          <div key={s} style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <i className={`ti ${i < active ? "ti-check" : i === active ? "ti-loader-2" : "ti-circle"}`} style={{
              color: i < active ? "var(--color-primary)" : i === active ? "#fff" : "#444", fontSize: 16,
            }} />
            <div style={{ color: i === active ? "#fff" : i < active ? "#aaa" : "#666", fontWeight: i === active ? 700 : 400, fontSize: 14 }}>{s}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Screen15({
  items, setItems, onSave,
}: {
  items: WardrobeItem[];
  setItems: React.Dispatch<React.SetStateAction<WardrobeItem[]>>;
  onSave: () => void;
}) {
  return (
    <div className="screen">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>Review items</h1>
          <div style={{ fontSize: 12, color: "#888" }}>{items.length} detected · tap to edit</div>
        </div>
        <button
          onClick={onSave}
          style={{ background: "var(--color-primary)", color: "#0d0d0d", padding: "10px 16px", fontWeight: 700, fontSize: 12, letterSpacing: "0.08em", textTransform: "uppercase" }}
        >
          Save all
        </button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 16 }}>
        {items.map((it) => (
          <ItemCard
            key={it.id}
            item={it}
            onRemove={() => setItems((arr) => arr.filter((x) => x.id !== it.id))}
          />
        ))}
      </div>
    </div>
  );
}

function Screen17({
  colour, kibbe, wardrobe, onRetakeColour, onRetakeKibbe,
}: {
  colour: ColourResult; kibbe: KibbeResult; wardrobe: WardrobeItem[];
  onRetakeColour: () => void; onRetakeKibbe: () => void;
}) {
  const avg = wardrobe.length ? Math.round(wardrobe.reduce((s, i) => s + (i.paletteScore + i.kibbeScore) / 2, 0) / wardrobe.length) : 0;
  const above = wardrobe.filter((i) => (i.paletteScore + i.kibbeScore) / 2 >= 75).length;
  return (
    <div className="screen has-nav">
      <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>Profile</h1>
      <div style={{ marginTop: 20, display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ background: "#fff", padding: 14, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <div className="eyebrow light">Colour season</div>
            <div style={{ fontWeight: 700, marginTop: 4 }}>{colour.season}</div>
          </div>
          <ConfBadge c={colour.confidence} />
        </div>
        <div style={{ background: "#fff", padding: 14, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <div className="eyebrow light">Kibbe type</div>
            <div style={{ fontWeight: 700, marginTop: 4 }}>{kibbe.type}</div>
          </div>
          <ConfBadge c={kibbe.confidence} />
        </div>
      </div>
      <div style={{ display: "flex", marginTop: 22, background: "#fff", padding: "14px 0" }}>
        <Stat label="Items" value={wardrobe.length} />
        <Divider />
        <Stat label="Avg match" value={`${avg}%`} />
        <Divider />
        <Stat label="Above 75%" value={above} />
      </div>
      <div style={{ display: "flex", gap: 10, marginTop: 22 }}>
        <button className="btn btn-primary-light" onClick={onRetakeColour}>Retake colour</button>
        <button className="btn btn-primary-light" onClick={onRetakeKibbe}>Retake Kibbe</button>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div style={{ flex: 1, textAlign: "center" }}>
      <div style={{ fontWeight: 700, fontSize: 20 }}>{value}</div>
      <div style={{ fontSize: 11, color: "#888", marginTop: 2 }}>{label}</div>
    </div>
  );
}
function Divider() {
  return <div style={{ width: 1, background: "#eee" }} />;
}

function BottomNav({
  tab, setTab,
}: {
  tab: string;
  setTab: (t: "wardrobe" | "outfits" | "results" | "profile") => void;
}) {
  const tabs: [string, string, string][] = [
    ["wardrobe", "ti-hanger", "Wardrobe"],
    ["outfits", "ti-shirt-sport", "Outfits"],
    ["results", "ti-sparkles", "Results"],
    ["profile", "ti-user", "Profile"],
  ];
  return (
    <div className="bottom-nav">
      {tabs.map(([k, i, l]) => (
        <button key={k} className={tab === k ? "active" : ""} onClick={() => setTab(k as "wardrobe" | "outfits" | "results" | "profile")}>
          <i className={`ti ${i}`} />
          <div>{l}</div>
        </button>
      ))}
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────
// Flat-lay: fake the photo step, then run real API calls for 4 stub items.
// (No camera permission flow in this demo — we synthesise 4 items and call
// the scoring API for each with a tiny generated colour swatch.)
async function triggerFlatlay(
  onDone: () => void,
  setItems: React.Dispatch<React.SetStateAction<WardrobeItem[]>>,
  colour: ColourResult | null,
  kibbe: KibbeResult | null,
) {
  onDone();
  setItems([]);
  if (!colour || !kibbe) return;

  // We don't have a real flat-lay so simulate 4 items locally — and run a
  // single API call per item using a tiny solid colour image as placeholder.
  const stubs = [
    { hex: "#3b5b7a", name: "Navy" },
    { hex: "#c8a878", name: "Camel" },
    { hex: "#1a1a1a", name: "Black" },
    { hex: "#e8c2a0", name: "Blush" },
  ];

  for (const stub of stubs) {
    try {
      // generate a tiny base64 PNG of solid colour
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 64;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = stub.hex;
      ctx.fillRect(0, 0, 64, 64);
      const dataUrl = canvas.toDataURL("image/png");
      const base64 = dataUrl.split(",")[1];

      const r = await callClaude<Omit<WardrobeItem, "id" | "thumb">>({
        system: `You are a fashion analyst expert in colour theory and Kibbe styling. Analyse a clothing item photo against the user's colour season and Kibbe type. Return ONLY valid JSON, no other text:\n{\n  "category": "Top" | "Bottom" | "Dress" | "Outerwear" | "Shoes" | "Accessories",\n  "colour": string,\n  "colourHex": string,\n  "paletteScore": number (0-100),\n  "kibbeScore":   number (0-100),\n  "paletteNote":  string,\n  "kibbeNote":    string\n}`,
        user: `User colour season: ${colour.season}. Kibbe type: ${kibbe.type}. Analyse this item.`,
        imageBase64: base64,
        imageMediaType: "image/png",
      });
      setItems((arr) => [...arr, { ...r, id: crypto.randomUUID(), thumb: dataUrl, colourHex: r.colourHex || stub.hex }]);
    } catch (e) {
      toast(((e as Error).message || "Unknown error").slice(0, 100));
    }
  }
}
