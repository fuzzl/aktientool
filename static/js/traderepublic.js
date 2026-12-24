// Transaktionsexport von Trade Republic (CSV) lesen: Käufe, Verkäufe und Dividenden werden Buchungen (verrechnet in
// buchungen.js), alles andere (Karte, Zinsen, Überweisungen) bleibt draußen und wird nirgends gespeichert.
// Das Format ist nicht amtlich beschrieben: englische Spaltennamen, Dezimalpunkt, in „symbol“ steht die ISIN.
import { parseNum } from "./format.js";

export const ISIN_RE = /^[A-Z]{2}[A-Z0-9]{9}\d$/;

const column = (head) => (name) => head.findIndex((h) => h.trim().toLowerCase() === name);

export function isTradeRepublic(header) {
  const col = column(header || []);
  return ["date", "type", "symbol", "shares", "price"].every((n) => col(n) >= 0) && (col("category") >= 0 || col("asset_class") >= 0);
}

// Dezimalpunkt wie in der Datei („1.234“ sind hier 1,234 Stück, keine 1234); mit Komma nach deutscher Schreibweise
function num(s) {
  const t = String(s ?? "").trim();
  if (!t) return null;
  const n = t.includes(",") ? parseNum(t) : Number(t);
  return Number.isFinite(n) ? n : null;
}

// Kryptowerte führt Yahoo als „BTC-EUR“; Trade Republic schreibt das Kürzel oder eine eigene Kennung (XF000BTC0017)
function cryptoTicker(symbol) {
  const m = symbol.match(/^XF000([A-Z]{3,5}?)0*\d+$/);
  const code = m ? m[1] : /^[A-Z]{2,6}$/.test(symbol) ? symbol : null;
  return code && `${code}-EUR`;
}

// Kennung einer Buchung: die von Trade Republic, sonst aus dem Inhalt gebildet (gleiche Zeile = gleiche Kennung)
function moveId(tid, parts, seen) {
  const own = tid.replace(/-/g, "").toLowerCase();
  if (/^[0-9a-f]{16,32}$/.test(own)) return own;
  const text = tid || parts.join("|");
  const n = tid ? 0 : seen.get(text) || 0; // zwei gleiche Zeilen ohne Kennung sind zwei Buchungen
  seen.set(text, n + 1);
  let out = "";
  for (let k = 0; k < 3; k++) {
    let h = 0x811c9dc5 ^ (k * 0x9e3779b9);
    for (const c of `${text}#${n}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
    out += (h >>> 0).toString(16).padStart(8, "0");
  }
  return out;
}

// → { moves: Buchungen (siehe buchungen.js), buys, sells, dividends, ignored, special: Namen mit Kapitalmaßnahmen, warnings: [Text] }
export function parseTradeRepublic(table) {
  const col = column(table[0]);
  const at = Object.fromEntries(["datetime", "date", "category", "type", "asset_class", "name", "symbol", "shares", "price", "amount", "fee", "tax", "currency", "transaction_id"]
    .map((n) => [n, col(n)]));
  const seen = new Set();
  const same = new Map();
  const warnings = [];
  const special = new Map(); // Kapitalmaßnahmen: ISIN -> Name
  const moves = [];
  let ignored = 0;
  table.slice(1).forEach((r, i) => {
    const get = (n) => (at[n] >= 0 ? (r[at[n]] || "").trim() : "");
    const tid = get("transaction_id");
    if (tid && seen.has(tid)) return; // überlappende Exporte aneinandergehängt
    if (tid) seen.add(tid);
    const type = get("type").toUpperCase();
    const category = get("category").toUpperCase();
    const isin = get("symbol").toUpperCase();
    const name = get("name") || isin;
    const shares = num(get("shares"));
    const amount = num(get("amount"));
    const currency = get("currency").toUpperCase();
    if (category === "CORPORATE_ACTION" || type === "SPLIT") {
      if (isin && shares) special.set(isin, name);
      return;
    }
    const rawDate = (get("date") || get("datetime")).slice(0, 10);
    const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : null;
    const asset = get("asset_class").toUpperCase();
    const base = () => ({ id: moveId(tid, r, same), isin, symbol: (asset === "CRYPTO" && cryptoTicker(isin)) || null, name, date, when: get("datetime") || date || "",
      fee: num(get("fee")) || 0, tax: num(get("tax")) || 0 });
    if (type === "DIVIDEND" && isin && amount != null && (!currency || currency === "EUR")) {
      moves.push({ ...base(), kind: "div", gross: amount, shares: shares || null });
      return;
    }
    const trade = type === "BUY" || type === "SELL";
    if (!trade && category !== "DELIVERY") { ignored++; return; }
    if (asset === "BOND" || asset === "PRIVATE_FUND") { // Nennwert statt Stück bzw. kein Börsenkurs
      warnings.push(`${name}: ${asset === "BOND" ? "Anleihen" : "Private Märkte"} werden nicht übernommen`);
      return;
    }
    const line = `Zeile ${i + 2} (${name})`;
    if (!isin || !shares) { warnings.push(`${line}: ISIN oder Stückzahl fehlt`); return; }
    const out = type === "SELL" || shares < 0;
    const price = num(get("price")) || (amount ? Math.abs(amount / shares) : null);
    if (!out && !(price > 0)) { warnings.push(`${line}: ohne Kaufkurs, bitte von Hand erfassen`); return; }
    if (currency && currency !== "EUR") {
      warnings.push(`${line}: Kurs in ${currency} statt Euro, ${out ? "der Verkauf zählt ohne Gewinn" : "bitte von Hand erfassen"}`);
      if (!out) return;
    }
    const eur = !currency || currency === "EUR";
    moves.push({ ...base(), kind: !out ? "buy" : trade ? "sell" : "out", shares: Math.abs(shares), price: eur && price > 0 ? price : null });
  });
  const count = (...kinds) => moves.filter((m) => kinds.includes(m.kind)).length;
  return { moves, buys: count("buy"), sells: count("sell", "out"), dividends: count("div"), ignored, special, warnings: [...new Set(warnings)] };
}

// Hinweise, die erst nach dem Verrechnen feststehen
export function moveWarnings({ special }, { moves, depot, short }) {
  const open = new Set(moves.filter((m) => depot.some((l) => l.id === m.id && !m.fix)).map((m) => m.isin));
  return [...short.map((n) => `${n}: mehr verkauft als gekauft (Export unvollständig oder Aktiensplit?), bitte prüfen`),
    ...[...special].filter(([isin]) => open.has(isin)).map(([, n]) => `${n}: Kapitalmaßnahme (z. B. Aktiensplit) nicht berücksichtigt, bitte Stückzahl prüfen`)];
}
