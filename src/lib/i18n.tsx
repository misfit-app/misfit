import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export type Lang = "en" | "pt-BR";

const STORAGE_KEY = "misfit.lang";

// Module-level cached current language, mirrored from the provider so
// non-React contexts (class component error boundaries, helper functions)
// can read the active language synchronously.
let currentLang: Lang = "en";
const langListeners = new Set<(l: Lang) => void>();
export function getCurrentLang(): Lang {
  return currentLang;
}
function setCurrentLang(l: Lang) {
  currentLang = l;
  langListeners.forEach((fn) => {
    try { fn(l); } catch { /* ignore */ }
  });
}
export function subscribeLang(fn: (l: Lang) => void): () => void {
  langListeners.add(fn);
  return () => langListeners.delete(fn);
}

type Dict = Record<string, string>;

// Translation dictionaries. Keys are English source strings or short ids.
// Kibbe type names and colour-season subtype names are intentionally NOT
// translated — they stay in English in both locales.
const en: Dict = {
  // nav
  "nav.wardrobe": "Wardrobe",
  "nav.outfits": "Outfits",
  "nav.looks": "Looks",
  "nav.results": "Results",
  "nav.profile": "Profile",
  "nav.soon": "soon",
  "nav.locked": "locked",

  // looks feed
  "looks.eyebrow": "for your kibbe + season",
  "looks.title": "looks made for you",
  "looks.subtitle": "real outfits we've curated to your palette and silhouette. tap any look to see what you own and what's missing.",
  "looks.youOwn": "you own",
  "looks.of": "of",
  "looks.cta": "complete",
  "looks.loading": "loading looks…",
  "looks.empty": "we need your colour season and Kibbe family first. finish the analysis to unlock your feed.",
  "looks.imageMissing": "image unavailable",
  "looks.detail.title": "complete the look",
  "looks.detail.back": "back to looks",
  "looks.detail.soon": "the complete-the-look breakdown is coming next.",
  "looks.detail.notFound": "we couldn't find that look — go back and pick another.",
  "looks.detail.noPieces": "no pieces to break down for this look.",
  "looks.detail.everyday": "everyday",
  "looks.detail.progress": "{owned} of {total} pieces already yours",
  "looks.detail.pill.own": "you own this",
  "looks.detail.pill.close": "you own something close",
  "looks.detail.pill.gap": "your gap",
  "looks.detail.gap.intro": "you don't own a {category} for this — these complete it and sit in your {season} palette:",
  "looks.detail.action.view": "view",
  "looks.detail.add": "add to shopping list",
  "looks.detail.added": "added to shopping list",
  "looks.detail.shoppingFull": "shopping list full (10)",

  // profile
  "profile.title": "Profile",
  "profile.colourSeason": "Colour season",
  "profile.kibbeType": "Kibbe type",
  "profile.items": "Items",
  "profile.avgMatch": "Avg match",
  "profile.above75": "Above 75%",
  "profile.retakeColour": "Retake colour",
  "profile.retakeKibbe": "Retake Kibbe",
  "profile.language": "Language",
  "profile.lang.en": "English",
  "profile.lang.pt": "Português do Brasil",
  "profile.installApp": "Install misfit App",
  "profile.installAppDesc": "Add misfit to your home screen for one-tap access.",
  "profile.saveProgress": "Save my progress",
  "profile.saveProgressDesc": "Sign in to keep your wardrobe, results, and outfits across devices.",
  "profile.saveProgressSignedIn": "Signed in — your progress is saved.",
  "save.title": "Save your progress",
  "save.desc": "Create an account to keep your results, wardrobe, looks, and shopping list.",
  "save.emailPlaceholder": "your@email.com",
  "save.passwordPlaceholder": "Password (8+ characters)",
  "save.confirmPasswordPlaceholder": "Confirm password",
  "save.createAccount": "Create account",
  "save.createAccountCta": "CREATE ACCOUNT",
  "save.creating": "Creating account…",
  "save.created": "Account created",
  "save.loginSuccess": "you're in.",
  "save.loginTitle": "Welcome back",
  "save.loginDesc": "Log in to load your saved results, wardrobe, looks, and shopping list.",
  "save.loginCta": "LOG IN",
  "save.loggingIn": "Logging in…",
  "save.switchToLogin": "Already have an account? Log in",
  "save.switchToSignup": "Need an account? Create one",
  "save.signedInAs": "Signed in as",
  "save.signOut": "Log out",
  "save.err.passwordShort": "Password must be at least 8 characters.",
  "save.err.passwordMismatch": "Passwords don't match.",
  "save.err.invalidLogin": "That email or password doesn't look right.",
  "save.err.alreadyRegistered": "This email is already registered. Try logging in.",
  "save.err.generic": "Something went wrong. Please try again.",


  // install prompt
  "install.title": "Keep misfit on your home screen",
  "install.description": "Open misfit like an app and access your wardrobe instantly.",
  "install.primary": "Add to Home Screen",
  "install.later": "Maybe later",
  "install.iosSteps": "Tap Share → Add to Home Screen",
  "install.androidSteps": "Tap Menu → Install App",
  "install.desktopSteps": "Use your browser menu → Install App",

  // generic
  "common.back": "Back",
  "common.next": "Next",
  "common.save": "Save",
  "common.cancel": "Cancel",
  "common.continue": "Continue",
  "common.retry": "Try again",
  "common.loading": "Loading…",
  "common.analysing": "Analysing…",
  "common.remove": "Remove",
  "common.done": "Done",

  // splash
  "splash.getStarted": "Get started",
  "splash.haveAccount": "I already have an account",

  // outfits
  "outfits.title": "My outfits",
  "outfits.generated": "Generated",
  "outfits.saved": "Saved",
  "outfits.shoppingList": "Shopping list",
  "outfits.stylingThisItem": "Styling this item",
  "outfits.changeAnchor": "Change item",
  "outfits.generate": "Generate outfits",
  "outfits.generateShort": "Generate",
  "outfits.showSomethingElse": "Show me something else",
  "outfits.saveOutfit": "Save outfit",
  "outfits.savedConfirm": "Outfit saved",
  "outfits.addedConfirm": "Added to shopping list",
  "outfits.anchorItem": "Anchor piece",
  "outfits.suggested": "Suggested pieces",
  "outfits.addToShoppingList": "Add to shopping list",
  "outfits.shoppingFull": "Your shopping list is full for this beta.",
  "outfits.allDirectionsUsed": "You've explored all four styling directions.",
  "outfits.direction.Everyday": "Everyday",
  "outfits.direction.Polished": "Polished",
  "outfits.direction.Weekend": "Weekend",
  "outfits.direction.GoingOut": "Going out",
  "outfits.empty.title": "No wardrobe,\nno outfits.",
  "outfits.empty.body": "Add items first. We'll show you different ways to style one piece.",
  "outfits.empty.cta": "Add items to wardrobe",
  "outfits.saved.empty.title": "No saved outfits yet.",
  "outfits.saved.empty.body": "Save a look when one feels like you.",
  "outfits.shopping.empty.title": "No shopping list yet.",
  "outfits.shopping.empty.body": "Add pieces from your outfit suggestions when something feels worth looking for.",
  "outfits.shopping.from": "From:",
  "outfits.shopping.lookWith": "look with",
  "outfits.shopping.removeAria": "Remove from shopping list",
  "outfits.saved.removeAria": "Remove saved outfit",
  "outfits.loading.title": "Finding what works with this piece…",
  "outfits.loading.body": "Checking your wardrobe first, then searching for what's missing.",
  "outfits.anchor.label": "anchor · lowest scored item",
  "outfits.source.wardrobe": "✓ your wardrobe",
  "outfits.source.suggestion": "↗ suggestion",
  "outfits.matchReason.label": "why this works",
  "outfits.viewInWardrobe": "view in wardrobe",
  "outfits.addToShoppingList.short": "+ add to list",
  "outfits.addedToShoppingList.short": "✓ added",
  "outfits.image.loading": "finding image…",
  "outfits.image.failed": "no image found",
  "outfits.image.none": "no inspiration image yet",
  "outfits.picker.eyebrow": "Choose a direction",
  "outfits.picker.title": "What's the mood?",
  "outfits.intro.titleA": "Two ways to style",
  "outfits.intro.titleYour": "your",
  "outfits.intro.titleThis": "this piece",
  "outfits.intro.body": "Pick a mood and we'll build two different outfits using the same anchor item",
  "outfits.goToWardrobe": "Go to wardrobe",

  // wardrobe
  "wardrobe.title": "Wardrobe",
  "wardrobe.empty": "Your wardrobe is empty.",
  "wardrobe.add": "Add items",
  "wardrobe.scoring": "Scoring…",
  "wardrobe.score": "Wardrobe score",
  "wardrobe.outfitScore": "Outfit score",

  // results
  "results.yourBestColours": "Your best colours",
  "results.whatDoesItMean": "What does it mean?",
  "results.kibbeFamily": "Kibbe family",
  "results.colourSeason": "Colour season",

  // connectors
  "connector.or": "or",

  // confidence
  "conf.clear": "clear",
  "conf.borderline": "borderline",
  "conf.unclear": "unclear",

  // Screen02
  "s02.eyebrow": "How it works",
  "s02.title.l1": "Two photos.",
  "s02.title.l2": "Real answers.",
  "s02.row01.label": "Colour season",
  "s02.row01.sub": "From your selfie",
  "s02.row02.label": "Kibbe body type",
  "s02.row02.sub": "From your full-body photo",
  "s02.row02.note": "A system that maps your bone structure and proportions to dressing styles that work with your natural shape.",
  "s02.row03.label": "Wardrobe scoring",
  "s02.row03.sub": "Every item scored against both",
  "s02.privacy": "Your privacy",
  "s02.privacy.1": "Deleted immediately after analysis.",
  "s02.privacy.2": "We store your results, not photos.",
  "s02.privacy.3": "Never used to train AI without consent.",
  "s02.privacy.4": "Never sold or shared.",
  "s02.tagline": "dress like yourself.",
  "s02.cta": "Got it, let's go",

  // Screen04
  "s04.step": "Step 1 of 3",
  "s04.title": "Upload your photos",
  "s04.cta.both": "Analyse my photos",
  "s04.cta.kibbe": "Analyse Kibbe only",
  "s04.cta.colour": "Analyse colour only",
  "s04.cta.skip": "Go to my wardrobe",
  "s04.noPhotos": "No photos needed. You'll go straight to your results.",
  "s04.colour.title": "Colour season",
  "s04.kibbe.title": "Kibbe body type",
  "s04.selfie": "SELFIE",
  "s04.fullbody": "FULL BODY",
  "s04.colour.tip.1": "Natural light — near a window works best",
  "s04.colour.tip.2": "No make-up, no filters",
  "s04.colour.tip.3": "Face clearly visible, no sunglasses",
  "s04.kibbe.tip.1": "Fitted clothing — avoid baggy layers",
  "s04.kibbe.tip.2": "Head to toe — full height visible",
  "s04.kibbe.tip.3": "No shoes — bare feet or socks only",
  "s04.kibbe.tip.4": "Mirror selfie works great — phone below chest",
  "s04.knownHint": "Taken as your result — no photo needed.",
  "s04.height": "Height",
  "s04.height.placeholder.cm": "e.g. 168",
  "s04.height.placeholder.ft": "e.g. 5'6\"",
  "s04.analyseFromPhoto": "Analyse from photo",
  "s04.iKnowIt": "I know it",
  "s04.select": "Select…",
  "s04.tapToSelect": "Tap to select photo",

  // Screen06
  "s06.eyebrow": "colour · check my reading",
  "s06.title": "Does this look right?",
  "s06.cta": "Looks right — continue →",
  "s06.skin": "Skin undertone",
  "s06.eye": "Eye colour",
  "s06.hair": "Natural hair",
  "s06.notDetected": "not detected",
  "s06.change": "change",
  "s06.selectCorrect": "Select correct:",

  // Screen06b draping
  "s06b.eyebrow": "Colour draping",
  "s06b.title": "Which makes your skin glow?",
  "s06b.swipe": "Swipe to compare seasons",
  "s06b.swipeCompare": "← swipe to compare {n} options →",
  "s06b.tapConfirm": "Tap to confirm",
  "s06b.aiChecking": "AI checking",
  "s06b.aiCheckingBody": "simultaneously — analysing all options against your photo",
  "s06b.thisOne": "This one — {season} ✓",
  "s06b.swipeThenChoose": "Swipe to compare, then choose",

  // Screen07
  "s07.eyebrow": "kibbe · check my reading",
  "s07.title": "Does this look right?",
  "s07.cta": "Looks right — continue →",
  "s07.bone": "Bone structure",
  "s07.flesh": "Body flesh",
  "s07.line": "Vertical line",
  "s07.selectClosest": "Select what feels closest to you:",

  // Screen08
  "s08.eyebrow": "Your style profile",
  "s08.cta": "Reveal my full profile →",
  "s08.analysing": "Analysing…",
  "s08.subprofile": "exact subtype · full palette · what to wear",
  "s08.kibbeFamily": "Kibbe family",
  "s08.colourSeason": "Colour season",
  "s08.borderline": "borderline",
  "s08.unclear": "Unclear",
  "s08.borderlineBoth": "Your proportions and colouring both sit between two types. Both are explored in your full results.",
  "s08.borderlineColour": "Your colouring sits between two seasons. Both palettes are shown in your full results.",
  "s08.borderlineKibbe": "Your proportions sit between two Kibbe types. Both are explored in your full results.",
  "s08.profileDefault": "Your profile",
  "s08.or": "or",

  // Finalising loading
  "s08load.eyebrow": "Finalising your results",
  "s08load.title.ok": "Pulling it all together…",
  "s08load.title.err": "We hit a snag",
  "s08load.step1": "Colour season confirmed",
  "s08load.step2": "Body type confirmed",
  "s08load.step3": "Building your style profile",
  "s08load.elapsed": "Elapsed {n}s",
  "s08load.errBody": "Something went wrong building your profile. Your season and body type are still saved.",
  "s08load.retry": "Try again",
  "s08load.skip": "See my results anyway",

  // Loading screen / review
  "load.analysing": "Analysing… {n}s",
  "load.review.eyebrow": "Review items",
  "load.review.count": "{n} detected · tap to edit",
  "load.review.empty": "All items removed.",
  "load.eyebrow.reAnalysing": "RE-ANALYSING",
  "load.eyebrow.analysing": "ANALYSING",
  "load.colour.title": "Updating your colour season…",
  "load.colour.step1": "Reading your features",
  "load.colour.step2": "Determining your season",
  "load.colour.step3": "Updating your results",
  "load.kibbe.title": "Updating your body type…",
  "load.kibbe.step1": "Reading your proportions",
  "load.kibbe.step2": "Determining your type",
  "load.kibbe.step3": "Updating your results",
  "load.both.title": "Working on both at once…",
  "load.both.step1": "Reading colour features",
  "load.both.step2": "Analysing body proportions",
  "load.both.step3": "Generating your results",
  "load.detect.eyebrow": "DETECTING ITEMS",
  "load.detect.title": "Detecting items in your photo",
  "load.detect.step1": "Detecting items in photo",
  "load.detect.step2": "Cropping each item",
  "load.scoring.with": "Scoring each piece ({n}/{total})",

  // BackBar
  "common.back.aria": "Back",

  // Screen12
  "s12.eyebrow": "Add items",
  "s12.title": "Choose how to add",
  "s12.flatlay": "Flat-lay photo",
  "s12.flatlay.sub": "Multiple items at once",
  "s12.self": "Photo of yourself",
  "s12.self.sub": "Upload any photo — we’ll detect what you’re wearing",
  "s12.single": "Single item",
  "s12.single.sub": "One at a time",
  "s12.url": "Add by URL",
  "s12.url.sub": "Paste a shop link",
  "s12.enough": "Even 10 items is enough to start.",
  "s12.full.title": "Wardrobe full",
  "s12.full.body": "The beta is limited to 10 items. Full version coming soon.",
  "s12.full.cta": "Back to wardrobe",

  // Screen13
  "s13.title": "Before you shoot",
  "s13.tip.light": "Good light",
  "s13.tip.light.sub": "natural, no shadows",
  "s13.tip.overlap": "No overlapping",
  "s13.tip.overlap.sub": "each piece visible",
  "s13.tip.surface": "Plain surface",
  "s13.tip.surface.sub": "white floor or bed",
  "s13.tip.overhead": "Shoot overhead",
  "s13.tip.overhead.sub": "directly above",
  "s13.maxItems": "Max 8 items per photo for best detection.",
  "s13.cta": "Take flat-lay photo",

  // Screen12Photo
  "s12p.title": "Upload a photo of yourself",
  "s12p.sub": "Any photo works — mirror selfie, outfit photo, Instagram post.",
  "s12p.choose": "Choose a photo",
  "s12p.fullBody": "Full body works best",
  "s12p.tip.1": "Full body or at least waist-up visible",
  "s12p.tip.2": "Any lighting — even indoor photos work",
  "s12p.tip.3": "The more of the outfit visible, the better",
  "s12p.cta": "Detect my outfit",
  "s12p.load.eyebrow": "ANALYSING YOUR PHOTO",
  "s12p.load.title": "Detecting what you’re wearing…",
  "s12p.load.detecting": "Detecting clothing items",
  "s12p.load.scoring": "Scoring each piece",
  "s12p.load.saving": "Saving to wardrobe",
  "s12p.empty": "We couldn’t spot any items in this photo.",
  "s12p.tryDifferent": "Try a different photo",
  "s12p.addManually": "Add items manually",
  "s12p.timeout": "This is taking longer than usual.",
  "s12p.retry": "Retry",
  "s12p.failed": "Something went wrong.",
  "s12p.tryAgain": "Try again",
  "s12p.review.title": "We spotted these",
  "s12p.review.sub": "Here’s what we detected. Remove anything that’s wrong.",
  "s12p.review.add": "Add to wardrobe",
  "s12p.review.start": "Start fresh",
  "s12p.review.low": "These detections are uncertain — check them before saving.",
  "s12p.toast.error": "Something went wrong — tap to try again.",
  "s12p.toast.retry": "Retry",

  // Screen12Single
  "s12s.eyebrow": "Single item",
  "s12s.title": "Add one item",
  "s12s.tap": "Tap to take or choose a photo",
  "s12s.category": "Category",
  "s12s.cta": "Add to wardrobe",
  "cat.Top": "Top",
  "cat.Bottom": "Bottom",
  "cat.Dress": "Dress",
  "cat.One-piece": "One-piece",
  "cat.Outerwear": "Outerwear",
  "cat.Shoes": "Shoes",
  "cat.Accessories": "Accessories",

  // Scoring placeholders (in item cards)
  "item.scoring": "Scoring…",

  // Results screen (tabs + empty state)
  "results.eyebrow": "Your results",
  "results.tab.results": "Your results",
  "results.tab.meaning": "What does it mean?",
  "results.empty": "Complete your analysis to see results.",
  "results.startAnalysis": "Start analysis",
  "results.generating": "Generating…",




  // Screen 09 — What does it mean
  "s09.fullResult": "your full result",
  "s09.or": "or",
  "s09.kibbe.unclear": "Your photo was unclear — retake for a confident Kibbe reading.",
  "s09.kibbe.cautious": "Your outfit or pose makes this harder to read, so we're keeping this result cautious.",
  "s09.colour.unclear": "Your photo was unclear — retake for a confident colour reading.",
  "s09.colour.borderlineNote": "Lighting may affect this result, so we're treating it as borderline.",
  "s09.bestColours": "Your best colours",
  "s09.sharedBetween": "Shared between {a} and {b}.",
  "s09.whatThisMeans": "What this means",
  "s09.lines": "Lines",
  "s09.fabrics": "Fabrics",
  "s09.avoid": "Avoid",
  "s09.wearMore": "Wear more",
  "s09.styleReferences": "Style references",
  "s09.continue": "Continue →",

  // Wardrobe extras
  "wardrobe.title.my": "My wardrobe",
  "wardrobe.search.placeholder": "Search your wardrobe...",
  "wardrobe.editHint": "Tap × to remove items. Tap Done when finished.",
  "wardrobe.cantScore": "Items can't be scored yet",
  "wardrobe.completeToUnlock": "Complete your analysis to unlock scores",
  "wardrobe.start": "Start",
  "wardrobe.filter.All": "All",
  "wardrobe.filter.Tops": "Tops",
  "wardrobe.filter.Bottoms": "Bottoms",
  "wardrobe.filter.Dresses": "Dresses",
  "wardrobe.filter.One-piece": "One-piece",
  "wardrobe.filter.Outerwear": "Outerwear",
  "wardrobe.filter.Shoes": "Shoes",
  "wardrobe.filter.Accessories": "Accessories",
  "wardrobe.legend.colour": "colour",
  "wardrobe.legend.shape": "shape",
  "wardrobe.legend.yours": "yours",
  "wardrobe.legend.neutral": "neutral",
  "wardrobe.legend.notForYou": "not for you",
  "wardrobe.fullLimit": "You've reached the 10 item limit for the beta.",
  "wardrobe.noMatch.filter": "No {filter} matching \"{q}\"",
  "wardrobe.noMatch.any": "Nothing found for \"{q}\"",
  "wardrobe.clearSearch": "Clear search",
  "wardrobe.noInCategory": "No items in this category",
  "wardrobe.empty.title": "No items yet",
  "wardrobe.empty.body": "Add clothes and every piece gets scored against your colour season and Kibbe type.",
  "wardrobe.addFirst": "Add first items",
  "wardrobe.full.short": "Wardrobe full",
  "wardrobe.popup.startHere": "START HERE",
  "wardrobe.popup.title": "Find out what actually works for you.",
  "wardrobe.popup.bullet1": "Colour season from your selfie",
  "wardrobe.popup.bullet2": "Kibbe body type from a full-body photo",
  "wardrobe.popup.bullet3": "Every wardrobe item scored against both",
  "wardrobe.popup.cta": "Start my analysis — 5 min",
  "wardrobe.popup.skip": "Skip — add items without analysis",

  // Item detail / item card
  "item.remove": "Remove from wardrobe",
  "item.removeConfirm": "Remove {name} from your wardrobe?",
  "item.yesRemove": "Yes, remove",
  "item.removed": "Item removed",
  "item.aria.close": "Close",
  "item.aria.remove": "Remove item",
  "item.aria.regen": "Regenerate image",

  // Score labels
  "score.colour.high": "your colour",
  "score.colour.mid": "colour is neutral",
  "score.colour.low": "fights your palette",
  "score.shape.high": "your shape",
  "score.shape.mid": "shape is neutral",
  "score.shape.low": "fights your type",

  // Screen01b — Before we start
  "s01b.eyebrow": "Before we start",
  "s01b.title": "How should we analyse you?",
  "s01b.sub": "This shapes your body type analysis and style recommendations.",
  "s01b.gender.woman": "Woman",
  "s01b.gender.woman.sub": "Kibbe body types + colour season",
  "s01b.gender.man": "Man",
  "s01b.gender.man.sub": "Male style archetypes + colour season",
  "s01b.gender.nb": "Non-binary",
  "s01b.gender.nb.sub": "Colour season + personal style",
  "s01b.soon": "SOON",
  "s01b.privacy.divider": "Your privacy",
  "s01b.privacy.title": "We promise",
  "s01b.privacy.1": "Photos deleted immediately after analysis",
  "s01b.privacy.2": "We store results, not photos",
  "s01b.privacy.3": "Never used to train AI without consent",
  "s01b.privacy.4": "Never sold or shared",
  "s01b.cta.ready": "Let's go →",
  "s01b.cta.pick": "Select how to analyse you",

  // ScreenPhotoInterstitial
  "s12pi.headline": "Your outfit, already scored.",
  "s12pi.sub": "We detected these from your photo. Want to add them?",
  "s12pi.add": "Add these to my wardrobe",
  "s12pi.startFresh": "Start fresh",
  "s12pi.skip": "Skip — I'll add my own",

  // Screen14 review
  "s14.review.headline.one": "We found {n} item",
  "s14.review.headline.many": "We found {n} items",
  "s14.review.sub": "Remove anything you don't want to add.",
  "s14.review.primary": "Add these to my wardrobe →",
  "s14.review.secondary": "I can see more",
  "s14.manual.eyebrow": "Recount",
  "s14.manual.title": "How many items are in the photo?",
  "s14.manual.placeholder": "e.g. 6",
  "s14.manual.cta": "Re-analyse",

  "s09.kibbeLabel": "KIBBE",
  "s09.colourLabel": "COLOUR",

  "s10.eyebrow": "before you go",
  "s10.quote": "\"These are guidelines, not a prison.\"",
  "s10.waiting": "Your wardrobe is waiting.",
  "s10.intro": "We identified the items you were wearing in your photo. Let's see how they score against your result.",
  "s10.row.1": "A starting point, not a verdict.",
  "s10.row.2": "Lighting affects accuracy — retake any time.",
  "s10.row.3": "Borderline results are honest, not a failure.",
  "s10.row.4": "Fashion is personal. Wear what you love.",
  "s10.footer": "Use this as a lens, not a label.",
  "s10.cta": "See my items →",

  "email.success.title": "You're on the list.",
  "email.success.sub": "We'll let you know when misfit launches for real.",
  "email.success.closing": "Closing in a moment...",
  "email.eyebrow": "While you're here",
  "email.title": "Want to know when misfit launches properly?",
  "email.sub": "No spam — just a launch notification.",
  "email.placeholder": "your@email.com",
  "email.saving": "Saving...",
  "email.notify": "Notify me",
  "email.skip": "Skip for now",

  "err.wardrobe.eyebrow": "Wardrobe upload",
  "err.wardrobe.title": "Something interrupted this upload.",
  "err.wardrobe.body": "Your detected items are safe. You can return to the review screen and keep going.",
  "err.wardrobe.cta": "Return to item review",
  "err.screen.eyebrow": "Something went wrong",
  "err.screen.title": "This step didn't load.",
  "err.screen.body": "An unexpected error occurred.",
  "err.screen.cta": "Go back",

  "app.back.aria": "Back",
  "app.reupload.confirm": "Re-upload photos? Tap again to confirm.",
  "app.feedback": "Feedback",
  "app.outfits.soon": "Outfits — coming soon.",
  "app.dismiss": "Dismiss",

  // Feature value display (skin/eye/hair). Keys use lowercased English values.
  // English dict leaves these undefined; localizeFeatureValue returns the
  // canonical English value in that case.

  // Descriptor sub-labels shown under each confirmed feature value.
  "desc.skin.warm": "golden, peachy cast",
  "desc.skin.neutral-warm": "leans warm, not fully",
  "desc.skin.neutral-cool": "leans cool, not fully",
  "desc.skin.neutral": "no clear cast",
  "desc.skin.cool": "pink, blue cast",
  "desc.skin.olive": "yellow-green cast",
  "desc.eye.blue-grey": "cool, soft blue",
  "desc.eye.grey-green": "cool with green fleck",
  "desc.eye.hazel": "warm mix of green-brown",
  "desc.eye.light brown": "warm, medium depth",
  "desc.eye.medium brown": "warm mid-tone",
  "desc.eye.dark brown": "deep, rich brown",
  "desc.eye.black-brown": "near-black depth",
  "desc.eye.blue": "clear blue iris",
  "desc.eye.grey": "no colour, neutral",
  "desc.hair.light blonde": "cool or warm pale",
  "desc.hair.dark blonde": "warm golden tone",
  "desc.hair.light brown": "warm mid tone",
  "desc.hair.medium brown": "classic warm brown",
  "desc.hair.dark brown": "deep warm-cool",
  "desc.hair.black": "high depth, cool",
  "desc.hair.red": "warm, vivid tone",
  "desc.hair.auburn": "warm red-brown",
  "desc.kibbe.moderate balanced": "even, neither extreme",
  "desc.kibbe.delicate fine": "small, narrow frame",
  "desc.kibbe.broad strong": "wide, substantial frame",
  "desc.kibbe.soft with gentle": "rounded, soft tissue",
  "desc.kibbe.angular and minimal": "lean, little softness",
  "desc.kibbe.lush and rounded": "full, very soft flesh",
  "desc.kibbe.petite compact": "short, compact frame",
  "desc.kibbe.moderate vertical": "average height range",
  "desc.kibbe.elongated vertical": "long, tall frame",
};


