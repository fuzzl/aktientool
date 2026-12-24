// Service Worker: macht das Tool auf dem Handy installierbar und startet es auch ohne Netz.
// Oberfläche: immer zuerst aus dem Netz (nach einem Update gilt sofort der neue Stand), ohne Verbindung aus dem Cache.
// Kurse und Kennzahlen (/api/…) werden absichtlich nie zwischengespeichert: Alte Kurse sähen sonst wie aktuelle aus.
const CACHE = "aktientool-v1";
// Vollständigkeit prüft tests/test_pwa.py
const FILES = [
  "/",
  "/static/css/app.css",
  "/static/manifest.json",
  "/static/icons/icon-192.png",
  "/static/vendor/echarts.min.js",
  ...[
    "alarms", "api", "app", "broker", "browse", "buchungen", "calendar", "callput", "charts", "checklist", "compare", "csv",
    "daten", "depot", "derivlist", "derivmodel", "derivtable", "format", "glossary", "hebel", "home", "intro", "keys",
    "lexicon", "mobile", "mode", "nav", "optionmath", "outlook", "pagetours", "profile", "pwa", "recent", "rows",
    "savedfilters", "scorecheck", "screener", "search", "sicherung", "abgleich", "store", "toast", "traderepublic", "trusts", "tutorial", "verlauf", "watch",
    "watchgroups", "watchimport", "world",
  ].map((n) => `/static/js/${n}.js`),
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "no-cache" }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith("aktientool-") && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin) return;
  const page = request.mode === "navigate" && url.pathname === "/";
  if (!page && !url.pathname.startsWith("/static/")) return;
  const key = page ? "/" : url.pathname;
  e.respondWith((async () => {
    try {
      const resp = await fetch(request);
      if (resp.status === 200 && !resp.redirected) {
        const copy = resp.clone();
        e.waitUntil(caches.open(CACHE).then((c) => c.put(key, copy)).catch(() => {}));
      }
      return resp;
    } catch (err) {
      const hit = await (await caches.open(CACHE)).match(key);
      if (hit) return hit;
      throw err;
    }
  })());
});

// Antippen einer Alarm-Mitteilung öffnet die Alarme (im laufenden Fenster, falls es eines gibt)
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const [win] = await self.clients.matchAll({ type: "window" });
    if (!win) return self.clients.openWindow("/#/alarme");
    win.postMessage({ goto: "#/alarme" });
    return win.focus();
  })());
});
