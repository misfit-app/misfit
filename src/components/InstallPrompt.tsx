import { useEffect, useState, useCallback } from "react";
import { useT } from "@/lib/i18n";

const SEEN_KEY = "misfit_install_prompt_seen";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type Platform = "ios" | "android" | "desktop" | "other";

function detectPlatform(): Platform {
  if (typeof navigator === "undefined") return "other";
  const ua = navigator.userAgent || "";
  if (/iPad|iPhone|iPod/.test(ua)) return "ios";
  if (/Android/.test(ua)) return "android";
  if (/Win|Mac|Linux/.test(ua)) return "desktop";
  return "other";
}

function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  if (window.matchMedia?.("(display-mode: standalone)").matches) return true;
  // iOS
  return Boolean((window.navigator as unknown as { standalone?: boolean }).standalone);
}

export function hasSeenInstallPrompt(): boolean {
  if (typeof localStorage === "undefined") return true;
  try { return localStorage.getItem(SEEN_KEY) === "true"; } catch { return true; }
}

export function markInstallPromptSeen() {
  try { localStorage.setItem(SEEN_KEY, "true"); } catch { /* ignore */ }
}

/** Captures beforeinstallprompt; exposes whether native install is available. */
export function useInstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [standalone, setStandalone] = useState<boolean>(false);

  useEffect(() => {
    setStandalone(isStandalone());
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handler);
    const onInstalled = () => { setDeferred(null); setStandalone(true); };
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handler);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    if (!deferred) return "unavailable" as const;
    await deferred.prompt();
    const { outcome } = await deferred.userChoice;
    setDeferred(null);
    return outcome;
  }, [deferred]);

  return { canPromptNative: !!deferred, standalone, promptInstall, platform: detectPlatform() };
}

export function InstallPromptSheet({
  open,
  onClose,
  persistDismiss = true,
}: {
  open: boolean;
  onClose: () => void;
  /** When true (auto-trigger), dismissal sets the seen flag so it never reappears. */
  persistDismiss?: boolean;
}) {
  const t = useT();
  const { canPromptNative, promptInstall, platform } = useInstallPrompt();
  const [showInstructions, setShowInstructions] = useState(false);

  useEffect(() => {
    if (!open) setShowInstructions(false);
  }, [open]);

  if (!open) return null;

  const close = () => {
    if (persistDismiss) markInstallPromptSeen();
    onClose();
  };

  const handlePrimary = async () => {
    if (canPromptNative) {
      const outcome = await promptInstall();
      if (outcome === "accepted") markInstallPromptSeen();
      onClose();
      return;
    }
    // No native prompt — show platform-specific instructions inline.
    setShowInstructions(true);
  };

  const instructions = (() => {
    if (platform === "ios") return t("install.iosSteps", "Tap Share → Add to Home Screen");
    if (platform === "android") return t("install.androidSteps", "Tap Menu → Install App");
    return t("install.desktopSteps", "Use your browser menu → Install App");
  })();

  const primaryLabel = canPromptNative || showInstructions === false
    ? t("install.primary", "Add to Home Screen")
    : t("common.done", "Done");

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={close}
      style={{
        position: "fixed", inset: 0, zIndex: 2000,
        background: "rgba(0,0,0,0.45)",
        display: "flex", alignItems: "flex-end", justifyContent: "center",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "#fff",
          width: "100%",
          maxWidth: 480,
          borderTopLeftRadius: 16,
          borderTopRightRadius: 16,
          padding: "22px 20px 28px",
          boxShadow: "0 -8px 30px rgba(0,0,0,0.12)",
        }}
      >
        <div style={{
          width: 40, height: 4, borderRadius: 2, background: "#e5e5e5",
          margin: "0 auto 16px",
        }} />
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
          {t("install.title", "Keep Misfit on your home screen")}
        </h2>
        <p style={{ margin: "8px 0 0", fontSize: 14, color: "#555", lineHeight: 1.4 }}>
          {t("install.description", "Open Misfit like an app and access your wardrobe instantly.")}
        </p>

        {showInstructions && (
          <div style={{
            marginTop: 14, padding: "12px 14px", background: "#f6f6f6",
            borderRadius: 8, fontSize: 14, color: "#222",
          }}>
            {instructions}
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 20 }}>
          <button
            onClick={showInstructions ? close : handlePrimary}
            style={{
              background: "#111", color: "#fff", border: "none",
              padding: "12px 16px", fontWeight: 600, fontSize: 14,
              borderRadius: 4, cursor: "pointer",
            }}
          >
            {primaryLabel}
          </button>
          {!showInstructions && (
            <button
              onClick={close}
              style={{
                background: "transparent", color: "#666", border: "none",
                padding: "10px 16px", fontSize: 14, cursor: "pointer",
              }}
            >
              {t("install.later", "Maybe later")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
