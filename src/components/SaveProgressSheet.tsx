import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useT } from "@/lib/i18n";

export type AuthMode = "signup" | "login";

export function SaveProgressSheet({
  open,
  mode: initialMode,
  onOpenChange,
}: {
  open: boolean;
  mode: AuthMode;
  onOpenChange: (v: boolean) => void;
}) {
  const t = useT();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [status, setStatus] = useState<"idle" | "submitting" | "success" | "signed-in">("idle");
  const [error, setError] = useState<string | null>(null);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setError(null);
    setStatus("idle");
    setPassword("");
    setConfirmPassword("");
    supabase.auth.getUser().then(({ data }) => {
      if (data.user?.email) {
        setSignedInEmail(data.user.email);
        setStatus("signed-in");
      }
    });
  }, [open, initialMode]);

  async function handleSignOut() {
    try {
      await supabase.auth.signOut();
    } catch (err) {
      console.warn("[auth] signOut failed:", err);
    }
    // Hard reload to drop any in-memory user data so previous user's data isn't visible.
    if (typeof window !== "undefined") window.location.reload();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) return;

    if (mode === "signup") {
      if (password.length < 8) {
        setError(t("save.err.passwordShort"));
        return;
      }
      if (password !== confirmPassword) {
        setError(t("save.err.passwordMismatch"));
        return;
      }
    }

    setStatus("submitting");
    try {
      if (mode === "signup") {
        const { error: signUpErr } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            emailRedirectTo: typeof window !== "undefined" ? window.location.origin : undefined,
          },
        });
        if (signUpErr) {
          const msg = signUpErr.message.toLowerCase();
          if (msg.includes("registered") || msg.includes("already")) {
            setError(t("save.err.alreadyRegistered"));
          } else {
            setError(signUpErr.message || t("save.err.generic"));
          }
          setStatus("idle");
          return;
        }
        // Auto sign-in immediately so SIGNED_IN fires and guest data is claimed,
        // regardless of whether email confirmation is enabled in Supabase.
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (signInErr) {
          // Signup succeeded but auto sign-in failed (e.g. email confirm required).
          // Still show success — user will need to confirm email then log in manually.
          console.warn("[auth] auto sign-in after signup failed:", signInErr.message);
        }
      } else {
        const { error: err } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (err) {
          setError(t("save.err.invalidLogin"));
          setStatus("idle");
          return;
        }
      }
      setStatus("success");
      // Auth listener in routes/index.tsx will claim guest data and re-hydrate.
      setTimeout(() => onOpenChange(false), 900);
    } catch (err) {
      console.warn("[auth] submit failed:", err);
      setError(err instanceof Error ? err.message : t("save.err.generic"));
      setStatus("idle");
    }
  }

  const isSignup = mode === "signup";
  const title = status === "signed-in"
    ? t("save.title")
    : isSignup ? t("save.title") : t("save.loginTitle");
  const desc = status === "signed-in"
    ? ""
    : isSignup ? t("save.desc") : t("save.loginDesc");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md bg-[#0D0D0D] text-[#F0F0EB] border-[#222]">
        <style>{`
          .misfit-auth-input::placeholder { color: #777777; opacity: 1; }
          .misfit-auth-input:focus { border-color: #C8E600 !important; box-shadow: 0 0 0 2px rgba(200,230,0,0.25); }
          .misfit-auth-input:-webkit-autofill {
            -webkit-text-fill-color: #0D0D0D !important;
            -webkit-box-shadow: 0 0 0px 1000px #F0F0EB inset !important;
          }
        `}</style>
        <DialogTitle className="text-[#F0F0EB]">{title}</DialogTitle>
        {desc && <DialogDescription className="text-[#bbb]">{desc}</DialogDescription>}

        {status === "signed-in" ? (
          <div style={{ marginTop: 12 }}>
            <div style={{ fontSize: 13, color: "#bbb" }}>
              {t("save.signedInAs")} <strong style={{ color: "#F0F0EB" }}>{signedInEmail}</strong>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              style={{
                marginTop: 14, width: "100%", padding: "12px 14px",
                background: "#F0F0EB", color: "#0D0D0D", border: 0, fontWeight: 700,
                cursor: "pointer", borderRadius: 4, letterSpacing: "0.06em",
              }}
            >
              {t("save.signOut")}
            </button>
          </div>
        ) : status === "success" ? (
          <div style={{ marginTop: 12, fontSize: 14, color: "#C8E600", fontWeight: 600 }}>
            {isSignup ? t("save.created") : t("save.loginSuccess")}
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 10 }}>
            <input
              type="email"
              required
              autoFocus
              autoComplete="email"
              placeholder={t("save.emailPlaceholder")}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="misfit-auth-input"
              style={inputStyle}
            />
            <input
              type="password"
              required
              autoComplete={isSignup ? "new-password" : "current-password"}
              placeholder={t("save.passwordPlaceholder")}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="misfit-auth-input"
              style={inputStyle}
            />
            {isSignup && (
              <input
                type="password"
                required
                autoComplete="new-password"
                placeholder={t("save.confirmPasswordPlaceholder")}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="misfit-auth-input"
                style={inputStyle}
              />
            )}

            <button
              type="submit"
              disabled={status === "submitting"}
              style={{
                padding: "14px 14px", background: "#C8E600", color: "#0D0D0D",
                border: 0, fontWeight: 700, cursor: "pointer", borderRadius: 4,
                letterSpacing: "0.08em", fontSize: 13,
                opacity: status === "submitting" ? 0.6 : 1,
              }}
            >
              {status === "submitting"
                ? (isSignup ? t("save.creating") : t("save.loggingIn"))
                : (isSignup ? t("save.createAccountCta") : t("save.loginCta"))}
            </button>
            {error && <div style={{ fontSize: 12, color: "#ff8888" }}>{error}</div>}

            <button
              type="button"
              onClick={() => { setMode(isSignup ? "login" : "signup"); setError(null); }}
              style={{
                background: "transparent", border: 0, color: "#bbb", fontSize: 12,
                cursor: "pointer", marginTop: 4, textDecoration: "underline",
              }}
            >
              {isSignup ? t("save.switchToLogin") : t("save.switchToSignup")}
            </button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

const inputStyle: React.CSSProperties = {
  padding: "12px 14px",
  border: "1px solid #D6D6D0",
  fontSize: 14,
  borderRadius: 4,
  outline: "none",
  background: "#F0F0EB",
  color: "#0D0D0D",
  WebkitTextFillColor: "#0D0D0D",
  caretColor: "#0D0D0D",
};
