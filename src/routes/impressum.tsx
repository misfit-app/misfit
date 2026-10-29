import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/LegalPage";
import { impressumDE } from "@/lib/legalContent";

export const Route = createFileRoute("/impressum")({
  head: () => ({
    meta: [
      { title: "Impressum — misfit" },
      {
        name: "description",
        content:
          "Impressum und Anbieterkennzeichnung gemäß § 5 DDG für misfit — persönliche Stilberatung und Garderobenorganisation von Ana Soares, Hamburg.",
      },
      { property: "og:title", content: "Impressum — misfit" },
      {
        property: "og:description",
        content: "Anbieterkennzeichnung gemäß § 5 DDG für misfit.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://misfitapp.com/impressum" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "index, follow" },
    ],
    links: [{ rel: "canonical", href: "https://misfitapp.com/impressum" }],
  }),
  component: () => <LegalPage doc={impressumDE} />,
});
