// Zuletzt geladene Kurse, Verläufe und Zeilen der Weltauswahl, damit die Handy-Ansicht sofort etwas zeigt, während die neuen
// laden. Liegt nur in diesem Browser. Wer gemerkte Kurse zeigt, muss den Zeitpunkt dazuschreiben (standLine).
import * as F from "./format.js";

const PREFIX = "gemerkt."; // je Art: {Ticker: [Zeitpunkt, Daten]}
const KINDS = ["kurse", "welt", "verlauf"];
const MAX_AGE = 7 * 86400000;
const MAX = 150;

const read = (kind) => { try { return JSON.parse(localStorage.getItem(PREFIX + kind)) || {}; } catch (e) { return {}; } };

export function remember(kind, bySymbol) {
  const now = Date.now();
  const all = { ...read(kind), ...Object.fromEntries(Object.entries(bySymbol).map(([s, d]) => [s, [now, d]])) };
  const keep = Object.entries(all).filter(([, [t]]) => now - t < MAX_AGE).sort((a, b) => b[1][0] - a[1][0]).slice(0, MAX);
  try { localStorage.setItem(PREFIX + kind, JSON.stringify(Object.fromEntries(keep))); } catch (e) { /* nur Komfort */ }
}

// {data: {Ticker: Daten}, at: Zeitpunkt des ältesten, missing: Ticker ohne gemerkte Daten}
export function recall(kind, symbols) {
  const all = read(kind);
  const now = Date.now();
  const hits = symbols.filter((s) => all[s] && now - all[s][0] < MAX_AGE);
  return { data: Object.fromEntries(hits.map((s) => [s, all[s][1]])), at: hits.length ? Math.min(...hits.map((s) => all[s][0])) : null,
    missing: symbols.filter((s) => !hits.includes(s)) };
}

document.addEventListener("store-changed", (e) => {
  if (e.detail.name === "*") for (const k of KINDS) try { localStorage.removeItem(PREFIX + k); } catch (err) { /* nichts gespeichert */ }
});

const day = (ms) => new Date(ms).toLocaleDateString("sv-SE");
export const isToday = (ms) => ms != null && day(ms) === day(Date.now());

// stand: {at, state: "busy" | "ok" | "failed"}
// everywhere: auch am Laptop zeigen
export function standLine(stand, everywhere = false) {
  if (!stand?.at) return "";
  const time = new Date(stand.at).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  return `<p class="stand ${everywhere ? "" : "lean-only"}" role="status">${stand.state === "busy" ? '<span class="spinner inline"></span>' : ""}Stand ${isToday(stand.at) ? "" : `${F.date(day(stand.at)).slice(0, 6)}, `}${time}${
    { busy: ", wird aktualisiert …", failed: ", neue Kurse gerade nicht erreichbar" }[stand.state] || ""}</p>`;
}
