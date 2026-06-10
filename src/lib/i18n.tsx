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

  // splash
  "splash.getStarted": "Get started",
  "splash.haveAccount": "I already have an account",

  // outfits
  "outfits.generated": "Generated",
  "outfits.saved": "Saved",
  "outfits.shoppingList": "Shopping list",
  "outfits.stylingThisItem": "Styling this item",
  "outfits.changeAnchor": "Change item",
  "outfits.generate": "Generate outfits",
  "outfits.showSomethingElse": "Show me something else",
  "outfits.saveOutfit": "Save outfit",
  "outfits.savedConfirm": "Outfit saved",
  "outfits.anchorItem": "Anchor piece",
  "outfits.suggested": "Suggested pieces",
  "outfits.addToShoppingList": "Add to shopping list",
  "outfits.shoppingFull": "Your shopping list is full for this beta.",
  "outfits.allDirectionsUsed": "You've explored all four styling directions.",
  "outfits.direction.Everyday": "Everyday",
  "outfits.direction.Polished": "Polished",
  "outfits.direction.Weekend": "Weekend",
  "outfits.direction.GoingOut": "Going out",

  // wardrobe
  "wardrobe.title": "Wardrobe",
  "wardrobe.empty": "Your wardrobe is empty.",
  "wardrobe.add": "Add items",
  "wardrobe.scoring": "Scoring…",

  // results
  "results.yourBestColours": "Your best colours",
  "results.whatDoesItMean": "What does it mean?",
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

  "splash.getStarted": "Começar",
  "splash.haveAccount": "Já tenho uma conta",

  "outfits.generated": "Gerados",
  "outfits.saved": "Salvos",
  "outfits.shoppingList": "Lista de compras",
  "outfits.stylingThisItem": "Estilizando esta peça",
  "outfits.changeAnchor": "Trocar peça",
  "outfits.generate": "Gerar looks",
  "outfits.showSomethingElse": "Mostrar outra opção",
  "outfits.saveOutfit": "Salvar look",
  "outfits.savedConfirm": "Look salvo",
  "outfits.anchorItem": "Peça principal",
  "outfits.suggested": "Peças sugeridas",
  "outfits.addToShoppingList": "Adicionar à lista de compras",
  "outfits.shoppingFull": "Sua lista de compras está cheia nesta versão beta.",
  "outfits.allDirectionsUsed": "Você já explorou as quatro direções de estilo.",
  "outfits.direction.Everyday": "Dia a dia",
  "outfits.direction.Polished": "Sofisticado",
  "outfits.direction.Weekend": "Fim de semana",
  "outfits.direction.GoingOut": "Balada",

  "wardrobe.title": "Guarda-roupa",
  "wardrobe.empty": "Seu guarda-roupa está vazio.",
  "wardrobe.add": "Adicionar peças",
  "wardrobe.scoring": "Avaliando…",

  "results.yourBestColours": "Suas melhores cores",
  "results.whatDoesItMean": "O que isso significa?",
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

/**
 * Returns an instruction string to append to AI system prompts so that any
 * free-text explanations come back in the user's selected language.
 * Kibbe type names and colour-season subtype names must stay in English.
 */
export function aiLanguageInstruction(lang: Lang): string {
  if (lang === "pt-BR") {
    return `\n\nIMPORTANT — LANGUAGE: Write every free-text field (explanations, reasoning, notes, descriptions, outfit descriptions, shopping list labels, suggestions) in natural Brazilian Portuguese (pt-BR). Tone: modern, direct, fashion-aware, friendly, not corporate. Use Brazilian fashion vocabulary. DO NOT translate Kibbe type names (Dramatic, Soft Dramatic, Natural, Flamboyant Natural, Soft Natural, Classic, Dramatic Classic, Soft Classic, Gamine, Flamboyant Gamine, Soft Gamine, Romantic, Theatrical Romantic) or colour season subtype names (Light Spring, True Spring, Bright Spring, Light Summer, Cool Summer, Soft Summer, Soft Autumn, True Autumn, Deep Autumn, Deep Winter, Cool Winter, Bright Winter). Keep all JSON keys, enum values, and structural fields in English exactly as specified in the schema.`;
  }
  return "";
}
