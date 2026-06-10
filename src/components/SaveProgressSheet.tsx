import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useT } from "@/lib/i18n";

export function SaveProgressSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const t = useT();
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error" | "signed-in">("idle");
  const [error, setError] = useState<string | null>(null);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    supabase.auth.getUser().then(({ data }) => {
      if (data.user?.email) {
        setSignedInEmail(data.user.email);
        setStatus("signed-in");
      }
    });
  }, [open]);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    setStatus("sending");
    setError(null);
    try {
      const { error: err } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: {
          emailRedirectTo: typeof window !== "undefined" ? window.location.origin : undefined,
        },
      });
      if (err) throw err;
      setStatus("sent");
    } catch (err) {
      console.warn("[save-progress] otp failed:", err);
      setError(err instanceof Error ? err.message : String(err));
      setStatus("error");
    }
  }

  async function handleSignOut() {
    try {
      await supabase.auth.signOut();
      setSignedInEmail(null);
      setStatus("idle");
      onOpenChange(false);
    } catch (err) {
      console.warn("[save-progress] signOut failed:", err);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md bg-[#0D0D0D] text-[#F0F0EB] border-[#222]">
        <style>{`
          .misfit-email-input::placeholder { color: #777777; opacity: 1; }
          .misfit-email-input:focus { border-color: #C8E600 !important; box-shadow: 0 0 0 2px rgba(200,230,0,0.25); }
          .misfit-email-input:-webkit-autofill {
            -webkit-text-fill-color: #0D0D0D !important;
            -webkit-box-shadow: 0 0 0px 1000px #F0F0EB inset !important;
          }
        `}</style>
        <DialogTitle className="text-[#F0F0EB]">{t("save.title")}</DialogTitle>
        <DialogDescription className="text-[#bbb]">{t("save.desc")}</DialogDescription>

        {status === "signed-in" ? (
          <div style={{ marginTop: 12 }}>
            <div style={{ fontSize: 13, color: "#555" }}>
              {t("save.signedInAs")} <strong>{signedInEmail}</strong>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              style={{
                marginTop: 14, width: "100%", padding: "12px 14px",
                background: "#fff", border: "1px solid #ddd", fontWeight: 600,
                cursor: "pointer", borderRadius: 4,
              }}
            >
              {t("save.signOut")}
            </button>
          </div>
        ) : status === "sent" ? (
          <div style={{ marginTop: 12, fontSize: 14 }}>
            {t("save.sent").replace("{email}", email)}
          </div>
        ) : (
          <form onSubmit={handleSend} style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 10 }}>
            <input
              type="email"
              required
              autoFocus
              placeholder={t("save.emailPlaceholder")}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="misfit-email-input"
              style={{
                padding: "12px 14px",
                border: "1px solid #D6D6D0",
                fontSize: 14,
                borderRadius: 4,
                outline: "none",
                background: "#F0F0EB",
                color: "#0D0D0D",
                WebkitTextFillColor: "#0D0D0D",
                caretColor: "#0D0D0D",
              }}
            />

            <button
              type="submit"
              disabled={status === "sending"}
              style={{
                padding: "12px 14px", background: "#111", color: "#fff",
                border: 0, fontWeight: 600, cursor: "pointer", borderRadius: 4,
                opacity: status === "sending" ? 0.6 : 1,
              }}
            >
              {status === "sending" ? t("save.sending") : t("save.sendLink")}
            </button>
            {error && <div style={{ fontSize: 12, color: "#c33" }}>{error}</div>}
            <div style={{ fontSize: 11, color: "#888", marginTop: 4 }}>{t("save.note")}</div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
