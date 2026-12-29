"use strict";

// オフライン利用のため、このアプリ自身のファイルだけを端末に保存します。
// ファイルを更新したら VERSION を上げてください。
const VERSION = "kou4-v2";
const FILES = [
  "./", "index.html", "style.css", "questions.js", "questions2.js", "generators.js", "lessons.js", "deep.js", "app.js",
  "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png",
  ...["exam", "system", "heat", "smoke", "mount", "coverage", "tube", "zone", "ring", "flow", "inspection", "ohm", "meter",
    "fig-heater", "fig-smoker", "fig-manometer", "fig-pump", "fig-button", "fig-megger", "fig-diff", "fig-photo"]
    .map((n) => `img/${n}.svg`),
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith("kou4-") && k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  e.respondWith(caches.match(e.request, { cacheName: VERSION }).then((hit) => hit || fetch(e.request)));
});
