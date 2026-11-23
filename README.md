# misfit

Build a mobile web app called "misfit" (always lowercase) with the tagline "dress like yourself."

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
TECH SETUP
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Stack: React web app optimised for mobile (375–430 px viewport).
Fonts: import Space Grotesk (400/500/700) and Space Mono (400/700) from Google Fonts. Also import DM Serif Display (italic).
Icons: Tabler Icons webfont — https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@latest/tabler-icons.min.css
API model: claude-sonnet-4-20250514 for all API calls.
API key: read from environment variable ANTHROPIC_API_KEY — all Claude calls must go through a server-side Edge Function. Never expose the key in client-side code.
State: React state only. No localStorage, no sessionStorage, no database, no persistent storage of any kind.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
CSS VARIABLES (apply globally)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

--color-primary: #C8E600   (chartreuse — all CTAs and accents)
--color-dark:    #0D0D0D   (dark backgrounds and text)
--color-cream:   #F0F0EB   (light backgrounds)
--color-grey:    #888888   (muted / secondary text)
--font-main:     'Space Grotesk', sans-serif
--font-mono:     'Space Mono', monospace

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
DESIGN RULES — NO EXCEPTIONS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

- Sharp corners everywhere: border-radius 0 or 2px on all buttons, cards, inputs. Never rounded corners except pill badges.
- CTA on dark screens: background #C8E600, color #0D0D0D, Space Grotesk Bold, uppercase, letter-spacing 0.08em.
- CTA on light screens: background #0D0D0D, color #F0F0EB.
- Disabled CTA: background #E0E0DA, color #999.
- No gradients. No drop shadows. Flat colour only.
- Body: Space Grotesk 15px, line-height 1.5.
- Eyebrow labels: 9px, uppercase, letter-spacing 0.1em, color #C8E600 on dark / #888 on light.
- DM Serif Display italic: used only for pull-quotes on Screens 09 and 10.
- Confidence badges — CLEAR: bg #C8E600 text #0D0D0D / BORDERLINE: bg #FFC107 text #3a2d00 / UNCLEAR: bg #444 text #ccc.
- Bottom navigation: appears from Screen 11 onward ONLY. Not on any onboarding screen.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
THE 4 API CALLS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

API CALL 1 — KIBBE ANALYSIS (fires on Screen 05)
System prompt:
"You are an expert Kibbe body type analyst with deep knowledge of all 13 Kibbe types. Analyse the full-body photo provided. Factor the user's height heavily in your vertical line assessment. Return ONLY valid JSON, no other text:
{
  "type": string,
  "confidence": "clear" | "borderline" | "unclear",
  "alternateType": string | null,
  "features": {
    "boneStructure": string,
    "verticalLine": string,
    "fleshDistribution": string,
    "overallImpression": string
  },
  "reasoning": string
}"
User message: "User height: [HEIGHT] [UNIT]. Please analyse this photo." + base64 image.

API CALL 2 — COLOUR ANALYSIS (fires on Screen 05, parallel to Call 1)
System prompt:
"You are an expert colour season analyst trained in 12-season and 16-season colour theory. Analyse the portrait photo — focus only on natural features: skin undertone, eye colour, natural hair colour. DO NOT let clothing colour influence your assessment. Return ONLY valid JSON, no other text:
{
  "season": string,
  "confidence": "clear" | "borderline" | "unclear",
  "alternateSeason": string | null,
  "features": {
    "skinUndertone": string,
    "eyeColour": string,
    "hairColour": string
  },
  "palette": [array of 6 hex colour codes],
  "reasoning": string
}"
User message: "Please analyse the colour season from this portrait photo." + base64 image.

