// Transaktionsexport von Trade Republic (CSV) lesen: Käufe übernehmen, Verkäufe von den ältesten Käufen abziehen (FIFO),
// alles ohne Bezug zu Stückzahlen (Karte, Zinsen, Dividenden, Überweisungen) überspringen.
// Das Format ist nicht amtlich beschrieben: englische Spaltennamen, Dezimalpunkt, in „symbol“ steht die ISIN.
import { parseNum } from "./format.js";

export const ISIN_RE = /^[A-Z]{2}[A-Z0-9]{9}\d$/;
const EPS = 1e-6;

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

const round = (x) => Math.round(x * 1e10) / 1e10;

// Kryptowerte führt Yahoo als „BTC-EUR“; Trade Republic schreibt das Kürzel oder eine eigene Kennung (XF000BTC0017)
function cryptoTicker(symbol) {
  const m = symbol.match(/^XF000([A-Z]{3,5}?)0*\d+$/);
  const code = m ? m[1] : /^[A-Z]{2,6}$/.test(symbol) ? symbol : null;
  return code && `${code}-EUR`;
}

// → { lots: [{symbol, name, shares, price, date, note}], buys, sells, ignored, warnings: [Text] }
export function parseTradeRepublic(table) {
  const col = column(table[0]);
  const at = Object.fromEntries(["datetime", "date", "category", "type", "asset_class", "name", "symbol", "shares", "price", "amount", "currency", "transaction_id"]
    .map((n) => [n, col(n)]));
  const seen = new Set();
  const warnings = [];
  const special = new Map(); // Kapitalmaßnahmen: ISIN -> Name
  let ignored = 0;
  const moves = [];
  table.slice(1).forEach((r, i) => {
    const get = (n) => (at[n] >= 0 ? (r[at[n]] || "").trim() : "");
    const id = get("transaction_id");
    if (id && seen.has(id)) return; // überlappende Exporte aneinandergehängt
    if (id) seen.add(id);
    const type = get("type").toUpperCase();
    const category = get("category").toUpperCase();
    const isin = get("symbol").toUpperCase();
    const name = get("name") || isin;
    const shares = num(get("shares"));
    const amount = num(get("amount"));
    if (category === "CORPORATE_ACTION" || type === "SPLIT") {
      if (isin && shares) special.set(isin, name);
      return;
    }
    const trade = type === "BUY" || type === "SELL";
    if (!trade && category !== "DELIVERY") { ignored++; return; }
    const asset = get("asset_class").toUpperCase();
    if (asset === "BOND" || asset === "PRIVATE_FUND") { // Nennwert statt Stück bzw. kein Börsenkurs
      warnings.push(`${name}: ${asset === "BOND" ? "Anleihen" : "Private Märkte"} werden nicht übernommen`);
      return;
    }
    const line = `Zeile ${i + 2} (${name})`;
    if (!isin || !shares) { warnings.push(`${line}: ISIN oder Stückzahl fehlt`); return; }
    const out = type === "SELL" || shares < 0;
    const price = num(get("price")) || (amount ? Math.abs(amount / shares) : null);
    const currency = get("currency").toUpperCase();
    if (!out && !(price > 0)) { warnings.push(`${line}: ohne Kaufkurs, bitte von Hand erfassen`); return; }
    if (!out && currency && currency !== "EUR") { warnings.push(`${line}: Kurs in ${currency} statt Euro, bitte von Hand erfassen`); return; }
    const date = (get("date") || get("datetime")).slice(0, 10);
    moves.push({ isin, name, out, shares: Math.abs(shares), price, date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
      when: get("datetime") || date, crypto: asset === "CRYPTO", i });
  });
  // älteste zuerst; im selben Augenblick Käufe vor Verkäufen
  moves.sort((a, b) => a.when.localeCompare(b.when) || a.out - b.out || a.i - b.i);
  const open = new Map();
  const missing = new Map();
  let buys = 0;
  let sells = 0;
  for (const m of moves) {
    if (!open.has(m.isin)) open.set(m.isin, []);
    const lots = open.get(m.isin);
    if (!m.out) {
      buys++;
      lots.push({ symbol: (m.crypto && cryptoTicker(m.isin)) || m.isin, name: m.name, shares: m.shares, price: m.price, date: m.date, note: "Trade Republic" });
      continue;
    }
    sells++;
    let rest = m.shares;
    while (rest > EPS && lots.length) {
      const used = Math.min(rest, lots[0].shares);
      lots[0].shares = round(lots[0].shares - used);
      rest -= used;
      if (lots[0].shares <= EPS) lots.shift();
    }
    if (rest > EPS) missing.set(m.isin, m.name);
  }
  for (const name of missing.values()) warnings.push(`${name}: mehr verkauft als gekauft (Export unvollständig oder Aktiensplit?), bitte prüfen`);
  for (const [isin, name] of special) {
    if (name && open.get(isin)?.length) warnings.push(`${name}: Kapitalmaßnahme (z. B. Aktiensplit) nicht berücksichtigt, bitte Stückzahl prüfen`);
  }
  return { lots: [...open.values()].flat(), buys, sells, ignored, warnings: [...new Set(warnings)] };
}
