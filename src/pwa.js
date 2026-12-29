import { t } from "./i18n.js";

export function isStandaloneMode() {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    window.navigator?.standalone === true
  );
}

function isIosSafari() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
  return isIos && isSafari;
}

export function initPwa({ installBtn, getLang, onToast }) {
  let deferredPrompt = null;

  // Register Service Worker safely
  if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch((err) => {
        console.warn("Service worker kayıt hatası:", err);
      });
    });
  }

  if (!installBtn) return;

  function syncButtonVisibility() {
    if (isStandaloneMode()) {
      installBtn.hidden = true;
      return;
    }
    installBtn.hidden = !(deferredPrompt || isIosSafari());
  }

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e;
    syncButtonVisibility();
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    installBtn.hidden = true;
    onToast?.(t(getLang(), "pwa.installed"));
  });

  installBtn.addEventListener("click", async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      try {
        await deferredPrompt.userChoice;
      } catch {
        // Ignore cancelled prompt
      }
      deferredPrompt = null;
      syncButtonVisibility();
      return;
    }
    if (isIosSafari()) {
      onToast?.(t(getLang(), "pwa.iosHint"));
    }
  });

  syncButtonVisibility();
}
