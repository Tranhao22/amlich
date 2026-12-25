/**
 * Hệ thống nhắc việc thông minh (Lớp 2 trong PWA):
 *  - Tổng hợp lịch hôm nay & ngày mai (Ghi chú cá nhân + Ngày Giỗ Âm lịch + Google Calendar + Mùng 1/Rằm)
 *  - Gửi Web Notification qua Service Worker khi người dùng bật quyền thông báo
 */

import { formatIsoDate, getDayDetails, getTodaySolar } from './lunar.js';
import { getNotesForDate } from './storage.js';

const NOTIFIED_KEY = 'amlich_notified_keys_v1';

function getNotifiedMap() {
  try {
    return JSON.parse(localStorage.getItem(NOTIFIED_KEY) || '{}');
  } catch {
    return {};
  }
}

function markNotified(key) {
  try {
    const map = getNotifiedMap();
    map[key] = Date.now();
    // Dọn dẹp khóa cũ quá 7 ngày
    const cutoff = Date.now() - 7 * 86_400_000;
    for (const k of Object.keys(map)) {
      if (map[k] < cutoff) delete map[k];
    }
    localStorage.setItem(NOTIFIED_KEY, JSON.stringify(map));
  } catch {
    // Bỏ qua
  }
}

export function isNotificationSupported() {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export async function requestNotificationPermission() {
  if (!isNotificationSupported()) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  return Notification.requestPermission();
}

export async function sendBrowserNotification(title, body, tag = 'amlich-reminder') {
  if (!isNotificationSupported() || Notification.permission !== 'granted') return false;
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: './icons/icon-192.png',
          badge: './icons/icon-192.png',
          tag,
          renotify: false
        });
        return true;
      }
    }
    new Notification(title, { body, icon: './icons/icon-192.png', tag });
    return true;
  } catch (err) {
    console.warn('Không gửi được thông báo trình duyệt:', err);
    return false;
  }
}

/**
 * Tạo danh sách nhắc việc thông minh cho hôm nay và ngày mai
 */
export function buildDailyReminders({ notes, externalEvents, notifyMung1Ram = true }) {
  const today = getTodaySolar();
  const tomorrowDt = new Date(today.year, today.month - 1, today.day + 1);
  const tomorrow = {
    year: tomorrowDt.getFullYear(),
    month: tomorrowDt.getMonth() + 1,
    day: tomorrowDt.getDate(),
    iso: formatIsoDate(tomorrowDt.getFullYear(), tomorrowDt.getMonth() + 1, tomorrowDt.getDate())
  };

  const items = [];
  const checkDay = (dObj, dayLabel) => {
    const details = getDayDetails(dObj.day, dObj.month, dObj.year);

    if (notifyMung1Ram) {
      if (details.lunar.isMung1) {
        items.push({
          key: `mung1_${dObj.iso}`,
          dayLabel,
          time: '',
          title: `Mùng 1 tháng ${details.lunar.monthText} Âm lịch`,
          badge: 'Âm lịch',
          color: '#c83e3b',
          date: dObj.iso
        });
      } else if (details.lunar.isRam) {
        items.push({
          key: `ram_${dObj.iso}`,
          dayLabel,
          time: '',
          title: `Ngày Rằm (15/${details.lunar.monthText} Âm lịch)`,
          badge: 'Âm lịch',
          color: '#c83e3b',
          date: dObj.iso
        });
      }
    }

    const dayNotes = getNotesForDate(notes, dObj.day, dObj.month, dObj.year, details.lunar);
    for (const n of dayNotes) {
      items.push({
        key: `note_${n.id}_${dObj.iso}`,
        dayLabel,
        time: n.time || '',
        title: n.title,
        badge: n.repeat === 'yearly_lunar' ? 'Giỗ/Âm lịch' : 'Ghi chú',
        color: n.color || '#d97706',
        date: dObj.iso,
        remindMinutes: n.remindMinutes ?? 30
      });
    }

    const dayExt = externalEvents.filter((ev) => ev.date === dObj.iso);
    for (const ev of dayExt) {
      items.push({
        key: `ext_${ev.id}_${dObj.iso}`,
        dayLabel,
        time: ev.time || '',
        title: ev.title,
        badge: ev.calendarName || 'Google Calendar',
        color: ev.color || '#2563eb',
        date: dObj.iso,
        remindMinutes: 30
      });
    }
  };

  checkDay(today, 'Hôm nay');
  checkDay(tomorrow, 'Ngày mai');

  return items;
}

/**
 * Kiểm tra & phát thông báo trình duyệt nếu đến giờ nhắc (khi người dùng mở app)
 */
export async function checkAndTriggerNotifications({ notes, externalEvents, settings }) {
  if (!settings.notifyEnabled || !isNotificationSupported() || Notification.permission !== 'granted') {
    return;
  }
  const reminders = buildDailyReminders({
    notes,
    externalEvents,
    notifyMung1Ram: settings.notifyMung1Ram
  });
  const notified = getNotifiedMap();
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  for (const item of reminders) {
    if (notified[item.key]) continue;

    // Nhắc sự kiện cả ngày / Mùng 1 / Rằm vào buổi sáng (>= 07:00) hoặc ngay khi mở app
    if (!item.time) {
      if (item.dayLabel === 'Hôm nay' || (item.dayLabel === 'Ngày mai' && now.getHours() >= 18)) {
        await sendBrowserNotification(
          `${item.dayLabel}: ${item.title}`,
          `Nguồn: ${item.badge}`,
          item.key
        );
        markNotified(item.key);
      }
      continue;
    }

    // Nhắc sự kiện có giờ cụ thể trước remindMinutes (tính cả sự kiện ngày mai, ví dụ nhắc trước 1 ngày)
    const [hh, mm] = item.time.split(':').map(Number);
    const isTomorrow = item.dayLabel === 'Ngày mai';
    const minutesLeft = (isTomorrow ? 1440 : 0) + hh * 60 + mm - nowMinutes;
    const lead = Number(item.remindMinutes ?? 30);
    if (minutesLeft <= lead && minutesLeft >= -15) {
      await sendBrowserNotification(
        isTomorrow ? `Ngày mai ${item.time}: ${item.title}` : `Sắp đến giờ (${item.time}): ${item.title}`,
        `Nguồn: ${item.badge}`,
        item.key
      );
      markNotified(item.key);
    }
  }
}
