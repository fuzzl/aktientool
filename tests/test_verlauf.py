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
