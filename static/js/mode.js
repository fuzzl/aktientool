// Ansicht „Basis“ oder „Profi“: Basis zeigt überall nur die wichtigsten Kennzahlen und Funktionen, Profi alles.
// Die Wahl bleibt im Browser gespeichert. Während einer Tutorial-Tour gilt immer die Profi-Ansicht, weil die Tour
// alle Bereiche zeigt. Bei jedem Wechsel löst das Modul „mode-changed“ aus; app.js baut die Seite dann neu auf.
//
// Dazu „schlank“ (html[data-lean]): auf dem Handy (bis 640 px) nur das Nötigste, Rest hinter Knöpfen und Tabs. Die Seiten
// enthalten immer beides; was zu sehen ist, entscheidet allein app.css (.lean-only, .lean-hide …). Während einer Tour gilt
// die volle Ansicht, weil die Touren auf ausgeblendete Bereiche zeigen.
const KEY = "viewMode";
const TABLE_KEY = "handyTabelle"; // Depot und Watchlist auf dem Handy als volle Tabelle
const PHONE = window.matchMedia("(max-width: 640px)");

function read() {
  // ohne eigene Wahl: auf dem Handy Basis, sonst Profi (ebenso im Kopf von index.html)
  const start = PHONE.matches ? "basic" : "advanced";
  try { const v = localStorage.getItem(KEY); return v === "basic" || v === "advanced" ? v : start; } catch (e) { return start; }
}

let chosen = read();
let tour = false;

export const viewMode = () => chosen;
export const tourRunning = () => tour;
export const tourOverride = () => tour && chosen === "basic";
export const isBasic = () => chosen === "basic" && !tour;
export const isLean = () => PHONE.matches && !tour;

const root = document.documentElement;
const paintLean = () => root.toggleAttribute("data-lean", isLean());
PHONE.addEventListener("change", paintLean);
paintLean();
try { root.toggleAttribute("data-lean-table", localStorage.getItem(TABLE_KEY) === "1"); } catch (e) { /* nur Komfort */ }
document.addEventListener("click", (e) => {
  if (!e.target.closest("[data-lean-table-toggle]")) return;
  const on = root.toggleAttribute("data-lean-table");
  try { localStorage.setItem(TABLE_KEY, on ? "1" : "0"); } catch (err) { /* nur Komfort */ }
});

// Handy: Geldbeträge und Stückzahlen auf Knopfdruck verbergen (amt() in rows.js, Auge im Depot und auf der Startseite)
const HIDE_KEY = "betraegeVerborgen";
export const amountsHidden = () => isLean() && root.hasAttribute("data-hide-amounts");
const paintEyes = () => document.querySelectorAll("[data-hide-toggle]").forEach((b) => b.setAttribute("aria-pressed", String(root.hasAttribute("data-hide-amounts"))));
try { root.toggleAttribute("data-hide-amounts", localStorage.getItem(HIDE_KEY) === "1"); } catch (e) { /* nur Komfort */ }
document.addEventListener("click", (e) => {
  if (!e.target.closest("[data-hide-toggle]")) return;
  const on = root.toggleAttribute("data-hide-amounts");
  try { localStorage.setItem(HIDE_KEY, on ? "1" : "0"); } catch (err) { /* nur Komfort */ }
  paintEyes();
  document.dispatchEvent(new CustomEvent("amounts-changed"));
});
export const eyeButton = () => `<button type="button" class="eye-btn lean-only" data-hide-toggle aria-label="Beträge verbergen" aria-pressed="${root.hasAttribute("data-hide-amounts")}">
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path class="slash" d="M4 4l16 16"/></svg></button>`;

function apply(wasBasic) {
  root.dataset.mode = isBasic() ? "basic" : "advanced";
  paintLean();
  document.dispatchEvent(new CustomEvent("mode-changed", { detail: { rerender: wasBasic !== isBasic() } }));
}

export function setViewMode(mode) {
  if (mode === chosen) return;
  const was = isBasic();
  chosen = mode;
  try { localStorage.setItem(KEY, mode); } catch (e) { /* ohne Speicher gilt die Wahl nur bis zum Neuladen */ }
  apply(was);
}

export function setTourOverride(on) {
  if (on === tour) return;
  const was = isBasic();
  tour = on;
  apply(was);
}
