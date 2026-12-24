"""Depot-Import: Transaktionsexport von Trade Republic (JavaScript, über Node) und ISIN → Ticker. Ohne Netzwerk."""

import json
import shutil
import subprocess

import pytest

from aktientool import config, server, world
from aktientool.sources import yahoo

HEAD = ('"datetime","date","account_type","category","type","asset_class","name","symbol","shares","price","amount","fee","tax","currency",'
        '"original_amount","original_currency","fx_rate","description","transaction_id","counterparty_name","counterparty_iban","payment_reference","mcc_code"')


def _row(when, category, kind, asset="", name="", isin="", shares="", price="", amount="", currency="EUR", tid=""):
    cells = [f"{when}T10:00:00.123Z", when, "DEFAULT", category, kind, asset, name, isin, shares, price, amount, "", "", currency,
             "", "", "", "Text, mit Komma", tid, "", "", "", ""]
    return ",".join(f'"{c}"' for c in cells)


def _parse(*rows):
    if not shutil.which("node"):
        pytest.skip("Node fehlt")
    js = config.STATIC_DIR / "js"
    code = f"""
      const {{ parseCsv }} = await import({json.dumps((js / 'csv.js').as_uri())});
      const t = await import({json.dumps((js / 'traderepublic.js').as_uri())});
      const table = parseCsv({json.dumps(chr(10).join([HEAD, *rows]))});
      console.log(JSON.stringify([t.isTradeRepublic(table[0]), t.parseTradeRepublic(table)]));"""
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
    assert (res["buys"], res["sells"], res["ignored"], res["warnings"]) == (2, 1, 2, [])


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