const pt: Dict = {
  "nav.wardrobe": "Guarda-roupa",
  "nav.outfits": "Outfits",
  "nav.looks": "Looks",
  "nav.results": "Resultados",
  "nav.profile": "Perfil",
  "nav.soon": "em breve",
  "nav.locked": "bloqueado",

  // looks feed
  "looks.eyebrow": "para seu kibbe + estação",
  "looks.title": "looks feitos para você",
  "looks.subtitle": "produções reais selecionadas para sua paleta e silhueta. toque em qualquer look para ver o que você já tem e o que falta.",
  "looks.youOwn": "você tem",
  "looks.of": "de",
  "looks.cta": "completar",
  "looks.loading": "carregando looks…",
  "looks.empty": "precisamos da sua estação cromática e família Kibbe primeiro. finalize a análise para liberar o feed.",
  "looks.imageMissing": "imagem indisponível",
  "looks.detail.title": "complete o look",
  "looks.detail.back": "voltar para looks",
  "looks.detail.soon": "o detalhamento do complete-the-look chega em breve.",
  "looks.detail.notFound": "não encontramos esse look — volte e escolha outro.",
  "looks.detail.noPieces": "não há peças para detalhar neste look.",
  "looks.detail.everyday": "dia a dia",
  "looks.detail.progress": "{owned} de {total} peças já são suas",
  "looks.detail.pill.own": "você tem esta peça",
  "looks.detail.pill.close": "você tem algo parecido",
  "looks.detail.pill.gap": "sua lacuna",
  "looks.detail.gap.intro": "você não tem um(a) {category} para isso — estas completam o look e ficam dentro da sua paleta {season}:",
  "looks.detail.action.view": "ver",
  "looks.detail.add": "adicionar à lista de compras",
  "looks.detail.added": "adicionado à lista",
  "looks.detail.shoppingFull": "lista de compras cheia (10)",

  "profile.title": "Perfil",
  "profile.colourSeason": "Estação cromática",
  "profile.kibbeType": "Tipo Kibbe",
  "profile.items": "Peças",
  "profile.avgMatch": "Compatibilidade média",
  "profile.above75": "Acima de 75%",
  "profile.retakeColour": "Refazer análise de cor",
  "profile.retakeKibbe": "Refazer análise Kibbe",
  "profile.language": "Idioma",
  "profile.lang.en": "English",
  "profile.lang.pt": "Português do Brasil",
  "profile.installApp": "Instalar app misfit",
  "profile.installAppDesc": "Adicione o misfit à tela inicial para acesso com um toque.",
  "profile.saveProgress": "Salvar meu progresso",
  "profile.saveProgressDesc": "Entre para manter seu guarda-roupa, resultados e looks em todos os dispositivos.",
  "profile.saveProgressSignedIn": "Conectado — seu progresso está salvo.",
  "save.title": "Salve seu progresso",
  "save.desc": "Crie uma conta para guardar seus resultados, guarda-roupa, looks e lista de compras.",
  "save.emailPlaceholder": "seu@email.com",
  "save.passwordPlaceholder": "Senha (8+ caracteres)",
  "save.confirmPasswordPlaceholder": "Confirme a senha",
  "save.createAccount": "Criar conta",
  "save.createAccountCta": "CRIAR CONTA",
  "save.creating": "Criando conta…",
  "save.created": "Conta criada",
  "save.loginSuccess": "entrou.",
  "save.loginTitle": "Bem-vinda de volta",
  "save.loginDesc": "Entre para carregar seus resultados, guarda-roupa, looks e lista de compras.",
  "save.loginCta": "ENTRAR",
  "save.loggingIn": "Entrando…",
  "save.switchToLogin": "Já tem conta? Entrar",
  "save.switchToSignup": "Não tem conta? Criar uma",
  "save.signedInAs": "Conectado como",
  "save.signOut": "Sair",
  "save.err.passwordShort": "A senha precisa ter pelo menos 8 caracteres.",
  "save.err.passwordMismatch": "As senhas não conferem.",
  "save.err.invalidLogin": "E-mail ou senha não conferem.",
  "save.err.alreadyRegistered": "Este e-mail já está cadastrado. Tente entrar.",
  "save.err.generic": "Algo deu errado. Tente novamente.",


  "install.title": "Mantenha o misfit na sua tela inicial",
  "install.description": "Abra o misfit como um app e acesse seu guarda-roupa instantaneamente.",
  "install.primary": "Adicionar à tela inicial",
  "install.later": "Talvez mais tarde",
  "install.iosSteps": "Toque em Compartilhar → Adicionar à Tela de Início",
  "install.androidSteps": "Toque no Menu → Instalar app",
  "install.desktopSteps": "Use o menu do navegador → Instalar app",

  "common.back": "Voltar",
  "common.next": "Próximo",
  "common.save": "Salvar",
  "common.cancel": "Cancelar",
  "common.continue": "Continuar",
  "common.retry": "Tentar de novo",
  "common.loading": "Carregando…",
  "common.analysing": "Analisando…",
  "common.remove": "Remover",
  "common.done": "Pronto",

  "splash.getStarted": "Começar",
  "splash.haveAccount": "Já tenho uma conta",

  "outfits.title": "Meus looks",
  "outfits.generated": "Gerados",
  "outfits.saved": "Salvos",
  "outfits.shoppingList": "Lista de compras",
  "outfits.stylingThisItem": "Estilizando esta peça",
  "outfits.changeAnchor": "Trocar peça",
  "outfits.generate": "Gerar looks",
  "outfits.generateShort": "Gerar",
  "outfits.showSomethingElse": "Mostrar outra opção",
  "outfits.saveOutfit": "Salvar look",
  "outfits.savedConfirm": "Look salvo",
  "outfits.addedConfirm": "Adicionado à lista de compras",
  "outfits.anchorItem": "Peça principal",
  "outfits.suggested": "Peças sugeridas",
  "outfits.addToShoppingList": "Adicionar à lista de compras",
  "outfits.shoppingFull": "Sua lista de compras está cheia nesta versão beta.",
  "outfits.allDirectionsUsed": "Você já explorou as quatro direções de estilo.",
  "outfits.direction.Everyday": "Dia a dia",
  "outfits.direction.Polished": "Sofisticado",
  "outfits.direction.Weekend": "Fim de semana",
  "outfits.direction.GoingOut": "Sair à noite",
  "outfits.empty.title": "Sem guarda-roupa,\nsem looks.",
  "outfits.empty.body": "Adicione peças primeiro. Vamos mostrar diferentes formas de estilizar uma peça.",
  "outfits.empty.cta": "Adicionar peças ao guarda-roupa",
  "outfits.saved.empty.title": "Nenhum look salvo ainda.",
  "outfits.saved.empty.body": "Salve um look quando algum tiver a sua cara.",
  "outfits.shopping.empty.title": "Lista de compras vazia.",
  "outfits.shopping.empty.body": "Adicione peças das sugestões quando algo valer a pena procurar.",
  "outfits.shopping.from": "De:",
  "outfits.shopping.lookWith": "look com",
  "outfits.shopping.removeAria": "Remover da lista de compras",
  "outfits.saved.removeAria": "Remover look salvo",
  "outfits.loading.title": "Encontrando o que combina com esta peça…",
  "outfits.loading.body": "Verificando seu guarda-roupa primeiro, depois buscando o que falta.",
  "outfits.anchor.label": "peça principal · menor pontuação",
  "outfits.source.wardrobe": "✓ seu guarda-roupa",
  "outfits.source.suggestion": "↗ sugestão",
  "outfits.matchReason.label": "por que funciona",
  "outfits.viewInWardrobe": "ver no guarda-roupa",
  "outfits.addToShoppingList.short": "+ adicionar",
  "outfits.addedToShoppingList.short": "✓ adicionado",
  "outfits.image.loading": "buscando imagem…",
  "outfits.image.failed": "imagem não encontrada",
  "outfits.image.none": "sem imagem de inspiração ainda",
  "outfits.picker.eyebrow": "Escolha uma direção",
  "outfits.picker.title": "Qual é o clima?",
  "outfits.intro.titleA": "Duas formas de estilizar",
  "outfits.intro.titleYour": "sua",
  "outfits.intro.titleThis": "esta peça",
  "outfits.intro.body": "Escolha um clima e vamos montar dois looks diferentes usando a mesma peça principal",
  "outfits.goToWardrobe": "Ir para o guarda-roupa",

  "wardrobe.title": "Guarda-roupa",
  "wardrobe.empty": "Seu guarda-roupa está vazio.",
  "wardrobe.add": "Adicionar peças",
  "wardrobe.scoring": "Avaliando…",
  "wardrobe.score": "Pontuação no guarda-roupa",
  "wardrobe.outfitScore": "Pontuação do look",

  "results.yourBestColours": "Suas melhores cores",
  "results.whatDoesItMean": "O que isso significa?",
  "results.kibbeFamily": "Família Kibbe",
  "results.colourSeason": "Estação cromática",

  "connector.or": "ou",

  "conf.clear": "Definido",
  "conf.borderline": "Limite",
  "conf.unclear": "Inconclusivo",

  "s02.eyebrow": "Como funciona",
  "s02.title.l1": "Duas fotos.",
  "s02.title.l2": "Respostas reais.",
  "s02.row01.label": "Estação cromática",
  "s02.row01.sub": "A partir da sua selfie",
  "s02.row02.label": "Tipo de corpo Kibbe",
  "s02.row02.sub": "A partir da sua foto de corpo inteiro",
  "s02.row02.note": "Um sistema que conecta sua estrutura óssea e proporções a estilos de vestir que combinam com seu formato natural.",
  "s02.row03.label": "Avaliação do guarda-roupa",
  "s02.row03.sub": "Cada peça avaliada por ambos",
  "s02.privacy": "Sua privacidade",
  "s02.privacy.1": "Apagadas logo após a análise.",
  "s02.privacy.2": "Guardamos seus resultados, não as fotos.",
  "s02.privacy.3": "Nunca usadas para treinar IA sem consentimento.",
  "s02.privacy.4": "Nunca vendidas ou compartilhadas.",
  "s02.tagline": "vista-se como você.",
  "s02.cta": "Entendi, vamos lá",

  "s04.step": "Passo 1 de 3",
  "s04.title": "Envie suas fotos",
  "s04.cta.both": "Analisar minhas fotos",
  "s04.cta.kibbe": "Analisar só Kibbe",
  "s04.cta.colour": "Analisar só cor",
  "s04.cta.skip": "Ir para o guarda-roupa",
  "s04.noPhotos": "Sem fotos necessárias. Você vai direto para os resultados.",
  "s04.colour.title": "Estação cromática",
  "s04.kibbe.title": "Tipo de corpo Kibbe",
  "s04.selfie": "SELFIE",
  "s04.fullbody": "CORPO INTEIRO",
  "s04.colour.tip.1": "Luz natural — perto de uma janela funciona melhor",
  "s04.colour.tip.2": "Sem maquiagem, sem filtros",
  "s04.colour.tip.3": "Rosto bem visível, sem óculos escuros",
  "s04.kibbe.tip.1": "Roupa justa — evite camadas largas",
  "s04.kibbe.tip.2": "Da cabeça aos pés — altura inteira visível",
  "s04.kibbe.tip.3": "Sem sapatos — pés descalços ou de meia",
  "s04.kibbe.tip.4": "Selfie no espelho funciona bem — celular abaixo do peito",
  "s04.knownHint": "Será usado como seu resultado — sem precisar de foto.",
  "s04.height": "Altura",
  "s04.height.placeholder.cm": "ex: 168",
  "s04.height.placeholder.ft": "ex: 5'6\"",
  "s04.analyseFromPhoto": "Analisar pela foto",
  "s04.iKnowIt": "Eu já sei",
  "s04.select": "Selecionar…",
  "s04.tapToSelect": "Toque para escolher uma foto",

  "s06.eyebrow": "cor · conferir minha leitura",
  "s06.title": "Está certo assim?",
  "s06.cta": "Tudo certo — continuar →",
  "s06.skin": "Subtom de pele",
  "s06.eye": "Cor dos olhos",
  "s06.hair": "Cabelo natural",
  "s06.notDetected": "não detectado",
  "s06.change": "alterar",
  "s06.selectCorrect": "Selecione a correta:",

  "s06b.eyebrow": "Teste de cor",
  "s06b.title": "Qual faz sua pele brilhar?",
  "s06b.swipe": "Deslize para comparar estações",
  "s06b.swipeCompare": "← deslize para comparar {n} opções →",
  "s06b.tapConfirm": "Toque para confirmar",
  "s06b.aiChecking": "IA conferindo",
  "s06b.aiCheckingBody": "ao mesmo tempo — analisando todas as opções com sua foto",
  "s06b.thisOne": "Esta — {season} ✓",
  "s06b.swipeThenChoose": "Deslize para comparar, depois escolha",

  "s07.eyebrow": "kibbe · conferir minha leitura",
  "s07.title": "Está certo assim?",
  "s07.cta": "Tudo certo — continuar →",
  "s07.bone": "Estrutura óssea",
  "s07.flesh": "Carne do corpo",
  "s07.line": "Linha vertical",
  "s07.selectClosest": "Selecione o que mais combina com você:",

  "s08.eyebrow": "Seu perfil de estilo",
  "s08.cta": "Ver meu perfil completo →",
  "s08.analysing": "Analisando…",
  "s08.subprofile": "subtipo exato · paleta completa · o que vestir",
  "s08.kibbeFamily": "Família Kibbe",
  "s08.colourSeason": "Estação cromática",
  "s08.borderline": "limite",
  "s08.unclear": "Indefinido",
  "s08.borderlineBoth": "Suas proporções e coloração ficam entre dois tipos. Ambos são explorados nos seus resultados completos.",
  "s08.borderlineColour": "Sua coloração fica entre duas estações. Ambas as paletas aparecem nos seus resultados completos.",
  "s08.borderlineKibbe": "Suas proporções ficam entre dois tipos Kibbe. Ambos são explorados nos seus resultados completos.",
  "s08.profileDefault": "Seu perfil",
  "s08.or": "ou",

  "s08load.eyebrow": "Finalizando seus resultados",
  "s08load.title.ok": "Juntando tudo…",
  "s08load.title.err": "Tivemos um problema",
  "s08load.step1": "Estação cromática confirmada",
  "s08load.step2": "Tipo de corpo confirmado",
  "s08load.step3": "Montando seu perfil de estilo",
  "s08load.elapsed": "Decorrido {n}s",
  "s08load.errBody": "Algo deu errado ao montar seu perfil. Sua estação e tipo de corpo ainda estão salvos.",
  "s08load.retry": "Tentar de novo",
  "s08load.skip": "Ver meus resultados mesmo assim",

  "load.analysing": "Analisando… {n}s",
  "load.review.eyebrow": "Revisar peças",
  "load.review.count": "{n} detectada(s) · toque para editar",
  "load.review.empty": "Todas as peças foram removidas.",
  "load.eyebrow.reAnalysing": "REANALISANDO",
  "load.eyebrow.analysing": "ANALISANDO",
  "load.colour.title": "Atualizando sua estação cromática…",
  "load.colour.step1": "Lendo suas características",
  "load.colour.step2": "Determinando sua estação",
  "load.colour.step3": "Atualizando seus resultados",
  "load.kibbe.title": "Atualizando seu tipo de corpo…",
  "load.kibbe.step1": "Lendo suas proporções",
  "load.kibbe.step2": "Determinando seu tipo",
  "load.kibbe.step3": "Atualizando seus resultados",
  "load.both.title": "Trabalhando nos dois ao mesmo tempo…",
  "load.both.step1": "Lendo características de cor",
  "load.both.step2": "Analisando proporções corporais",
  "load.both.step3": "Gerando seus resultados",
  "load.detect.eyebrow": "DETECTANDO PEÇAS",
  "load.detect.title": "Detectando peças na sua foto",
  "load.detect.step1": "Detectando peças na foto",
  "load.detect.step2": "Recortando cada peça",
  "load.scoring.with": "Avaliando cada peça ({n}/{total})",

  "common.back.aria": "Voltar",

  "s12.eyebrow": "Adicionar peças",
  "s12.title": "Escolha como adicionar",
  "s12.flatlay": "Foto em flat-lay",
  "s12.flatlay.sub": "Várias peças de uma vez",
  "s12.self": "Foto sua",
  "s12.self.sub": "Envie qualquer foto — vamos detectar o que você está usando",
  "s12.single": "Uma peça",
  "s12.single.sub": "Uma de cada vez",
  "s12.url": "Adicionar por URL",
  "s12.url.sub": "Cole o link de uma loja",
  "s12.enough": "Mesmo 10 peças já bastam para começar.",
  "s12.full.title": "Guarda-roupa cheio",
  "s12.full.body": "O beta é limitado a 10 peças. Versão completa em breve.",
  "s12.full.cta": "Voltar ao guarda-roupa",

  "s13.title": "Antes de fotografar",
  "s13.tip.light": "Boa iluminação",
  "s13.tip.light.sub": "natural, sem sombras",
  "s13.tip.overlap": "Sem sobrepor",
  "s13.tip.overlap.sub": "cada peça visível",
  "s13.tip.surface": "Superfície lisa",
  "s13.tip.surface.sub": "chão branco ou cama",
  "s13.tip.overhead": "Fotografe de cima",
  "s13.tip.overhead.sub": "diretamente acima",
  "s13.maxItems": "Máximo de 8 peças por foto para melhor detecção.",
  "s13.cta": "Tirar foto em flat-lay",

  "s12p.title": "Envie uma foto sua",
  "s12p.sub": "Qualquer foto serve — selfie no espelho, foto de look, post do Instagram.",
  "s12p.choose": "Escolha uma foto",
  "s12p.fullBody": "Corpo inteiro funciona melhor",
  "s12p.tip.1": "Corpo inteiro ou pelo menos da cintura para cima",
  "s12p.tip.2": "Qualquer iluminação — até fotos internas funcionam",
  "s12p.tip.3": "Quanto mais do look visível, melhor",
  "s12p.cta": "Detectar meu look",
  "s12p.load.eyebrow": "ANALISANDO SUA FOTO",
  "s12p.load.title": "Detectando o que você está usando…",
  "s12p.load.detecting": "Detectando peças de roupa",
  "s12p.load.scoring": "Avaliando cada peça",
  "s12p.load.saving": "Salvando no guarda-roupa",
  "s12p.empty": "Não encontramos peças nessa foto.",
  "s12p.tryDifferent": "Tentar outra foto",
  "s12p.addManually": "Adicionar manualmente",
  "s12p.timeout": "Isso está demorando mais que o normal.",
  "s12p.retry": "Tentar de novo",
  "s12p.failed": "Algo deu errado.",
  "s12p.tryAgain": "Tentar de novo",
  "s12p.review.title": "Encontramos estas",
  "s12p.review.sub": "Veja o que detectamos. Remova qualquer coisa errada.",
  "s12p.review.add": "Adicionar ao guarda-roupa",
  "s12p.review.start": "Começar de novo",
  "s12p.review.low": "Essas detecções são incertas — confira antes de salvar.",
  "s12p.toast.error": "Algo deu errado — toque para tentar de novo.",
  "s12p.toast.retry": "Tentar de novo",

  "s12s.eyebrow": "Uma peça",
  "s12s.title": "Adicionar uma peça",
  "s12s.tap": "Toque para tirar ou escolher uma foto",
  "s12s.category": "Categoria",
  "s12s.cta": "Adicionar ao guarda-roupa",
  "cat.Top": "Blusa",
  "cat.Bottom": "Calça/Saia",
  "cat.Dress": "Vestido",
  "cat.One-piece": "Macacão",
  "cat.Outerwear": "Casaco",
  "cat.Shoes": "Sapatos",
  "cat.Accessories": "Acessórios",

  "item.scoring": "Avaliando…",

  "results.eyebrow": "Seus resultados",
  "results.tab.results": "Seus resultados",
  "results.tab.meaning": "O que isso significa?",
  "results.empty": "Conclua sua análise para ver os resultados.",
  "results.startAnalysis": "Iniciar análise",
  "results.generating": "Gerando…",

  "s09.fullResult": "seu resultado completo",
  "s09.or": "ou",
  "s09.kibbe.unclear": "Sua foto não ficou clara — refaça para uma leitura Kibbe confiável.",
  "s09.kibbe.cautious": "Seu look ou pose dificulta a leitura, então mantemos esse resultado com cautela.",
  "s09.colour.unclear": "Sua foto não ficou clara — refaça para uma leitura de cor confiável.",
  "s09.colour.borderlineNote": "A iluminação pode afetar este resultado, então estamos tratando como limite.",
  "s09.bestColours": "Suas melhores cores",
  "s09.sharedBetween": "Compartilhadas entre {a} e {b}.",
  "s09.whatThisMeans": "O que isso significa",
  "s09.lines": "Linhas",
  "s09.fabrics": "Tecidos",
  "s09.avoid": "Evite",
  "s09.wearMore": "Use mais",
  "s09.styleReferences": "Referências de estilo",
  "s09.continue": "Continuar →",

  "wardrobe.title.my": "Meu guarda-roupa",
  "wardrobe.search.placeholder": "Buscar no guarda-roupa...",
  "wardrobe.editHint": "Toque em × para remover. Toque em Pronto ao terminar.",
  "wardrobe.cantScore": "As peças ainda não podem ser avaliadas",
  "wardrobe.completeToUnlock": "Conclua sua análise para liberar as avaliações",
  "wardrobe.start": "Começar",
  "wardrobe.filter.All": "Tudo",
  "wardrobe.filter.Tops": "Blusas",
  "wardrobe.filter.Bottoms": "Calças/Saias",
  "wardrobe.filter.Dresses": "Vestidos",
  "wardrobe.filter.One-piece": "Macacões",
  "wardrobe.filter.Outerwear": "Casacos",
  "wardrobe.filter.Shoes": "Sapatos",
  "wardrobe.filter.Accessories": "Acessórios",
  "wardrobe.legend.colour": "cor",
  "wardrobe.legend.shape": "formato",
  "wardrobe.legend.yours": "seu",
  "wardrobe.legend.neutral": "neutro",
  "wardrobe.legend.notForYou": "não combina",
  "wardrobe.fullLimit": "Você atingiu o limite de 10 peças do beta.",
  "wardrobe.noMatch.filter": "Nenhum item de {filter} para \"{q}\"",
  "wardrobe.noMatch.any": "Nada encontrado para \"{q}\"",
  "wardrobe.clearSearch": "Limpar busca",
  "wardrobe.noInCategory": "Nenhuma peça nesta categoria",
  "wardrobe.empty.title": "Nenhuma peça ainda",
  "wardrobe.empty.body": "Adicione roupas e cada peça é avaliada pela sua estação cromática e tipo Kibbe.",
  "wardrobe.addFirst": "Adicionar primeiras peças",
  "wardrobe.full.short": "Guarda-roupa cheio",
  "wardrobe.popup.startHere": "COMECE AQUI",
  "wardrobe.popup.title": "Descubra o que realmente funciona para você.",
  "wardrobe.popup.bullet1": "Estação cromática pela sua selfie",
  "wardrobe.popup.bullet2": "Tipo de corpo Kibbe pela foto de corpo inteiro",
  "wardrobe.popup.bullet3": "Cada peça avaliada por ambos",
  "wardrobe.popup.cta": "Iniciar minha análise — 5 min",
  "wardrobe.popup.skip": "Pular — adicionar peças sem análise",

  "item.remove": "Remover do guarda-roupa",
  "item.removeConfirm": "Remover {name} do seu guarda-roupa?",
  "item.yesRemove": "Sim, remover",
  "item.removed": "Peça removida",
  "item.aria.close": "Fechar",
  "item.aria.remove": "Remover peça",
  "item.aria.regen": "Gerar imagem novamente",

  "score.colour.high": "sua cor",
  "score.colour.mid": "cor neutra",
  "score.colour.low": "conflita com sua paleta",
  "score.shape.high": "seu formato",
  "score.shape.mid": "formato neutro",
  "score.shape.low": "conflita com seu tipo",

  // Screen01b
  "s01b.eyebrow": "Antes de começar",
  "s01b.title": "Como devemos analisar você?",
  "s01b.sub": "Isso define sua análise de tipo de corpo e recomendações de estilo.",
  "s01b.gender.woman": "Mulher",
  "s01b.gender.woman.sub": "Tipos Kibbe + estação cromática",
  "s01b.gender.man": "Homem",
  "s01b.gender.man.sub": "Arquétipos masculinos + estação cromática",
  "s01b.gender.nb": "Não-binárie",
  "s01b.gender.nb.sub": "Estação cromática + estilo pessoal",
  "s01b.soon": "EM BREVE",
  "s01b.privacy.divider": "Sua privacidade",
  "s01b.privacy.title": "Nós prometemos",
  "s01b.privacy.1": "Fotos apagadas imediatamente após a análise",
  "s01b.privacy.2": "Guardamos resultados, não fotos",
  "s01b.privacy.3": "Nunca usadas para treinar IA sem consentimento",
  "s01b.privacy.4": "Nunca vendidas ou compartilhadas",
  "s01b.cta.ready": "Vamos lá →",
  "s01b.cta.pick": "Escolha como analisar você",

  // ScreenPhotoInterstitial
  "s12pi.headline": "Seu look, já avaliado.",
  "s12pi.sub": "Detectamos estas peças na sua foto. Quer adicioná-las?",
  "s12pi.add": "Adicionar ao guarda-roupa",
  "s12pi.startFresh": "Começar do zero",
  "s12pi.skip": "Pular — vou adicionar manualmente",

  // Screen14 review
  "s14.review.headline.one": "Encontramos {n} peça",
  "s14.review.headline.many": "Encontramos {n} peças",
  "s14.review.sub": "Remova qualquer peça que você não queira adicionar.",
  "s14.review.primary": "Adicionar ao guarda-roupa →",
  "s14.review.secondary": "Eu vejo mais peças",
  "s14.manual.eyebrow": "Recontar",
  "s14.manual.title": "Quantas peças aparecem na foto?",
  "s14.manual.placeholder": "ex.: 6",
  "s14.manual.cta": "Reanalisar",

  "s09.kibbeLabel": "KIBBE",
  "s09.colourLabel": "COR",

  "s10.eyebrow": "antes de ir",
  "s10.quote": "\"Estas são orientações, não regras.\"",
  "s10.waiting": "Seu guarda-roupa está esperando.",
  "s10.intro": "Identificamos as peças que você estava usando na sua foto. Vamos ver como elas pontuam para o seu resultado.",
  "s10.row.1": "Um ponto de partida, não uma sentença.",
  "s10.row.2": "A iluminação afeta a precisão — refaça quando quiser.",
  "s10.row.3": "Resultados no limite são honestos, não falhas.",
  "s10.row.4": "Moda é pessoal. Use o que você ama.",
  "s10.footer": "Use isso como uma lente, não como um rótulo.",
  "s10.cta": "Ver meus itens →",

  "email.success.title": "Você está na lista.",
  "email.success.sub": "Avisamos quando a misfit for lançada oficialmente.",
  "email.success.closing": "Fechando em instantes...",
  "email.eyebrow": "Antes de ir",
  "email.title": "Quer saber quando a misfit for lançada oficialmente?",
  "email.sub": "Sem spam — apenas um aviso de lançamento.",
  "email.placeholder": "seu@email.com",
  "email.saving": "Salvando...",
  "email.notify": "Me avise",
  "email.skip": "Pular por enquanto",

  "err.wardrobe.eyebrow": "Upload do guarda-roupa",
  "err.wardrobe.title": "Algo interrompeu este upload.",
  "err.wardrobe.body": "Suas peças detectadas estão seguras. Você pode voltar à tela de revisão e continuar.",
  "err.wardrobe.cta": "Voltar para revisão",
  "err.screen.eyebrow": "Algo deu errado",
  "err.screen.title": "Esta etapa não carregou.",
  "err.screen.body": "Ocorreu um erro inesperado.",
  "err.screen.cta": "Voltar",

  "app.back.aria": "Voltar",
  "app.reupload.confirm": "Reenviar fotos? Toque de novo para confirmar.",
  "app.feedback": "Feedback",
  "app.outfits.soon": "Looks — em breve.",
  "app.dismiss": "Dispensar",

  "outfit.weatherSuffix": "tempo",
  "outfit.styling": "Montando seu look…",
  "outfit.anchor": "Âncora",
  "outfit.add": "Adicionar",
  "outfit.added": "Adicionado",
  "outfit.add.aria": "Adicionar à lista de compras",
  "outfit.added.aria": "Adicionado à lista de compras",
  "outfit.save": "Salvar look",
  "outfit.saved": "Salvo",

  "toast.retry": "Tentar de novo",
  "toast.resultsUpdated": "Resultados atualizados.",
  "toast.seeResults": "Ver resultados",
  "toast.added.one": "{n} peça adicionada da sua foto. Adicione mais quando quiser.",
  "toast.added.many": "{n} peças adicionadas da sua foto. Adicione mais quando quiser.",
  "toast.addedScoring.one": "{n} peça adicionada. Avaliando em segundo plano…",
  "toast.addedScoring.many": "{n} peças adicionadas. Avaliando em segundo plano…",
  "wardrobe.completionStrip": "{season} · {kibbe} — análise concluída",

  "s08.undertone.warm": "quente",
  "s08.undertone.cool": "frio",
  "s08.undertone.neutralWarm": "neutro quente",
  "s08.undertone.neutralCool": "neutro frio",

  "s09.fallback.kibbe": "Um tipo de corpo distinto, com silhueta e proporções ideais próprias.",
  "s09.fallback.colour": "Uma estação cromática com uma paleta específica que combina com sua coloração natural.",

  // Feature value display (skin / eye / hair) — translated UI labels.
  // Keys use lowercased canonical English values from the AI.
  "feature.skin.warm": "Quente",
  "feature.skin.neutral warm": "Neutro quente",
  "feature.skin.neutral-warm": "Neutro quente",
  "feature.skin.neutral": "Neutro",
  "feature.skin.neutral cool": "Neutro frio",
  "feature.skin.neutral-cool": "Neutro frio",
  "feature.skin.cool": "Frio",
  "feature.skin.olive": "Oliva",
  "feature.eye.blue": "Azul",
  "feature.eye.blue-grey": "Azul-acinzentado",
  "feature.eye.grey": "Cinza",
  "feature.eye.green": "Verde",
  "feature.eye.hazel green": "Avelã esverdeado",
  "feature.eye.hazel brown": "Avelã amarronzado",
  "feature.eye.light brown": "Castanho claro",
  "feature.eye.medium brown": "Castanho médio",
  "feature.eye.dark brown": "Castanho escuro",
  "feature.eye.black-brown": "Castanho quase preto",
  "feature.eye.not detected": "não detectado",
  "feature.hair.platinum": "Platinado",
  "feature.hair.light blonde": "Loiro claro",
  "feature.hair.dark blonde": "Loiro escuro",
  "feature.hair.auburn": "Ruivo acastanhado",
  "feature.hair.red": "Ruivo",
  "feature.hair.light brown": "Castanho claro",
  "feature.hair.medium brown": "Castanho médio",
  "feature.hair.dark brown": "Castanho escuro",
  "feature.hair.black": "Preto",
  "feature.hair.not detected": "não detectado",

  // Descriptor sub-labels (translated)
  "desc.skin.warm": "tom dourado, pessegueado",
  "desc.skin.neutral-warm": "tende ao quente, não totalmente",
  "desc.skin.neutral-cool": "tende ao frio, não totalmente",
  "desc.skin.neutral": "sem cast definido",
  "desc.skin.cool": "tom rosado, azulado",
  "desc.skin.olive": "tom amarelo-esverdeado",
  "desc.eye.blue-grey": "azul frio e suave",
  "desc.eye.grey-green": "frio com toque verde",
  "desc.eye.hazel": "mistura quente de verde e marrom",
  "desc.eye.light brown": "quente, profundidade média",
  "desc.eye.medium brown": "tom quente médio",
  "desc.eye.dark brown": "marrom profundo e rico",
  "desc.eye.black-brown": "profundidade quase preta",
  "desc.eye.blue": "íris azul nítida",
  "desc.eye.grey": "sem cor, neutro",
  "desc.hair.light blonde": "claro, frio ou quente",
  "desc.hair.dark blonde": "tom dourado quente",
  "desc.hair.light brown": "tom quente médio",
  "desc.hair.medium brown": "castanho quente clássico",
  "desc.hair.dark brown": "quente-frio profundo",
  "desc.hair.black": "muita profundidade, frio",
  "desc.hair.red": "tom vivo e quente",
  "desc.hair.auburn": "vermelho-acastanhado quente",
  "desc.kibbe.moderate balanced": "equilibrado, sem extremos",
  "desc.kibbe.delicate fine": "estrutura pequena e estreita",
  "desc.kibbe.broad strong": "estrutura ampla e robusta",
  "desc.kibbe.soft with gentle": "tecido macio e arredondado",
  "desc.kibbe.angular and minimal": "magro, pouca maciez",
  "desc.kibbe.lush and rounded": "cheio, tecido muito macio",
  "desc.kibbe.petite compact": "estrutura baixa e compacta",
  "desc.kibbe.moderate vertical": "altura mediana",
  "desc.kibbe.elongated vertical": "estrutura longa e alta",
};


