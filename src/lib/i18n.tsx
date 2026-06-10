import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export type Lang = "en" | "pt-BR";

const STORAGE_KEY = "misfit.lang";

type Dict = Record<string, string>;

// Translation dictionaries. Keys are English source strings or short ids.
// Kibbe type names and colour-season subtype names are intentionally NOT
// translated — they stay in English in both locales.
const en: Dict = {
  // nav
  "nav.wardrobe": "Wardrobe",
  "nav.outfits": "Outfits",
  "nav.results": "Results",
  "nav.profile": "Profile",
  "nav.soon": "soon",
  "nav.locked": "locked",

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
  "outfits.loading.title": "Building two ways to style it…",
  "outfits.loading.body": "Same piece, two different outfits.",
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
};

const pt: Dict = {
  "nav.wardrobe": "Guarda-roupa",
  "nav.outfits": "Looks",
  "nav.results": "Resultados",
  "nav.profile": "Perfil",
  "nav.soon": "em breve",
  "nav.locked": "bloqueado",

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
  "outfits.loading.title": "Montando duas formas de estilizar…",
  "outfits.loading.body": "Mesma peça, dois looks diferentes.",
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
    setLangState(readStored());
  }, []);

  const setLang = (l: Lang) => {
    setLangState(l);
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
