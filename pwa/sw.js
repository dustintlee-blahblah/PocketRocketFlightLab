/*
 * Pocket Rocket Flight Lab: the installed web app's service worker.
 * Copyright (C) 2026 Dustin Lee. SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Keeps a copy of the app on the phone so it opens and runs with no network. tools/build-pwa.js fills in the build,
 * the list of files and their fingerprint; a new build is a new fingerprint, so the phone fetches it in the background
 * the next time the app is opened online and uses it from the launch after that.
 *
 *   the app's files    fetched when the app is installed, then always served from the phone
 *   step-kernel.js     the CAD export's 10 MB solid modeller: fetched the first time a CAD file is exported, then kept
 *   anything else      (the weather forecast, map pictures) goes to the network as usual
 */
"use strict";
const BUILD = "@@BUILD";
const CACHE = "prfl-app-@@HASH";
const KERNEL_CACHE = "prfl-kernel-@@KERNEL_HASH";
const FILES = @@FILES;

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(FILES.map((u) => new Request(u, { cache: "reload" }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k.startsWith("prfl-") && k !== CACHE && k !== KERNEL_CACHE).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (e) => {
  if (e.data === "build" && e.ports[0]) e.ports[0].postMessage(BUILD);
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;
  if (url.pathname.endsWith("/step-kernel.js")) {
    e.respondWith(
      caches.open(KERNEL_CACHE).then(async (c) => {
        const hit = await c.match(req, { ignoreSearch: true });
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) c.put(req, res.clone()).catch(() => {});
        return res;
      }),
    );
    return;
  }
  e.respondWith(
    caches.open(CACHE).then(async (c) => {
      const hit = (await c.match(req, { ignoreSearch: true })) || (req.mode === "navigate" ? await c.match("./") : null);
      return hit || fetch(req);
    }),
  );
});
