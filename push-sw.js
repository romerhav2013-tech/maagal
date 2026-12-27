/* מעגל – קבלת התראות (נטען מתוך ה-Service Worker הראשי) */
self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { body: event.data ? event.data.text() : '' }; }
  const scope = self.registration.scope;
  event.waitUntil(self.registration.showNotification(d.title || 'מעגל', {
    body: d.body || '',
    tag: d.tag || undefined,
    renotify: !!d.tag,
    dir: 'rtl',
    lang: 'he',
    icon: scope + 'icon-192.png',
    badge: scope + 'badge-96.png',
    data: { url: scope + (d.url || '') },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || self.registration.scope;
  event.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of list) {
      if (c.url.startsWith(self.registration.scope)) {
        await c.focus();
        try { await c.navigate(url); } catch { /* נשארים במסך הנוכחי */ }
        return;
      }
    }
    await self.clients.openWindow(url);
  })());
});
