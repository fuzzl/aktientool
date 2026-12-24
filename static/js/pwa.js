// App auf dem Handy: Service Worker anmelden, Installation anbieten, fehlende Verbindung anzeigen, Mitteilungen
import { toast } from "./toast.js";

let prompt = null; // Installationsdialog des Browsers (Chrome/Edge); Safari hat keinen

export const installed = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

// Was das „Mehr“-Sheet zeigt: null (schon installiert), Knopf oder Anleitung
export function installOption() {
  if (installed()) return null;
  if (prompt) return { button: true };
  return { hint: isIOS
    ? "In Safari unten auf „Teilen“ tippen, dann „Zum Home-Bildschirm“."
    : "Im Menü des Browsers (⋮) „App installieren“ oder „Zum Startbildschirm hinzufügen“ wählen." };
}

export async function install() {
  const p = prompt;
  prompt = null; // lässt sich nur einmal verwenden
  if (!p) return;
  await p.prompt();
  await p.userChoice;
  document.dispatchEvent(new CustomEvent("install-changed"));
}

// Chrome auf Android und die installierte App auf dem iPhone kennen nur Mitteilungen über den Service Worker;
// new Notification() löst dort einen Fehler aus.
export async function notify(title, body) {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg?.active) await reg.showNotification(title, { body, icon: "/static/icons/icon-192.png", tag: "alarme" });
    else new Notification(title, { body });
  } catch (e) { /* ohne Mitteilung */ }
}

export function initPwa() {
  // Installierte App: Der Browser soll Depot und Notizen bei Platzmangel nicht von selbst löschen
  if (installed()) navigator.storage?.persist?.().catch(() => {});
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    prompt = e;
    document.dispatchEvent(new CustomEvent("install-changed"));
  });
  window.addEventListener("appinstalled", () => {
    prompt = null;
    document.dispatchEvent(new CustomEvent("install-changed"));
  });

  const bar = document.createElement("div");
  bar.className = "offline-bar";
  bar.setAttribute("role", "status");
  document.querySelector(".topbar").append(bar);
  const paint = () => { bar.textContent = navigator.onLine ? "" : "Offline – Kurse und Kennzahlen brauchen eine Verbindung"; };
  window.addEventListener("online", paint);
  window.addEventListener("offline", paint);
  paint();

  if (!("serviceWorker" in navigator)) return; // z. B. ohne HTTPS im Heimnetz
  navigator.serviceWorker.register("/sw.js").catch(() => {});
  navigator.serviceWorker.addEventListener("message", (e) => {
    if (e.data?.goto) location.hash = e.data.goto;
    if (e.data?.updated) toast("Eine neue Version ist da.", { action: "Neu laden", onAction: () => location.reload(), ms: 20000 });
  });
}
