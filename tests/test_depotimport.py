"""Depot-Import: Transaktionsexport von Trade Republic (JavaScript, über Node) und ISIN → Ticker. Ohne Netzwerk."""

import json
import shutil
import subprocess

import pytest

from aktientool import config, server, world
from aktientool.sources import yahoo

HEAD = ('"datetime","date","account_type","category","type","asset_class","name","symbol","shares","price","amount","fee","tax","currency",'
        '"original_amount","original_currency","fx_rate","description","transaction_id","counterparty_name","counterparty_iban","payment_reference","mcc_code"')


def _row(when, category, kind, asset="", name="", isin="", shares="", price="", amount="", currency="EUR", tid="", fee="", tax=""):
    cells = [f"{when}T10:00:00.123Z", when, "DEFAULT", category, kind, asset, name, isin, shares, price, amount, fee, tax, currency,
             "", "", "", "Text, mit Komma", tid, "", "", "", ""]
    return ",".join(f'"{c}"' for c in cells)


def _parse(*rows, depot="[]", then="null"):
    """Liest die Zeilen und arbeitet sie in ein leeres Depot ein; `then`: JavaScript-Ausdruck mit p (Plan), b (Modul) und read(Zeilen)."""
    if not shutil.which("node"):
        pytest.skip("Node fehlt")
    js = config.STATIC_DIR / "js"
    code = f"""
      const {{ parseCsv }} = await import({json.dumps((js / 'csv.js').as_uri())});
      const t = await import({json.dumps((js / 'traderepublic.js').as_uri())});
      const b = await import({json.dumps((js / 'buchungen.js').as_uri())});
      const HEAD = {json.dumps(HEAD)};
      const read = (lines) => {{
        const table = parseCsv([HEAD, ...lines].join("\\n"));
        const r = t.parseTradeRepublic(table);
        for (const m of r.moves) m.symbol ??= m.isin; // Übersetzung in Ticker macht sonst der Server
        return [t.isTradeRepublic(table[0]), r];
      }};
      const [ok, r] = read({json.dumps(rows)});
      const p = b.plan([], {depot}, r.moves, "2026-06-01T00:00:00Z");
      console.log(JSON.stringify([ok, {{ ...r, ...p, lots: b.replay(p.moves).lots, sales: b.replay(p.moves).sales,
        totals: b.totals(p.moves), warnings: [...r.warnings, ...t.moveWarnings(r, p)], then: {then} }}]));"""
    out = subprocess.run(["node", "--experimental-default-type=module", "--input-type=module", "-e", code], capture_output=True, text=True, timeout=30)
    assert out.returncode == 0, out.stderr
    ok, res = json.loads(out.stdout)
    assert ok
    return res


ETF = ("FUND", "Welt-ETF", "IE00B4L5Y983")


def test_sells_reduce_oldest_buys_and_cash_rows_are_skipped():
    res = _parse(
        _row("2026-05-02", "TRADING", "SELL", *ETF, "-1.5000000000", "110.00", "165.00", tid="c"),  # Reihenfolge der Datei egal
        _row("2026-04-01", "TRADING", "BUY", *ETF, "1.0000000000", "97.4200000000", "-97.42", tid="a"),
        _row("2026-04-15", "TRADING", "BUY", *ETF, "1.2340000000", "100.0000000000", "-123.40", tid="b"),
        _row("2026-04-15", "TRADING", "BUY", *ETF, "1.2340000000", "100.0000000000", "-123.40", tid="b"),  # doppelt
        _row("2026-04-20", "CASH", "CARD_TRANSACTION", name="Café", amount="-4.500000", tid="d"),
        _row("2026-04-21", "CASH", "DIVIDEND", "STOCK", "Allianz", "DE0008404005", "3.0", amount="40.0", tid="e"))
    assert [(x["symbol"], x["shares"], x["price"], x["date"]) for x in res["lots"]] == [("IE00B4L5Y983", 0.734, 100, "2026-04-15")]
    assert (res["buys"], res["sells"], res["ignored"], res["warnings"]) == (2, 1, 1, [])
    assert res["sales"][0]["gain"] == pytest.approx(165 - 97.42 - 50)
    assert res["totals"]["dividends"] == 40 and res["totals"]["realized"] == pytest.approx(17.58)


BUY = _row("2026-04-01", "TRADING", "BUY", *ETF, "10", "100", "-1000", tid="a", fee="-1")
SELL = _row("2026-05-01", "TRADING", "SELL", *ETF, "-4", "120", "480", tid="b", fee="-1", tax="-5")
DIV = _row("2026-05-02", "CASH", "DIVIDEND", "FUND", "Welt-ETF", "IE00B4L5Y983", "6", "", "12.0", tid="c", tax="-2")


