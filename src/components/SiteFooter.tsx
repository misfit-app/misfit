import { Link } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n";
import { CONTACT_EMAIL } from "@/lib/legalContent";

/**
 * Sitewide legal footer. Purely additive — rendered below the app content
 * and on the legal / 404 pages.
 */
export function SiteFooter() {
  const { lang } = useI18n();
  const pt = lang === "pt-BR";

  const links = [
    { to: "/impressum", label: "Impressum" },
    { to: "/privacy", label: pt ? "privacidade" : "privacy" },
    { to: "/terms", label: pt ? "termos" : "terms" },
  ] as const;

  return (
    <footer
      style={{
        background: "var(--color-dark)",
        color: "var(--color-cream)",
        padding: "28px 20px 40px",
        borderTop: "2px solid var(--color-primary)",
      }}
    >
      <div style={{ fontFamily: "var(--font-main)", fontWeight: 700, fontSize: 18, letterSpacing: "-0.02em" }}>
        misfit
      </div>
      <p
        style={{
          margin: "6px 0 16px",
          fontSize: 12,
          lineHeight: 1.5,
          color: "var(--color-grey)",
          maxWidth: 320,
        }}
      >
        {pt
          ? "seu estilo. suas peças. novas possibilidades. em beta."
          : "your style. your pieces. new possibilities. currently in beta."}
      </p>

      <nav
        aria-label={pt ? "Links jurídicos" : "Legal links"}
        style={{ display: "flex", flexWrap: "wrap", gap: "14px", marginBottom: 14 }}
      >
        {links.map((l) => (
          <Link
            key={l.to}
            to={l.to}
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: 11,
              textTransform: "uppercase",
              letterSpacing: "0.08em",
              color: "var(--color-primary)",
              textDecoration: "none",
            }}
          >
            {l.label}
          </Link>
        ))}
      </nav>

      <a
        href={`mailto:${CONTACT_EMAIL}`}
        style={{
          fontFamily: "var(--font-mono)",
          fontSize: 11,
          color: "var(--color-grey)",
          textDecoration: "none",
        }}
      >
        {CONTACT_EMAIL}
      </a>
      <p style={{ margin: "10px 0 0", fontSize: 11, color: "var(--color-grey)" }}>
        © {new Date().getFullYear()} Ana Soares · Hamburg, {pt ? "Alemanha" : "Germany"}
      </p>
    </footer>
  );
}

export default SiteFooter;
