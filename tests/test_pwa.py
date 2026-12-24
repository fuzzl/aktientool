"""App auf dem Handy: Der Service Worker muss alle Dateien der Oberfläche kennen, sonst startet sie offline nicht."""

import json
import re

from aktientool import config, server


def test_service_worker_kennt_alle_module():
    text = (config.STATIC_DIR / "sw.js").read_text(encoding="utf-8")
    block = re.search(r"\.\.\.\[(.*?)\]\.map", text, re.S).group(1)
    assert set(re.findall(r'"([^"]+)"', block)) == {p.stem for p in (config.STATIC_DIR / "js").glob("*.js")}


def test_dateien_werden_ausgeliefert():
    client = server.app.test_client()
    sw = client.get("/sw.js")
    assert sw.status_code == 200 and "javascript" in sw.content_type
    text = sw.get_data(as_text=True)
    for path in re.findall(r'^  "(/[^"]*)",$', text, re.M):
        assert client.get(path).status_code == 200, path
    manifest = json.loads(client.get("/static/manifest.json").data)
    for icon in manifest["icons"]:
        assert client.get(icon["src"]).status_code == 200, icon["src"]
