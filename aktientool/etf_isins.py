"""Gängige ETFs und ETCs: ISIN -> Ticker auf Xetra (bzw. Amsterdam).

Yahoos ISIN-Suche nennt für ETFs oft London (Dollar) oder Stuttgart (ohne Kursverlauf) und kennt manche gar nicht.
Dezember 2026 geprüft: Name und Kurs stimmen mit dem Treffer der ISIN-Suche überein (Xetra-Gold: dort kein Treffer).
"""

TICKERS = {
    "IE00B4L5Y983": "EUNL.DE",
    "IE00BK5BQT80": "VWCE.DE",
    "IE00B3RBWM25": "VGWL.DE",
    "DE000A0S9GB0": "4GLD.DE",
    "LU0908500753": "LYP6.DE",
    "IE00B5BMR087": "SXR8.DE",
    "IE00BKM4GZ66": "IS3N.DE",
    "IE00BF4RFH31": "IUSN.DE",
    "IE00B6R52259": "IUSQ.DE",
    "IE00B53SZB19": "SXRV.DE",
    "IE00B1XNHC34": "IQQH.DE",
    "IE00BJ0KDQ92": "XDWD.DE",
    "IE00BTJRMP35": "XMME.DE",
    "IE00B8GKDB10": "VGWD.DE",
    "IE00BFMXXD54": "VUAA.DE",
    "IE00B3XXRP09": "VUSA.DE",
    "IE00BK5BQX27": "VWCG.DE",
    "DE0002635307": "EXSA.DE",
    "DE0005933931": "EXS1.DE",
    "DE000A0F5UH1": "ISPA.DE",
    "NL0011683594": "TDIV.AS",
    "IE00B3WJKG14": "QDVE.DE",
    "IE00BYZK4552": "2B76.DE",
    "IE00BGV5VN51": "XAIX.DE",
    "IE00BMC38736": "VVSM.DE",
    "IE00B3YLTY66": "SPYI.DE",
    "IE00BFY0GT14": "SPPW.DE",
    "IE0003XJA0J9": "WEBN.DE",
    "IE00BP3QZ601": "IS3Q.DE",
    "IE00BP3QZ825": "IS3R.DE",
    "IE00BG47KH54": "VAGF.DE",
    "LU0290358497": "XEON.DE",
    "IE00B4ND3602": "PPFB.DE",
}