const DICTS: Record<Lang, Dict> = { en, "pt-BR": pt };

type Ctx = {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: string, fallback?: string) => string;
};

const LanguageContext = createContext<Ctx | null>(null);

function readStored(): Lang {
  if (typeof window === "undefined") return "en";
  try {
    const v = window.localStorage.getItem(STORAGE_KEY);
    if (v === "pt-BR" || v === "en") return v;
  } catch {
    /* ignore */
  }
  return "en";
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en");

  useEffect(() => {
    const stored = readStored();
    setLangState(stored);
    setCurrentLang(stored);
  }, []);

  const setLang = (l: Lang) => {
    setLangState(l);
    setCurrentLang(l);
    try {
      window.localStorage.setItem(STORAGE_KEY, l);
    } catch {
      /* ignore */
    }
  };

  const value = useMemo<Ctx>(() => {
    const dict = DICTS[lang];
    return {
      lang,
      setLang,
      t: (key, fallback) => dict[key] ?? fallback ?? DICTS.en[key] ?? key,
    };
  }, [lang]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useI18n(): Ctx {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    // Safe fallback so components used outside the provider don't crash.
    return {
      lang: "en",
      setLang: () => {},
      t: (key, fallback) => fallback ?? DICTS.en[key] ?? key,
    };
  }
  return ctx;
}

export function useT() {
  return useI18n().t;
}

/** Translate a key using the module-level cached language. Use in non-React
 * contexts (class components, helper functions). */
export function tStatic(key: string, fallback?: string): string {
  const dict = DICTS[currentLang];
  return dict[key] ?? fallback ?? DICTS.en[key] ?? key;
}

/** Display-only label for a canonical English feature value (skin / eye / hair
 * undertone). Returns the original value when no translation is registered. */
export function localizeFeatureValue(value: string, kind: "skin" | "eye" | "hair"): string {
  if (!value) return value;
  if (currentLang === "en") return value;
  const key = `feature.${kind}.${value.toLowerCase()}`;
  const dict = DICTS[currentLang];
  return dict[key] ?? translateAnalysisPhrase(value);
}

// ---------------------------------------------------------------------------
// Centralized analysis-value localization. The AI may return free-text feature
// descriptions (e.g. "hazel-green with warm tones", "golden blonde with warm
// highlights", "very petite"). We translate those phrases on render so the UI
// stays pt-BR even when the model echoes English tokens. Multi-word entries
// take precedence over single words (longest-match-first).
// ---------------------------------------------------------------------------

const PT_PHRASE_DICT: Record<string, string> = {
  // Compound descriptive phrases
  "with warm highlights": "com reflexos quentes",
  "with cool highlights": "com reflexos frios",
  "with golden highlights": "com reflexos dourados",
  "with warm tones": "com tons quentes",
  "with cool tones": "com tons frios",
  "with warm undertones": "com subtons quentes",
  "with cool undertones": "com subtons frios",
  "warm highlights": "reflexos quentes",
  "cool highlights": "reflexos frios",
  "golden highlights": "reflexos dourados",
  "warm tones": "tons quentes",
  "cool tones": "tons frios",
  "warm undertones": "subtons quentes",
  "cool undertones": "subtons frios",
  "neutral warm": "neutro quente",
  "neutral-warm": "neutro quente",
  "neutral cool": "neutro frio",
  "neutral-cool": "neutro frio",
  // Eye / hair compounds
  "dark brown": "castanho escuro",
  "medium brown": "castanho médio",
  "light brown": "castanho claro",
  "ash brown": "castanho acinzentado",
  "warm brown": "castanho quente",
  "cool brown": "castanho frio",
  "golden brown": "castanho dourado",
  "golden blonde": "loiro dourado",
  "light blonde": "loiro claro",
  "dark blonde": "loiro escuro",
  "strawberry blonde": "loiro morango",
  "platinum blonde": "loiro platinado",
  "honey blonde": "loiro mel",
  "ash blonde": "loiro acinzentado",
  "dirty blonde": "loiro escurecido",
  "blue-grey": "azul-acinzentado",
  "blue grey": "azul-acinzentado",
  "blue-gray": "azul-acinzentado",
  "hazel green": "verde-mel",
  "hazel-green": "verde-mel",
  "hazel brown": "castanho-mel",
  "hazel-brown": "castanho-mel",
  "black-brown": "castanho quase preto",
  "salt and pepper": "sal e pimenta",
  // Kibbe — bone structure
  "very delicate": "muito delicada",
  "very broad": "muito larga",
  // Kibbe — vertical line
  "very petite": "muito baixa",
  "very tall": "muito alta",
  "below avg": "abaixo da média",
  "below average": "abaixo da média",
  // Kibbe — flesh
  "very lean": "muito magra",
  "very full": "muito plena",
  "very soft": "muito suave",
  "full curves": "curvas plenas",
  // Single words — connectors
  "with": "com",
  "and": "e",
  // Single words — descriptors
  "tones": "tons",
  "highlights": "reflexos",
  "undertones": "subtons",
  "undertone": "subtom",
  "hues": "matizes",
  "hue": "matiz",
  "cast": "matiz",
  "warm": "quente",
  "cool": "frio",
  "neutral": "neutro",
  "olive": "oliva",
  "muted": "suave",
  "bright": "vivo",
  "deep": "profundo",
  "light": "claro",
  "dark": "escuro",
  "rich": "rico",
  // Single words — colours (eye/hair)
  "blue": "azul",
  "grey": "cinza",
  "gray": "cinza",
  "green": "verde",
  "hazel": "mel",
  "brown": "castanho",
  "amber": "âmbar",
  "black": "preto",
  "blonde": "loiro",
  "auburn": "ruivo acastanhado",
  "red": "ruivo",
  "platinum": "platinado",
  "silver": "prateado",
  "copper": "cobreado",
  "chestnut": "castanho",
  "ash": "acinzentado",
  "golden": "dourado",
  "honey": "mel",
  "strawberry": "morango",
  // Kibbe — single words
  "petite": "baixa",
  "tall": "alta",
  "average": "média",
  "moderate": "moderada",
  "delicate": "delicada",
  "broad": "larga",
  "lean": "magra",
  "full": "plena",
  "soft": "suave",
  "taut": "firme",
  "balanced": "equilibrada",
  "curves": "curvas",
};

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function preserveCase(source: string, replacement: string): string {
  if (!source || !replacement) return replacement;
  const first = source[0];
  if (first >= "A" && first <= "Z") {
    return replacement[0].toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

/**
 * Translate free-text analysis values (eye/hair/skin descriptions, Kibbe
 * feature labels, descriptors) to the active language. Longest matches win;
 * unmatched words are left untouched. Returns input unchanged when language
 * is English. Safe to call from anywhere (uses module-level current lang).
 */
export function translateAnalysisPhrase(value: string, lang?: Lang): string {
  if (!value) return value;
  const L = lang ?? currentLang;
  if (L === "en") return value;
  const dict = L === "pt-BR" ? PT_PHRASE_DICT : null;
  if (!dict) return value;

  const entries = Object.entries(dict).sort((a, b) => b[0].length - a[0].length);
  const placeholders: string[] = [];
  let work = value;

  for (const [en, pt] of entries) {
    const re = new RegExp(`(^|[^A-Za-zÀ-ÿ])(${escapeRegex(en)})(?=$|[^A-Za-zÀ-ÿ])`, "gi");
    work = work.replace(re, (_m, pre: string, matched: string) => {
      const idx = placeholders.length;
      placeholders.push(preserveCase(matched, pt));
      return `${pre}\u0001${idx}\u0002`;
    });
  }
  return work.replace(/\u0001(\d+)\u0002/g, (_m, i) => placeholders[Number(i)]);
}


/** Localized label for an OutfitDirection enum value. */
export function directionLabel(direction: string, t: Ctx["t"]): string {
  const key = `outfits.direction.${direction.replace(/\s+/g, "")}`;
  return t(key, direction);
}

/**
 * Returns an instruction string to append to AI system prompts so that any
 * free-text explanations come back in the user's selected language.
 * Kibbe type names and colour-season subtype names must stay in English.
 */
export function aiLanguageInstruction(lang: Lang): string {
  if (lang === "pt-BR") {
    return `\n\nIMPORTANT — LANGUAGE: Write every free-text field (explanations, reasoning, notes, descriptions, outfit descriptions, item names, shopping list labels, suggestions, garment descriptions, colour descriptions when not a protected season name) in natural Brazilian Portuguese (pt-BR). Tone: modern, direct, fashion-aware, friendly, not corporate. Use Brazilian fashion vocabulary (e.g. "calça" not "trousers", "blusa" not "blouse" when natural, "tênis" not "trainers", "bolsa" not "bag" when natural). DO NOT translate Kibbe type names (Dramatic, Soft Dramatic, Natural, Flamboyant Natural, Soft Natural, Classic, Dramatic Classic, Soft Classic, Gamine, Flamboyant Gamine, Soft Gamine, Romantic, Theatrical Romantic) or colour season subtype names (Light Spring, True Spring, Bright Spring, Light Summer, Cool Summer, Soft Summer, Soft Autumn, True Autumn, Deep Autumn, Deep Winter, Cool Winter, Bright Winter) — keep those exactly in English even mid-sentence. Keep all JSON keys, enum values, and structural fields in English exactly as specified in the schema.`;
  }
  return "";
}
