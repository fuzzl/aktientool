"""Wertkurve des Depots: Kursverläufe in Euro vom Server und die Rechnung im Browser (über Node). Ohne Netzwerk."""

import json
import shutil
import subprocess
from datetime import date, timedelta

import pytest

from aktientool import config, server
from aktientool.sources import fx, yahoo, yahoo_screener


def _node(expr):
    if not shutil.which("node"):
        pytest.skip("Node fehlt")
    url = json.dumps((config.STATIC_DIR / "js" / "verlauf.js").as_uri())
    code = f"const v = await import({url}); const now = Date.parse('2026-06-10T12:00:00Z'); console.log(JSON.stringify({expr}));"
    out = subprocess.run(["node", "--experimental-default-type=module", "--input-type=module", "-e", code], capture_output=True, text=True, timeout=30)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


LOTS = ("[{symbol:'A',shares:2,cost:20,date:'2026-05-01'},{symbol:'A',shares:1,cost:12,date:'2026-06-05'},"
        "{symbol:'B',shares:1,cost:100,date:'2026-05-02'},{symbol:'X',shares:1,cost:5,date:'2026-01-01'}]")
HIST = "{A:[['2026-04-30',10],['2026-05-04',11],['2026-06-08',12]],B:[['2026-05-04',100],['2026-06-09',90]],X:[]}"
SERIES = f"v.depotSeries({LOTS}, {HIST}, new Map([['A',13]]), now)"


def test_series_adds_lots_from_their_date_and_ends_with_live_price():
    res = _node(SERIES)
    assert res["missing"] == ["X"]
    assert res["points"] == [["2026-05-04", 122, 120, 120], ["2026-06-08", 136, 132, 132], ["2026-06-09", 126, 132, 132], ["2026-06-10", 129, 132, 132]]


def test_range_gain_ignores_money_added():
    week = _node(f"v.rangeOf({SERIES}.points, 7, now)")
    assert week["gain"] == 129 - 122 - 12 and week["pct"] == pytest.approx(-5 / 134)
    everything = _node(f"v.rangeOf({SERIES}.points, null, now)")
    assert everything["gain"] == -3 and everything["pct"] == pytest.approx(-3 / 132)
    # Depot jünger als der Zeitraum: wie „Max“
    assert _node(f"v.rangeOf({SERIES}.points, 365, now)")["gain"] == -3


def test_sold_shares_stay_in_the_curve_until_the_sale():
    lots = "[{symbol:'A',shares:2,price:10,cost:20,date:'2026-05-01',to:'2026-06-08',proceeds:30},{symbol:'B',shares:1,cost:100,date:'2026-05-02'}]"
    pts = _node(f"v.depotSeries({lots}, {HIST}, new Map(), now).points")
    assert pts == [["2026-05-04", 122, 120, 120], ["2026-06-08", 100, 100, 90], ["2026-06-09", 90, 100, 90], ["2026-06-10", 90, 100, 90]]
    res = _node(f"v.rangeOf(v.depotSeries({lots}, {HIST}, new Map(), now).points, null, now)")
    assert res["gain"] == 0 and res["pct"] == 0  # +10 aus dem Verkauf, -10 bei B
    # Kaufkurs vor einem Split 10:1: der Verlauf ist schon umgerechnet
    split = "[{symbol:'A',shares:1,price:100,cost:100,date:'2026-05-01',to:'2026-06-09',proceeds:130}]"
    assert _node(f"v.depotSeries({split}, {HIST}, new Map(), now).points")[0] == ["2026-05-04", 110, 100, 100]


def test_lots_without_date_and_empty():
    pts = _node("v.depotSeries([{symbol:'A',shares:1,cost:5}], {A:[['2025-01-01',4],['2026-01-02',6]]}, new Map(), now).points")
    assert pts == [["2026-01-02", 6, 5, 5], ["2026-06-10", 6, 5, 5]]
    assert _node("v.rangeOf([], 7, now)") == {"points": [], "gain": None, "pct": None}


def test_endpoint_converts_and_thins(monkeypatch):
    today = date.today()
    days = [(today - timedelta(days=i)).isoformat() for i in range(799, -1, -1)]

    def closes(sym, period):
        if sym == "KAPUTT":
            raise RuntimeError("Yahoo")
        return [[d, 200.0] for d in days]

    monkeypatch.setattr(yahoo, "daily_closes", closes)
    monkeypatch.setattr(yahoo_screener, "quotes", lambda s: [{"symbol": x, "currency": "USD" if x == "US" else "EUR"} for x in s])
    monkeypatch.setattr(fx, "eur_quotes", lambda c: {x: {"rate": 1.0 if x == "EUR" else 0.9, "change": 0.0} for x in c})
    monkeypatch.setattr(fx, "eur_history", lambda c: [] if c == "EUR" else [[days[0], 0.5], [days[-1], 0.8]])
    r = server.app.test_client().get("/api/verlauf?s=US,EU,KAPUTT").get_json()
    assert r["KAPUTT"] == []
    assert r["US"][0][1] == 100 and r["US"][-1] == [days[-1], 180]
    assert r["EU"][-1] == [days[-1], 200]
    assert 371 + 60 <= len(r["EU"]) <= 371 + 64  # ein Jahr täglich, davor wöchentlich
    assert [d for d, _ in r["EU"]] == sorted(d for d, _ in r["EU"])


