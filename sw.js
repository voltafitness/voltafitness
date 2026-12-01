// Volta notification-only Service Worker (no fetch caching so updates load immediately)
const scheduledTimers = new Map();

self.addEventListener('install', function () {
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('message', function (event) {
  var data = event.data || {};
  if (data.type === 'schedule-alarm') {
    var id = data.reminderId || data.title || 'alarm';
    if (scheduledTimers.has(id)) {
      clearTimeout(scheduledTimers.get(id));
      scheduledTimers.delete(id);
    }
    var delay = Math.max(0, Number(data.triggerAt || 0) - Date.now());
    if (delay > 2147483647) return;
    var timer = setTimeout(function () {
      scheduledTimers.delete(id);
      self.registration.showNotification(data.title || 'Volta Reminder', {
        body: data.body || 'Scheduled reminder time reached!',
        icon: 'icon-192.png',
        badge: 'icon-192.png',
        tag: 'volta-alarm-' + id,
        renotify: true,
        requireInteraction: true,
        vibrate: [500, 200, 500, 200, 500],
        sound: './sounds/alarm.mp3',
        data: { url: './', isAlarm: true, reminderId: id, title: data.title || 'Reminder' }
      }).catch(function () {});
    }, delay);
    scheduledTimers.set(id, timer);
  } else if (data.type === 'cancel-alarm') {
    var cancelId = data.reminderId;
    if (cancelId && scheduledTimers.has(cancelId)) {
      clearTimeout(scheduledTimers.get(cancelId));
      scheduledTimers.delete(cancelId);
    }
  }
});

self.addEventListener('notificationclick', function (event) {
  var notif = event.notification;
  var data = (notif && notif.data) || {};
  var action = event.action || '';
  if (notif) notif.close();

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clients) {
      var msgType = action === 'stop' ? 'stop-alarm' : 'alarm-opened';
      if (clients && clients.length) {
        var client = clients[0];
        if (typeof client.focus === 'function') client.focus();
        client.postMessage({ type: msgType, data: data });
        return;
      }
      if (self.clients.openWindow) return self.clients.openWindow(data.url || './');
    })
  );
});