def test_second_export_adds_only_new_rows_and_sells_reduce_the_depot():
    res = _parse(BUY, then=f"b.plan(p.moves, p.depot, read({json.dumps([BUY, SELL, DIV])})[1].moves)")
    assert [x["shares"] for x in res["depot"]] == [10]
    again = res["then"]
    assert [x["shares"] for x in again["depot"]] == [6]
    assert again["stats"] == {"buys": 0, "sells": 1, "dividends": 1, "known": 1, "corrected": 0, "kept": 0}
    assert _parse(BUY, SELL, DIV)["totals"] == {"realized": 80, "dividends": 10, "costs": -7}


def test_everything_sold_leaves_the_depot():
    res = _parse(BUY, _row("2026-05-01", "TRADING", "SELL", *ETF, "-10", "120", "1200", tid="b"))
    assert res["depot"] == [] and res["totals"]["realized"] == 200


def test_earlier_import_without_ledger_is_taken_over_manual_lots_stay():
    old = [{"id": "aaaaaa", "symbol": ETF[2], "shares": 10, "price": 100, "currency": "EUR", "date": "2026-04-01", "note": "Trade Republic"},
           {"id": "bbbbbb", "symbol": ETF[2], "shares": 3, "price": 90, "currency": "EUR", "date": "2025-01-01", "note": "andere Bank"},
           {"id": "cccccc", "symbol": "SAP.DE", "shares": 1, "price": 90, "currency": "EUR", "date": "2024-01-01", "note": "Trade Republic"}]
    res = _parse(BUY, SELL, depot=json.dumps(old))
    assert sorted((x["symbol"], x["shares"]) for x in res["depot"]) == [("IE00B4L5Y983", 3), ("IE00B4L5Y983", 6), ("SAP.DE", 1)]
    assert res["stats"]["kept"] == 1
    # nach einem Split 10:1 von Hand berichtigt: gilt weiter, auch für spätere Verkäufe
    split = [{**old[0], "shares": 100, "price": 10}]
    later = json.dumps([_row("2026-07-01", "TRADING", "SELL", *ETF, "-25", "11", "275", tid="z")])
    res = _parse(BUY, depot=json.dumps(split), then=f"b.plan(p.moves, p.depot, read({later})[1].moves)")
    assert [(x["shares"], x["price"]) for x in res["depot"]] == [(100, 10)]
    assert [(x["shares"], x["price"]) for x in res["then"]["depot"]] == [(75, 10)]


def test_special_cases_are_named():
    res = _parse(
        _row("2026-04-01", "TRADING", "BUY", "CRYPTO", "Bitcoin", "XF000BTC0017", "0.01", "60000", tid="1"),
        _row("2026-04-01", "TRADING", "BUY", "CRYPTO", "Ethereum", "ETH", "0.5", "2000", tid="2"),
        _row("2026-04-02", "TRADING", "BUY", "BOND", "Juni 2028", "XS0000000001", "100", "0.99", tid="3"),
        _row("2026-04-03", "TRADING", "SELL", "STOCK", "SAP", "DE0007164600", "-2", "180", tid="4"),
        _row("2026-04-04", "TRADING", "BUY", "STOCK", "NVIDIA", "US67066G1040", "1", "900", tid="5"),
        _row("2026-04-05", "CORPORATE_ACTION", "STOCK_SPLIT", "STOCK", "NVIDIA", "US67066G1040", "9", currency="", tid="6"))
    assert [x["symbol"] for x in res["lots"]] == ["BTC-EUR", "ETH-EUR", "US67066G1040"]
    assert len(res["warnings"]) == 3
    assert "Anleihen" in res["warnings"][0] and "SAP" in res["warnings"][1] and "NVIDIA" in res["warnings"][2]


def test_by_isin_prefers_xetra(monkeypatch):
    class Search:
        def __init__(self, *a, **k):
            self.quotes = [{"symbol": "IWDA.L", "quoteType": "ETF", "exchange": "LSE"}, {"symbol": "X", "quoteType": "FUTURE"},
                           {"symbol": "EUNL.DE", "quoteType": "ETF", "exchange": "GER", "longname": "iShares"}]
    monkeypatch.setattr(yahoo.yf, "Search", Search)
    assert yahoo.by_isin("IE00B4L5Y983") == {"symbol": "EUNL.DE", "name": "iShares"}


def test_api_isins(monkeypatch):
    monkeypatch.setattr(world, "symbol_for_isin", lambda i: "MSFT" if i == "US5949181045" else None)

    def by_isin(isin):
        if isin.startswith("LU"):
            raise OSError("gedrosselt")
        return {"symbol": "EUNL.DE", "name": "x"} if isin == "IE00B0000004" else None
    monkeypatch.setattr(yahoo, "by_isin", by_isin)
    c = server.app.test_client()
    res = c.get("/api/isins?i=US5949181045,IE00B4L5Y983,IE00B0000004,LU0000000001,DE0000000001").get_json()
    assert res == {"gefunden": {"US5949181045": "MSFT", "IE00B4L5Y983": "EUNL.DE", "IE00B0000004": "EUNL.DE"}, "fehler": ["LU0000000001"]}
    assert c.get("/api/isins?i=quatsch").status_code == 400