def test_same_money_in_an_index():
    idx = "[['2026-04-30',50],['2026-05-04',50],['2026-06-08',60],['2026-06-10',55]]"
    res = _node(f"v.rangeOf({SERIES}.points, null, now, {idx}).index")
    # 120 € zu 50, 12 € zu 60, heute 55
    assert res["points"][-1][1] == pytest.approx((120 / 50 + 12 / 60) * 55)
    assert res["gain"] == pytest.approx(143 - 132) and res["pct"] == pytest.approx(11 / 132)
    # Zeitraum beginnt mit dem Wert des Depots, nicht mit dem Kaufwert
    week = _node(f"v.rangeOf({SERIES}.points, 7, now, {idx}).index")
    assert week["points"][0] == ["2026-05-04", 122]
    # kein Kurs zum Beginn oder mehr entnommen, als im ETF gewesen wäre: kein Vergleich
    assert _node(f"v.rangeOf({SERIES}.points, null, now, [['2026-06-08',60]]).index") is None
    sold = "[{symbol:'A',shares:2,price:10,cost:20,date:'2026-05-01',to:'2026-06-08',proceeds:90},{symbol:'B',shares:1,cost:10,date:'2026-05-02'}]"
    assert _node(f"v.rangeOf(v.depotSeries({sold}, {HIST}, new Map(), now).points, null, now, {idx}).index") is None


def test_dividends_count_as_gain():
    div = "[{symbol:'A',date:'2026-06-08',net:3},{symbol:'X',date:'2026-06-08',net:9}]"
    pts = f"v.depotSeries({LOTS}, {HIST}, new Map([['A',13]]), now, {div}).points"
    assert _node(f"v.rangeOf({pts}, null, now)")["gain"] == 0  # -3 aus Kursen, +3 Dividende; X ohne Verlauf zählt nicht


def test_slow_annual_reports_do_not_block_the_answer(monkeypatch):
    import threading
    from aktientool.sources import esef
    gate = threading.Event()
    monkeypatch.setattr(config, "SERVERLESS", True)
    monkeypatch.setattr(esef, "WAIT", 0.05)
    monkeypatch.setattr(esef, "_down_until", 0.0)
    monkeypatch.setattr(esef, "annual_rows", lambda *a: gate.wait(5) and [])
    with pytest.raises(TimeoutError):
        esef.annual_rows_soon("FR0000120321", [])
    gate.set()


def test_sec_gets_a_second_try_but_not_for_missing_pages(monkeypatch):
    import urllib.error
    from aktientool.sources import sec
    monkeypatch.setattr(sec.time, "sleep", lambda s: None)
    codes = [429]

    def fetch(url):
        if codes:
            raise urllib.error.HTTPError(url, codes.pop(0), "", {}, None)
        return {"ok": True}

    monkeypatch.setattr(sec, "_fetch_json", fetch)
    assert sec._get_json("x") == {"ok": True}
    codes[:] = [404]
    with pytest.raises(urllib.error.HTTPError):
        sec._get_json("x")


def test_intraday_is_grouped_by_trading_day_and_converted(monkeypatch):
    raw = {"currency": "USD", "days": [["2026-06-08", [[1000, 10.0], [2000, 11.0]]], ["2026-06-09", [[3000, 12.0]]]]}
    monkeypatch.setattr(server, "cached", lambda key, ttl, load, refresh=False: load())
    monkeypatch.setattr(yahoo, "intraday", lambda sym: raw)
    monkeypatch.setattr(fx, "eur_quotes", lambda c: {"USD": {"rate": 0.5, "change": 0.0}})
    monkeypatch.setattr(fx, "eur_history", lambda c: [["2026-06-08", 0.8]])
    client = server.app.test_client()
    res = client.get("/api/tagesverlauf/MSFT").get_json()
    assert [d for d, _ in res] == ["2026-06-08", "2026-06-09"]
    assert res[1][1] == [[3000, 6.0]]
    raw["days"] = []
    assert client.get("/api/tagesverlauf/MSFT").get_json() == []


def test_failed_annual_reports_are_not_awaited_again(monkeypatch):
    from aktientool.sources import esef
    calls = []

    def broken(*args):
        calls.append(args)
        raise ConnectionError("gestört")
    monkeypatch.setattr(config, "SERVERLESS", True)
    monkeypatch.setattr(esef, "_down_until", 0.0)
    monkeypatch.setattr(esef, "annual_rows", broken)
    for expected in (ConnectionError, TimeoutError):
        with pytest.raises(expected):
            esef.annual_rows_soon("FR0000120321", [])
    assert len(calls) == 1
