// Schlanke Handy-Ansicht: eine Aktie als einfache, ganz antippbare Zeile (Start, Depot, Watchlist)
import * as F from "./format.js";

const esc = F.escapeHtml;

// Gesamt-Score (0–100) als kleiner Punktestand; Farben wie bei den Score-Kästchen der Tabellen
export const scorePill = (v) => (F.isNum(v)
  ? `<span class="chip ${v >= 75 ? "hi" : v >= 60 ? "mid" : ""}" title="Gesamt-Score (0–100)">${F.int(v)}</span>` : "");

// value: rechts oben, change: Veränderung als Anteil (0,01 = 1 %), score: optional
export function stockRow({ symbol, name, sub = "", value = "–", change = null, score = null }) {
  return `<a class="srow" href="#/aktie/${encodeURIComponent(symbol)}">
    <span class="srow-main"><b>${esc(name || symbol)}</b><small>${esc(sub || symbol)}</small></span>
    ${scorePill(score)}
    <span class="srow-val"><b>${value}</b><small class="${F.isNum(change) ? (change >= 0 ? "good" : "bad") : ""}">${F.isNum(change) ? F.signedPct(change, 1) : "–"}</small></span></a>`;
}

// Umschalter unter den Zeilen: volle Tabelle mit allen Kennzahlen (die Wahl merkt sich mode.js)
export const tableToggle = () => '<button type="button" class="linklike lean-only lean-toggle" data-lean-table-toggle></button>';
