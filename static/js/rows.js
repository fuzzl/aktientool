// Schlanke Handy-Ansicht: eine Aktie als einfache, ganz antippbare Zeile (Start, Depot, Watchlist)
import * as F from "./format.js";

const esc = F.escapeHtml;

// Gesamt-Score (0–100) als kleiner Punktestand; Farben wie bei den Score-Kästchen der Tabellen
export const scorePill = (v) => (F.isNum(v)
  ? `<span class="chip ${v >= 75 ? "hi" : v >= 60 ? "mid" : ""}" title="Gesamt-Score (0–100)">${F.int(v)}</span>` : "");

// Betrag oder Stückzahl, die sich mit dem Auge verbergen lässt (siehe mode.js); html ist schon maskiert
export const amt = (html) => `<span class="amt"><span>${html}</span></span>`;

// Farbiger Kreis mit Anfangsbuchstaben statt Firmenlogo: Logos kämen von einem fremden Dienst, der dann sähe, welche
// Aktien jemand hat. Die Farbe hängt am Ticker; im Depot gilt die Farbe aus dem Ring.
const FILLER = /^(the|die|der|inc|corp|corporation|company|co|plc|ag|se|sa|nv|kgaa|ltd|group|holdings?|limited|i|ii|n|v|a|s)$/i;
export function avatar(symbol, name, color = "") {
  const words = String(name || symbol).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const main = words.filter((w) => !FILLER.test(w));
  const w = main.length ? main : words.length ? words : ["?"];
  const text = w.length > 1 ? w[0][0] + w[1][0] : w[0].slice(0, 2);
  let h = 0;
  for (const c of symbol) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `<span class="avatar" style="--c:${color || `var(--series-${(h % 7) + 1})`}" aria-hidden="true">${esc(text.toUpperCase())}</span>`;
}

// Veränderung farbig hinterlegt; das Vorzeichen steht immer dabei
export const changePill = (v, text = F.signedPct(v, 1)) => `<span class="pct-pill ${F.isNum(v) && Math.abs(v) >= 0.0005 ? (v > 0 ? "good" : "bad") : ""}">${F.isNum(v) ? text : "–"}</span>`;

// value: rechts oben, change: Veränderung als Anteil (0,01 = 1 %), score: optional, share: Anteil am Depot als Balken; color färbt Balken und Kreis
export function stockRow({ symbol, name, sub = "", subHtml = "", value = "–", change = null, score = null, share = null, color = "" }) {
  return `<a class="srow" href="#/aktie/${encodeURIComponent(symbol)}">
    ${avatar(symbol, name, color)}
    <span class="srow-main"><b>${esc(name || symbol)}</b><small>${subHtml || esc(sub || symbol)}</small>${F.isNum(share)
      ? `<i class="share-bar" style="--w:${(share * 100).toFixed(1)}%;--c:${color}"></i>` : ""}</span>
    ${scorePill(score)}
    <span class="srow-val"><b>${value}</b>${changePill(change)}</span></a>`;
}

// Umschalter unter den Zeilen: volle Tabelle mit allen Kennzahlen (die Wahl merkt sich mode.js)
export const tableToggle = () => '<button type="button" class="linklike lean-only lean-toggle" data-lean-table-toggle></button>';
