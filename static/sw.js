// Service Worker: macht das Tool auf dem Handy installierbar und startet es auch ohne Netz.
// Oberfläche: sofort aus dem Cache; nach jedem Öffnen prüft update() im Hintergrund auf eine neue Version und tauscht dann alle
// Dateien auf einmal. Beim Entwickeln (localhost) zuerst aus dem Netz.
// Kurse und Kennzahlen (/api/…) werden hier absichtlich nie zwischengespeichert: Alte Kurse zeigt nur merken.js, mit Uhrzeit.
const CACHE = "aktientool-v2";
const DEV = ["localhost", "127.0.0.1"].includes(self.location.hostname);
// Vollständigkeit prüft tests/test_pwa.py
const FILES = [
  "/",
  "/static/css/app.css",
  "/static/manifest.json",
  "/static/icons/icon-192.png",
  "/static/vendor/echarts.min.js",
  ...[
    "ablage", "alarms", "api", "app", "broker", "browse", "buchungen", "calendar", "callput", "charts", "checklist", "compare", "csv",
    "daten", "depot", "derivlist", "derivmodel", "derivtable", "format", "glossary", "hebel", "home", "intro", "keys",
    "lexicon", "merken", "mobile", "mode", "nav", "optionmath", "outlook", "pagetours", "profile", "pwa", "recent", "rows",
    "savedfilters", "scorecheck", "screener", "search", "sicherung", "abgleich", "store", "toast", "traderepublic", "trusts", "tutorial", "verlauf", "watch",
    "watchgroups", "watchimport", "world",
  ].map((n) => `/static/js/${n}.js`),
];

const load = async () => {
  const all = await Promise.all(FILES.map(async (f) => {
    const resp = await fetch(new Request(f, { cache: "no-cache" }));
    if (resp.status !== 200 || resp.redirected) throw new Error(`${f}: ${resp.status}`);
    return [f, resp, new Uint8Array(await resp.clone().arrayBuffer())];
  }));
  return all;
};
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

let updating = null;
function update() {
  updating ||= (async () => {
    const cache = await caches.open(CACHE);
    const now = await load();
    const changed = [];
    for (const [f, resp, body] of now) {
      const hit = await cache.match(f);
      if (!hit || !same(new Uint8Array(await hit.arrayBuffer()), body)) changed.push([f, resp]);
    }
    if (!changed.length) return;
    // Läuft gerade eine Veröffentlichung, können alte und neue Dateien gemischt ankommen: nur einen doppelt bestätigten Stand übernehmen
    const again = await load();
    if (!again.every(([, , body], i) => same(body, now[i][2]))) return;
    await Promise.all(changed.map(([f, resp]) => cache.put(f, resp)));
    for (const win of await self.clients.matchAll({ type: "window" })) win.postMessage({ updated: true });
  })().catch(() => { /* ohne Netz: beim nächsten Öffnen */ }).finally(() => { updating = null; });
  return updating;
}

// Beim ersten Mal alles laden, danach nur Dateien ergänzen, die es bisher nicht gab; den Rest tauscht update()
self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const have = new Set((await cache.keys()).map((r) => new URL(r.url).pathname));
    const missing = FILES.filter((f) => !have.has(f));
    await cache.addAll(missing.map((f) => new Request(f, { cache: "no-cache" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith("aktientool-") && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
    await update();
  })());
});

self.addEventListener("fetch", (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin) return;
  const page = request.mode === "navigate" && url.pathname === "/";
  if (!page && !url.pathname.startsWith("/static/")) return;
  const cached = async () => (await caches.open(CACHE)).match(page ? "/" : url.pathname);
  if (DEV) {
    e.respondWith(fetch(request).catch(async (err) => { const hit = await cached(); if (hit) return hit; throw err; }));
    return;
  }
  e.respondWith((async () => (await cached()) || fetch(request))());
  // erst wenn die Seite steht, damit die Prüfung die Kurse nicht aufhält
  if (page) e.waitUntil(new Promise((r) => setTimeout(r, 4000)).then(update));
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
