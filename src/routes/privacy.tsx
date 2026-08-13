import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/LegalPage";
import { getPrivacy } from "@/lib/legalContent";
import { useI18n } from "@/lib/i18n";

function PrivacyPage() {
  const { lang } = useI18n();
  return <LegalPage doc={getPrivacy(lang)} />;
}

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy — misfit" },
      {
        name: "description",
        content:
          "How misfit handles your email, photos and style analysis: AI processors, GDPR legal bases, retention, deletion and your rights.",
      },
      { property: "og:title", content: "Privacy Policy — misfit" },
      {
        property: "og:description",
        content:
          "What misfit collects, which AI processors see your photos, and how to exercise your GDPR rights.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://misfitapp.com/privacy" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: "https://misfitapp.com/privacy" }],
  }),
  component: PrivacyPage,
});
