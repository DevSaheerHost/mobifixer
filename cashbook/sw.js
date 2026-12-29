// Push notifications for Mobifixer Cashbook.
//
// The Cashbook app is served from the same folder on more than one host
// (/cashbook/ on Vercel and /cashbook/ under the project path on GitHub
// Pages), so every path here is relative to this worker's own location.
// Messages are data-only; this worker draws the notification so the icon,
// badge and tag stay consistent with the app.

self.addEventListener("push", (event) => {
  let d = {};
  try {
    const raw = event.data ? event.data.json() : {};
    d = raw.data || raw;
  } catch (_) {
    try {
      d = { title: "Mobifixer Cashbook", body: event.data ? event.data.text() : "" };
    } catch (__) {
      d = {};
    }
  }

  const title = d.title || "Mobifixer Cashbook";
  const tag = d.tag || "cashbook-push";
  const options = {
    body: d.body || "",
    tag,
    renotify: true,
    icon: "./assets/icons/icon.png",
    badge: "./assets/icons/badge.png",
    data: { hash: d.hash || "#home" }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  if (event.action === "dismiss") return;

  const scope = self.registration.scope;
  const hash = (event.notification.data && event.notification.data.hash) || "#home";

  event.waitUntil(
    (async () => {
      const windows = await clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if (client.url.startsWith(scope)) {
          if (hash && "navigate" in client) {
            try {
              await client.navigate(client.url.split("#")[0] + hash);
            } catch (_) {}
          }
          if ("focus" in client) return client.focus();
        }
      }
      return clients.openWindow(scope + hash);
    })()
  );
});
