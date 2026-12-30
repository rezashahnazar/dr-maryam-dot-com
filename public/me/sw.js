/* The worker of the patient's page. It rings, and does nothing else: it has no part in loading a page, so nothing of a patient is ever kept by it. */
importScripts("/bell.js");
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
