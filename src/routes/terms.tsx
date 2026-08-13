import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/LegalPage";
import { getTerms } from "@/lib/legalContent";
import { useI18n } from "@/lib/i18n";

function TermsPage() {
  const { lang } = useI18n();
  return <LegalPage doc={getTerms(lang)} />;
}

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms of Service — misfit" },
      {
        name: "description",
        content:
          "The terms for using misfit during beta: styling and colour season results are guidance only, provided as-is, with limited liability.",
      },
      { property: "og:title", content: "Terms of Service — misfit" },
      {
        property: "og:description",
        content: "Beta usage terms for misfit — guidance only, no guarantees, limited liability.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://misfitapp.com/terms" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: "https://misfitapp.com/terms" }],
  }),
  component: TermsPage,
});
