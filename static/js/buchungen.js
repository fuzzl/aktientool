// Buchungen aus dem Trade-Republic-Export: aus Käufen und Verkäufen die offenen Käufe, realisierten Gewinne und die
// Haltezeiten für die Wertkurve ableiten (FIFO). Reine Rechnung, ohne Anzeige und ohne Speicher.
//
// Buchung: {id, kind: "buy" | "sell" | "out" | "div", isin, symbol (null: kein Kurs bei Yahoo), name, date, when,
//           shares, price, gross (nur div), fee, tax, note?, fix?}
// fix: Korrekturen von Hand am noch offenen Rest eines Kaufs, [{at, factor, price}]; factor 0 = gelöscht. Sie gelten ab
// ihrem Zeitpunkt, damit spätere Verkäufe (z. B. nach einem Aktiensplit) mit den berichtigten Stückzahlen rechnen.
const EPS = 1e-6;
const ORDER = { buy: 0, sell: 1, out: 1, fix: 2 };
const round = (x) => Math.round(x * 1e10) / 1e10;

export const NOTE = "Trade Republic";

// → { lots: offene Käufe, sales: Verkäufe mit Gewinn, dividends, spans: Haltezeiten [{symbol, shares, cost, date, to, proceeds}],
//     short: Namen, von denen mehr verkauft als gekauft wurde }
export function replay(moves) {
  const events = moves.flatMap((m, i) => (m.kind === "div" ? [] : [{ m, i, kind: m.kind, when: m.when || m.date || "" },
    ...(m.fix || []).map((f) => ({ m, i, kind: "fix", fix: f, when: f.at }))]));
  events.sort((a, b) => a.when.localeCompare(b.when) || ORDER[a.kind] - ORDER[b.kind] || a.i - b.i);
  const open = new Map();
  const sales = [];
  const spans = [];
  const short = new Set();
  for (const { m, kind, fix } of events) {
    const key = m.isin || m.symbol;
    if (!open.has(key)) open.set(key, []);
    const lots = open.get(key);
    if (kind === "buy") {
      lots.push({ id: m.id, isin: m.isin, symbol: m.symbol, name: m.name, shares: m.shares, price: m.price, date: m.date, note: m.note ?? NOTE });
      continue;
    }
    if (kind === "fix") {
      const i = lots.findIndex((l) => l.id === m.id);
      if (i < 0) continue;
      lots[i].shares = round(lots[i].shares * fix.factor);
      if (fix.price > 0) lots[i].price = fix.price;
      if (lots[i].shares <= EPS) lots.splice(i, 1);
      continue;
    }
    let rest = m.shares;
    let cost = 0;
    while (rest > EPS && lots.length) {
      const l = lots[0];
      const used = Math.min(rest, l.shares);
      cost += used * l.price;
      spans.push({ symbol: l.symbol, name: l.name, shares: used, price: l.price, cost: used * l.price, date: l.date, to: m.date,
        proceeds: kind === "sell" && m.price > 0 ? used * m.price : null });
      l.shares = round(l.shares - used);
      rest -= used;
      if (l.shares <= EPS) lots.shift();
    }
    if (rest > EPS) short.add(m.name);
    const covered = m.shares - Math.max(rest, 0);
    if (kind === "sell" && covered > EPS && m.price > 0) {
      const proceeds = covered * m.price;
      sales.push({ id: m.id, isin: m.isin, symbol: m.symbol, name: m.name, date: m.date, shares: covered, proceeds, cost, gain: proceeds - cost });
    }
  }
  const lots = [...open.values()].flat();
  for (const l of lots) spans.push({ symbol: l.symbol, name: l.name, shares: l.shares, price: l.price, cost: l.shares * l.price, date: l.date, to: null, proceeds: null });
  const dividends = moves.filter((m) => m.kind === "div").map((m) => ({ id: m.id, isin: m.isin, symbol: m.symbol, name: m.name, date: m.date,
    gross: m.gross, net: m.gross + (m.tax || 0) + (m.fee || 0) }));
  return { lots, sales, dividends, spans, short: [...short] };
}

// Summen über alles, was gebucht ist. Gebühren und Steuern (negativ) nur aus Käufen und Verkäufen, bei Dividenden sind sie schon ab.
export function totals(moves) {
  const { sales, dividends } = replay(moves);
  const add = (list, get) => list.reduce((s, x) => s + (get(x) || 0), 0);
  const trades = moves.filter((m) => m.kind !== "div");
  return { realized: add(sales, (s) => s.gain), dividends: add(dividends, (d) => d.net), costs: add(trades, (m) => (m.fee || 0) + (m.tax || 0)) };
}

const near = (a, b) => Math.abs(a - b) < 1e-6;

// Neuen Export einarbeiten, ohne etwas zu speichern. ledger: bisherige Buchungen, depot: alle Käufe im Depot, fresh: gelesene
// Buchungen. Käufe aus dem Export gehen in der Buchungsliste auf (auch solche aus früheren Importen ohne Buchungsliste);
// alles andere im Depot bleibt, wie es ist.
export function plan(ledger, depot, fresh, at = new Date().toISOString()) {
  const known = new Map(ledger.map((m) => [m.id, m]));
  const added = [];
  for (const m of fresh) {
    const old = known.get(m.id);
    if (!old) { added.push({ ...m }); known.set(m.id, m); } else if (!old.symbol && m.symbol) known.set(m.id, { ...old, symbol: m.symbol });
  }
  const moves = [...ledger.map((m) => known.get(m.id)), ...added];
  let manual = depot.filter((l) => !ledger.some((m) => m.id === l.id));
  const take = (test) => {
    const i = manual.findIndex(test);
    return i < 0 ? null : manual.splice(i, 1)[0];
  };
  const buys = added.filter((m) => m.kind === "buy" && m.symbol);
  const fixes = [];
  const pending = [];
  for (const m of buys) {
    const l = take((x) => x.symbol === m.symbol && (x.date || "") === (m.date || "") && near(x.price, m.price));
    if (!l) { pending.push(m); continue; }
    if (l.note && l.note !== NOTE) m.note = l.note;
    if (l.shares > m.shares + EPS) fixes.push([m, l]);
  }
  // früher importiert und danach von Hand berichtigt (z. B. Aktiensplit): die berichtigten Zahlen gelten weiter
  for (const m of pending) {
    const l = take((x) => x.note === NOTE && x.symbol === m.symbol && x.date && x.date === m.date);
    if (l) fixes.push([m, l]);
  }
  if (fixes.length) {
    const rest = new Map(replay(moves).lots.map((l) => [l.id, l.shares]));
    for (const [m, l] of fixes) if (rest.get(m.id) > EPS) m.fix = [{ at, factor: l.shares / rest.get(m.id), price: l.price }];
  }
  const count = (kind) => added.filter((m) => m.kind === kind).length;
  return {
    moves, depot: [...manual, ...openLots(moves)], short: replay(moves).short,
    stats: { buys: count("buy"), sells: count("sell") + count("out"), dividends: count("div"), known: fresh.length - added.length,
      corrected: fixes.length, kept: manual.filter((l) => l.note === NOTE).length },
  };
}

// offene Käufe in der Form, in der das Depot sie speichert
export const openLots = (moves) => replay(moves).lots.filter((l) => l.symbol)
  .map(({ id, symbol, shares, price, date, note }) => ({ id, symbol, shares, price, currency: "EUR", date, note }));
