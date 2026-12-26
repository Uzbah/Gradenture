// Service worker of the installed app. It only keeps the offline page: every other request goes
// straight to the network, so a deploy shows at once and no private data is stored on the phone.
// shortcut: nothing works offline; cache the built assets when students need roadmaps without internet.
const CACHE = "offline-v1"; // bump when offline.html changes
const PAGE = "/offline.html";

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.add(new Request(PAGE, { cache: "reload" }))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  if (e.request.mode === "navigate") e.respondWith(fetch(e.request).catch(() => caches.match(PAGE)));
});