API CALL 3 — STYLE MEANING (fires after both Call 1 + Call 2 complete)
System prompt:
"You are a personal stylist expert in colour theory and Kibbe body typing. Given the user's colour season and Kibbe type, write a personalised style narrative. Return ONLY valid JSON, no other text:
{
  "headline": string,
  "palette": {
    "hero":     [3 hex codes],
    "neutrals": [3 hex codes],
    "avoid":    [2 hex codes]
  },
  "silhouette": {
    "lines":   string,
    "fabrics": string,
    "avoid":   string
  },
  "narrative": string,
  "wearMore": [3 strings],
  "avoid":    [2 strings]
}"
User message: "Colour season: [SEASON] (confidence: [CONFIDENCE]). Kibbe type: [TYPE] (confidence: [CONFIDENCE]). Generate style meaning."

API CALL 4 — WARDROBE ITEM SCORING (fires per item, Screens 15–16)
System prompt:
"You are a fashion analyst expert in colour theory and Kibbe styling. Analyse a clothing item photo against the user's colour season and Kibbe type. Return ONLY valid JSON, no other text:
{
  "category": "Top" | "Bottom" | "Dress" | "Outerwear" | "Shoes" | "Accessories",
  "colour": string,
  "colourHex": string,
  "paletteScore": number (0–100),
  "kibbeScore":   number (0–100),
  "paletteNote":  string,
  "kibbeNote":    string
}"
User message: "User colour season: [SEASON]. Kibbe type: [TYPE]. Analyse this item." + base64 image.

All API calls: wrap in try/catch. On any failure show a calm toast: "Something went wrong — tap to try again." Never show raw error messages. Never use the word "error" or "failed" in user-facing strings.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
17 SCREENS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

SCREEN 01 — SPLASH
Dark background #0D0D0D full screen. Top-left: circular chartreuse badge (30px) with lowercase "m" in black. Center: wordmark "misfit" — "mis" in #F0F0EB, "fit" in #C8E600, Space Grotesk Bold 38px, tracking -0.05em. Below: "dress like yourself." in #555, 9px, tracking 0.16em. Bottom: full-width chartreuse CTA "Get started". Below that: grey text link "I already have an account".

SCREEN 02 — WHAT WE'LL DO
Dark screen. Eyebrow label: "how it works". Heading: "Two photos. Real answers." Three numbered rows (01 / 02 / 03) with chartreuse number, bold label, grey sub-label: 01 Colour season — From your selfie / 02 Kibbe body type — From your full-body photo / 03 Wardrobe scoring — Every item scored against both. Bottom: chartreuse CTA "Continue".

SCREEN 03 — PRIVACY
Light/cream screen. Chartreuse header block with ti-shield-check icon + "Your photos stay yours". Four rows with check/x icon + text: ✓ Deleted immediately after analysis / ✓ We store your results, not photos / ✗ Never used to train AI without consent / ✗ Never sold or shared. Bottom: dark CTA "Got it, let's go".

SCREEN 04a — UPLOAD (both analyse)
Light screen. Step label "Step 1 of 3". Title "Upload your photos". Two bordered blocks: [Colour season block] header + toggle [Analyse | I know it] + dashed upload zone with ti-face-id icon, label "Selfie", sub "Natural light · no filters". [Kibbe block] header + toggle [Analyse | I know it] + dashed upload zone with ti-camera icon + height input field with cm/ft toggle below. CTA "Analyse my photos" (disabled until both photos uploaded and height entered).

SCREEN 04b — UPLOAD (colour known)
Same as 04a but Colour block toggle shows "I know it" selected. Upload zone replaced by dropdown of all 16 seasons in 4 groups (Spring/Summer/Autumn/Winter). Hint: "Taken as your result — no photo needed." CTA changes to "Analyse Kibbe only".

SCREEN 04c — UPLOAD (Kibbe known)
Same as 04a but Kibbe block toggle shows "I know it" selected. Upload zone replaced by dropdown of all 13 Kibbe types in 5 groups. No height field. CTA changes to "Analyse colour only".

