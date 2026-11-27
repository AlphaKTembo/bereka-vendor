// Shows order notifications on this device and brings the portal to the front
// when one is tapped. The "push" handler is ready for the backend: once it
// sends Web Push messages, they appear even when the portal is closed.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// Expected push payload: { "title": "...", "body": "...", "tag": "order-123", "url": "/" }
self.addEventListener("push", (event) => {
  if (!event.data) return;
  let data;
  try {
    data = event.data.json();
  } catch {
    data = { title: "Bereka", body: event.data.text() };
  }
  event.waitUntil(
    self.registration.showNotification(data.title ?? "Bereka", {
      body: data.body,
      tag: data.tag,
      data: { url: data.url ?? "/" },
    }),
  );
});

/** Only pages of the portal itself; a link to any other site falls back to the home page. */
function safeUrl(value) {
  try {
    const url = new URL(value ?? "/", self.location.origin);
    return url.origin === self.location.origin ? url.href : "/";
  } catch {
    return "/";
  }
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = safeUrl(event.notification.data?.url);
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows[0];
      if (open) return open.focus();
      return self.clients.openWindow(url);
    }),
  );
});
