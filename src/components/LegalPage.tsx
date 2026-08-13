import { Link } from "@tanstack/react-router";
import { SiteFooter } from "@/components/SiteFooter";
import type { LegalDoc } from "@/lib/legalContent";
import { useI18n } from "@/lib/i18n";

export function LegalPage({ doc }: { doc: LegalDoc }) {
  const { lang } = useI18n();
  const back = lang === "pt-BR" ? "← voltar ao app" : "← back to misfit";

  return (
    <div style={{ background: "var(--color-cream)", minHeight: "100vh", color: "var(--color-dark)" }}>
      <main style={{ padding: "28px 20px 40px" }}>
        <Link
          to="/"
          style={{
            fontFamily: "var(--font-mono)",
            fontSize: 11,
            textTransform: "uppercase",
            letterSpacing: "0.08em",
            color: "var(--color-dark)",
            textDecoration: "none",
          }}
        >
          {back}
        </Link>

        <p className="eyebrow" style={{ marginTop: 24 }}>
          {doc.eyebrow}
        </p>
        <h1 className="h1" style={{ marginBottom: 8 }}>
          {doc.title}
        </h1>
        <p style={{ fontSize: 14, lineHeight: 1.6, margin: "0 0 8px" }}>{doc.intro}</p>
        <p style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--color-grey)", margin: 0 }}>
          {doc.updated}
        </p>

        <div style={{ height: 2, background: "var(--color-primary)", margin: "24px 0" }} />

        {doc.sections.map((s) => (
          <section key={s.heading} style={{ marginBottom: 28 }}>
            <h2
              style={{
                fontSize: 16,
                fontWeight: 700,
                letterSpacing: "-0.01em",
                margin: "0 0 8px",
              }}
            >
              {s.heading}
            </h2>
            {s.body?.map((p, i) => (
              <p
                key={i}
                style={{ fontSize: 14, lineHeight: 1.65, margin: "0 0 10px", whiteSpace: "pre-line" }}
              >
                {p}
              </p>
            ))}
            {s.bullets && (
              <ul style={{ margin: "0 0 4px", paddingLeft: 18 }}>
                {s.bullets.map((b, i) => (
                  <li key={i} style={{ fontSize: 14, lineHeight: 1.6, marginBottom: 8 }}>
                    {b}
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </main>
      <SiteFooter />
    </div>
  );
}

export default LegalPage;
