import { Link } from "@tanstack/react-router";
import { SiteFooter } from "@/components/SiteFooter";
import { useI18n } from "@/lib/i18n";

export function NotFoundPage() {
  const { lang } = useI18n();
  const pt = lang === "pt-BR";

  return (
    <div style={{ background: "var(--color-dark)", minHeight: "100vh", color: "var(--color-cream)" }}>
      <main
        style={{
          minHeight: "78vh",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "40px 20px",
        }}
      >
        <p className="eyebrow">404</p>
        <h1 className="h1" style={{ color: "var(--color-cream)" }}>
          {pt ? "esta página " : "this page is a "}
          <span className="serif-italic" style={{ color: "var(--color-primary)" }}>
            {pt ? "não combina" : "misfit"}
          </span>
        </h1>
        <p style={{ fontSize: 14, lineHeight: 1.6, color: "var(--color-grey)", maxWidth: 320 }}>
          {pt
            ? "o endereço que você abriu não existe ou foi movido. volte ao app e continue sua análise."
            : "the address you opened doesn't exist or has moved. head back and pick up your analysis."}
        </p>
        <Link
          to="/"
          className="btn btn-primary-dark"
          style={{ marginTop: 28, maxWidth: 320, textDecoration: "none", color: "var(--color-dark)" }}
        >
          {pt ? "voltar ao misfit" : "back to misfit"}
        </Link>
      </main>
      <SiteFooter />
    </div>
  );
}

export default NotFoundPage;