SCREEN 04d — UPLOAD (both known)
Both blocks show dropdowns. No upload zones. No height input. Chartreuse left-border note: "No photos needed. You'll go straight to your results." CTA: "Go to my wardrobe" → skips to Screen 11.

SCREEN 05 — LOADING
Dark screen. Eyebrow: "Analysing". Heading: "Working on both at once…" Two dark progress cards (bg #1A1A1A): Card 1 — Colour analysis with animated chartreuse progress bar + status text. Card 2 — Kibbe analysis with animated chartreuse progress bar + status text. Footer: "~10 seconds" in muted grey. This screen fires API Call 1 and API Call 2 using Promise.all. On both complete → fire API Call 3 → navigate to Screen 06.

SCREEN 06 — CHECK MY READ (colour)
Dark screen. Eyebrow: "colour · check my read". Heading: "Does this look right?" Three observation rows: Skin undertone / Eye colour / Natural hair. Each row: feature label + AI value + description + colour swatch circle + confirm circle. Confirmed rows: chartreuse left border + #F8FDE0 background tint + chartreuse tick circle. Unconfirmed: grey left border + grey tick circle. Hint bar: "Tap any row to correct it." Bottom: disabled CTA "Confirm all to continue" — enables when all rows confirmed.

SCREEN 06b — CHECK MY READ (correction open)
Same as 06 but one row is in edit mode. Edit row: dark left border, strikethrough on old value, pencil icon, correction chips below. Chips: selected chip is bg #0D0D0D text #C8E600; unselected is bg #F5F5F0 text #555. Hint bar changes to: "Re-analysing with your correction…" CTA activates: "Confirm & re-analyse".

SCREEN 07 — CHECK MY READ (Kibbe)
Same pattern as Screen 06 but three body features: Bone structure / Body flesh / Vertical line. All rows shown in confirmed state. CTA: "Confirm & find my type".

SCREEN 08a — RESULTS (confident)
Dark screen. Eyebrow: "Your results". Split two-column layout — left column dark, right column white. Left: Kibbe type in DM Serif Display italic, CLEAR badge (chartreuse), short description, two tags. Right: colour season in DM Serif Display italic, CLEAR badge (light green bg), short description, 6 colour dot swatches. Bottom bar white bg: chartreuse CTA "What does this mean?"

SCREEN 08b — RESULTS (borderline)
Same layout as 08a. Kibbe column shows BORDERLINE badge (amber), plus italic note: "Between [Type A] & [Type B] — proportions lean either way." Colour column shows CLEAR. CTA: "What does this mean?"

SCREEN 09 — STYLE MEANING
Dark header: eyebrow "your style story" + DM Serif Display italic pull-quote in white (from API Call 3 headline field). Light body: "Wear more of" section — 3 rows with ti-check icon (green) + text. "Avoid" section — 2 rows with ti-minus icon (grey) + text. Data from API Call 3 wearMore and avoid arrays. CTA: "Continue".

SCREEN 10 — HONEST AI DISCLAIMER
Light screen. Chartreuse header block. Eyebrow: "before you go". DM Serif Display italic: '"These are guidelines, not a prison."' Four bullet rows with dot + text: A starting point, not a verdict / Lighting affects accuracy — retake any time / Borderline results are honest, not a failure / Fashion is personal. Wear what you love. Italic footer: "Use this as a lens, not a label." CTA: "Show my wardrobe".

SCREEN 11 — WARDROBE (empty)
Light screen. Header row: "My wardrobe" + ti-plus icon. Empty state centred: large ti-hanger icon in #D0D0CA, "No items yet" bold, sub-text "Add clothes and every piece gets scored against your colour season and Kibbe type.", CTA "Add first items". FIRST SCREEN WITH BOTTOM NAV: 4 tabs — Wardrobe (active) / Outfits / Results / Profile.

SCREEN 12 — ADD ITEMS
Light screen. Header: "Add items" / "Choose how to add". Three action rows: [Flat-lay photo] — chartreuse background, ti-stack-2 icon, "Multiple items at once", ti-arrow-right. [Single item] — white bg, ti-shirt icon, "One at a time". [Add by URL] — 40% opacity, ti-link icon, "Paste a shop link", "soon" badge. Footer: "Even 10 items is enough to start."

SCREEN 13 — FLAT-LAY GUIDE
Light screen. Header: "Before you shoot". Four tip rows with icon + bold label + detail: ti-sun Good light — natural, no shadows / ti-layout-grid No overlapping — each piece visible / ti-background Plain surface — white floor or bed / ti-camera Shoot overhead — directly above. Chartreuse left-border tip block: "Max 8 items per photo for best detection." CTA: "Take flat-lay photo".

SCREEN 14 — FLAT-LAY PROCESSING
Dark screen. Eyebrow: "Analysing flat-lay". Title: "Detecting & scoring". 3×2 grid — detected cells: dark green bg #1A2A0A, ti-shirt icon in chartreuse, chartreuse dot top-right. Pending cells: dark bg, dim dots icon at 25% opacity. Progress steps list (4 steps): Detecting items ✓ / Cropping each item ✓ / Scoring palette & Kibbe fit (active, bold white) / Saving to wardrobe.

SCREEN 15 — ITEM REVIEW
Light screen. Header: "Review items" / "N detected · tap to edit" + "Save all" button (chartreuse). 2-column grid of item cards. Each card: coloured thumbnail bg + ti-shirt icon, item name, two score badges. Score badge palette %: green bg #F0F9D0 if ≥75%, grey bg if <50%. Kibbe badge always green. Tap × top-right corner to remove item.

SCREEN 16 — WARDROBE (populated)
Light screen. Header: "My wardrobe" + ti-search + ti-plus icons. Filter tabs: All (active) / Tops / Bottoms / Dresses / Outerwear. 2-column item grid, same card style as Screen 15. Legend row: Palette % · Kibbe match. Bottom nav: Wardrobe (active).

SCREEN 17 — PROFILE
Light screen. Header: "Profile". Two result rows: Colour season — value — confidence badge / Kibbe type — value — confidence badge. 3-column stats strip with dividers: total items / avg match % / items above 75%. Actions: two dark buttons side by side — "Retake colour" + "Retake Kibbe". Bottom nav: Profile (active).

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
CONFIDENCE STATE ROUTING
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

After Screen 05 both API calls return, route based on confidence fields:
- Both CLEAR → Screen 06 → Screen 07 → Screen 08a → Screen 09 → Screen 10
- Either BORDERLINE → show both check screens, display both types on Screen 08b
- Colour UNCLEAR → skip Screen 06, show UNCLEAR badge on Screen 08 with photo guidance
- Kibbe UNCLEAR → skip Screen 07, show UNCLEAR badge on Screen 08 with photo guidance
- Both UNCLEAR → skip 06 and 07, show both UNCLEAR badges, offer retake or continue

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
NAVIGATION RULES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

- Screens 01–10: no bottom nav, no back button, linear forward flow only.
- Screens 11–17: bottom nav always visible (Wardrobe / Outfits / Results / Profile).
- + button on Screen 11 → Screen 12.
- Outfits tab → empty state "Coming soon".
- Results tab → re-opens Screen 08 with saved result.
- Profile "Retake colour" → Screen 04b flow. "Retake Kibbe" → Screen 04c flow.
- After flat-lay: Screen 13 → 14 → 15 → 16.
- After single item upload: upload → category confirm → API Call 4 → Screen 16.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
DO NOT BUILD
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

- No user authentication or login system
- No payment processing
- No database or persistent storage (React state only, session lifetime only)
- No localStorage or sessionStorage
- No background removal model (show items as uploaded)
- No social features of any kind

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://dress-dna.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/9bd08ebe-0700-4fa8-b023-662a39d34f70).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
