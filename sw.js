// Check Smart: funciona sem internet. Troque VERSION a cada publicação.
// O site github.io tem outros apps: este só mexe nos caches com o prefixo "cs-".
const VERSION = "cs-9-rose";
const CORE = ["./","index.html","app.css","tema.js","app.js","relatorio.js","notif.js","dados/base.js","manifest.webmanifest",
  "icons/icon-192-c1.png","icons/icon-512-c1.png","icons/apple-touch-icon-c1.png","icons/logo-c1.png",
  "fonts/plus-jakarta-sans-latin-400-normal.woff2","fonts/plus-jakarta-sans-latin-500-normal.woff2","fonts/plus-jakarta-sans-latin-600-normal.woff2","fonts/plus-jakarta-sans-latin-700-normal.woff2","fonts/plus-jakarta-sans-latin-800-normal.woff2"];
self.addEventListener("install", e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("cs-") && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const req = e.request; if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  // rede primeiro (atualiza rápido); sem internet, usa a cópia salva
  e.respondWith(fetch(req).then(r => { if (r.ok) { const c = r.clone(); caches.open(VERSION).then(x => x.put(req, c)); } return r; })
    .catch(() => caches.match(req, { cacheName: VERSION }).then(h => h || (req.mode === "navigate" ? caches.match("index.html", { cacheName: VERSION }) : undefined))));
});
