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
