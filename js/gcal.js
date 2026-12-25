/**
 * Tích hợp Google Calendar API v3 (OAuth 2.0 Client-side - Google Identity Services)
 * - Hoạt động hoàn toàn phía trình duyệt trên GitHub Pages (không cần backend server)
 * - Hỗ trợ đọc nhiều lịch cùng lúc (Lịch cá nhân + Lịch Gia Đình dùng chung 2 vợ chồng)
 * - Đẩy ghi chú lên Google Calendar kèm thời gian nhắc để điện thoại tự đổ chuông;
 *   sửa / xóa ghi chú thì sự kiện tương ứng cũng được cập nhật / gỡ theo
 */

import { APP_CONFIG } from './config.js';
import { formatIsoDate, getTodaySolar } from './lunar.js';
import { expandNoteOccurrences, getRemindMinutes } from './storage.js';

const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const GCAL_API_BASE = 'https://www.googleapis.com/calendar/v3';
const TOKEN_SESSION_KEY = 'amlich_gcal_token_session_v1';

// Mã ghi chú gắn vào từng sự kiện (extendedProperties.private) để tìm lại khi sửa / xóa
const NOTE_ID_PROP = 'amlichNoteId';
const APP_MARKER = 'Tạo từ Lịch Âm Dương PWA';

let gisLoadPromise = null;
let tokenClient = null;
let activeClientId = '';
let pendingTokenResolve = null;
let pendingTokenReject = null;

function readSessionToken() {
  try {
    const raw = sessionStorage.getItem(TOKEN_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed.accessToken || Date.now() >= parsed.expiresAt - 60_000) {
      sessionStorage.removeItem(TOKEN_SESSION_KEY);
      return null;
    }
    return parsed.accessToken;
  } catch {
    return null;
  }
}

function saveSessionToken(accessToken, expiresInSec = 3500) {
  try {
    sessionStorage.setItem(TOKEN_SESSION_KEY, JSON.stringify({
      accessToken,
      expiresAt: Date.now() + expiresInSec * 1000
    }));
  } catch {
    // Bỏ qua nếu trình duyệt chặn sessionStorage
  }
}

export function clearSessionToken() {
  try {
    sessionStorage.removeItem(TOKEN_SESSION_KEY);
  } catch {
    // Bỏ qua
  }
}

export function isGoogleSignedIn() {
  return Boolean(readSessionToken());
}

/**
 * Tải script Google Identity Services khi online
 */
export function loadGisScript() {
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GIS_SCRIPT_URL}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('Không thể tải thư viện đăng nhập Google (kiểm tra kết nối mạng).')));
      return;
    }
    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new Error('Không thể tải Google Identity Services. Vui lòng kiểm tra mạng Internet.'));
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

/**
 * Khởi tạo OAuth Token Client
 */
async function ensureTokenClient(clientId) {
  const cleanId = String(clientId || '').trim();
  if (!cleanId) {
    throw new Error('Chưa nhập Google OAuth Client ID. Vào Cài đặt (⚙) để nhập Client ID.');
  }
  await loadGisScript();
  if (!tokenClient || activeClientId !== cleanId) {
    activeClientId = cleanId;
    tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: cleanId,
      scope: APP_CONFIG.GOOGLE_SCOPES,
      callback: (response) => {
        if (response.error) {
          if (pendingTokenReject) {
            pendingTokenReject(new Error(response.error_description || response.error));
          }
        } else {
          saveSessionToken(response.access_token, Number(response.expires_in) || 3500);
          if (pendingTokenResolve) {
            pendingTokenResolve(response.access_token);
          }
        }
        pendingTokenResolve = null;
        pendingTokenReject = null;
      },
      error_callback: (err) => {
        if (pendingTokenReject) {
          pendingTokenReject(new Error(err?.message || 'Cửa sổ đăng nhập Google đã bị đóng hoặc chặn popup.'));
        }
        pendingTokenResolve = null;
        pendingTokenReject = null;
      }
    });
  }
  return tokenClient;
}

/**
 * Yêu cầu đăng nhập & cấp quyền truy cập Google Calendar
 */
export async function signInGoogle(clientId, prompt = 'consent') {
  const client = await ensureTokenClient(clientId);
  return new Promise((resolve, reject) => {
    pendingTokenResolve = resolve;
    pendingTokenReject = reject;
    client.requestAccessToken({ prompt });
  });
}

/**
 * Đăng xuất & thu hồi token hiện tại
 */
export function signOutGoogle() {
  const token = readSessionToken();
  clearSessionToken();
  if (token && window.google?.accounts?.oauth2) {
    try {
      window.google.accounts.oauth2.revoke(token, () => {});
    } catch {
      // Bỏ qua lỗi revoke khi offline
    }
  }
}

async function gcalFetch(path, options = {}) {
  const token = readSessionToken();
  if (!token) {
    throw new Error('Phiên Google Calendar đã hết hạn. Vui lòng bấm "Kết nối Google" để đồng bộ lại.');
  }
  const resp = await fetch(`${GCAL_API_BASE}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
  if (resp.status === 401) {
    clearSessionToken();
    throw new Error('Phiên đăng nhập Google đã hết hạn. Vui lòng bấm đồng bộ để đăng nhập lại.');
  }
  if (!resp.ok) {
    const errBody = await resp.json().catch(() => ({}));
    const err = new Error(errBody?.error?.message || `Lỗi Google Calendar API (${resp.status})`);
    err.status = resp.status;
    throw err;
  }
  if (resp.status === 204) return null;
  return resp.json();
}

/** Lấy đủ mọi trang của một danh sách. `path` phải có sẵn ít nhất 1 tham số truy vấn. */
async function gcalList(path) {
  const items = [];
  let pageToken = '';
  do {
    const data = await gcalFetch(path + (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''));
    items.push(...(data?.items || []));
    pageToken = data?.nextPageToken || '';
  } while (pageToken);
  return items;
}

function eventsPath(calendarId, eventId = '') {
  return `/calendars/${encodeURIComponent(calendarId)}/events${eventId ? `/${encodeURIComponent(eventId)}` : ''}`;
}

/**
 * Lấy danh sách tất cả lịch trên tài khoản Google (bao gồm lịch dùng chung gia đình)
 */
export async function fetchGoogleCalendars() {
  const items = await gcalList('/users/me/calendarList?minAccessRole=reader');
  return items.map((c) => ({
    id: c.id,
    summary: c.summaryOverride || c.summary || 'Không tên',
    color: c.backgroundColor || '#2563eb',
    primary: Boolean(c.primary),
    accessRole: c.accessRole,
    canWrite: c.accessRole === 'owner' || c.accessRole === 'writer'
  }));
}

/**
 * Chuẩn hóa sự kiện Google Calendar (hỗ trợ cả sự kiện nhiều ngày & sự kiện có giờ)
 */
function normalizeGoogleEvent(item, calendarMeta) {
  const isAllDay = Boolean(item.start?.date && !item.start?.dateTime);
  const noteId = item.extendedProperties?.private?.[NOTE_ID_PROP] || '';
  const results = [];

  if (isAllDay) {
    const startIso = item.start.date;
    const endIso = item.end?.date || startIso;
    const startDt = new Date(`${startIso}T00:00:00`);
    const endDt = new Date(`${endIso}T00:00:00`);
    // Google Calendar all-day end.date là ngày kế tiếp (exclusive)
    const daySpan = Math.max(1, Math.min(14, Math.round((endDt - startDt) / 86_400_000)));
    for (let i = 0; i < daySpan; i++) {
      const cur = new Date(startDt.getFullYear(), startDt.getMonth(), startDt.getDate() + i);
      results.push({
        id: `${item.id}_${i}`,
        rawEventId: item.id,
        noteId,
        calendarId: calendarMeta.id,
        calendarName: calendarMeta.summary,
        color: calendarMeta.color || '#2563eb',
        title: item.summary || '(Không tiêu đề)',
        description: item.description || '',
        location: item.location || '',
        htmlLink: item.htmlLink || '',
        date: formatIsoDate(cur.getFullYear(), cur.getMonth() + 1, cur.getDate()),
        time: '',
        endTime: '',
        allDay: true,
        source: 'gcal'
      });
    }
  } else if (item.start?.dateTime) {
    const startDt = new Date(item.start.dateTime);
    const endDt = item.end?.dateTime ? new Date(item.end.dateTime) : null;
    results.push({
      id: item.id,
      rawEventId: item.id,
      noteId,
      calendarId: calendarMeta.id,
      calendarName: calendarMeta.summary,
      color: calendarMeta.color || '#2563eb',
      title: item.summary || '(Không tiêu đề)',
      description: item.description || '',
      location: item.location || '',
      htmlLink: item.htmlLink || '',
      date: formatIsoDate(startDt.getFullYear(), startDt.getMonth() + 1, startDt.getDate()),
      time: `${String(startDt.getHours()).padStart(2, '0')}:${String(startDt.getMinutes()).padStart(2, '0')}`,
      endTime: endDt
        ? `${String(endDt.getHours()).padStart(2, '0')}:${String(endDt.getMinutes()).padStart(2, '0')}`
        : '',
      allDay: false,
      source: 'gcal'
    });
  }

  return results;
}

/**
 * Kéo sự kiện từ các lịch đã chọn trong khoảng thời gian [timeMin, timeMax]
 */
export async function fetchGoogleEvents(calendars, selectedIds, year, month) {
  // Lấy rộng ra 3 tháng trước và 6 tháng sau để lướt lịch nhanh mà vẫn có sẵn dữ liệu offline
  const startRange = new Date(year, month - 4, 1);
  const endRange = new Date(year, month + 6, 0, 23, 59, 59);
  const timeMin = encodeURIComponent(startRange.toISOString());
  const timeMax = encodeURIComponent(endRange.toISOString());

  const targets = calendars.filter((c) => selectedIds.includes(c.id));
  if (targets.length === 0 && calendars.length > 0) {
    targets.push(calendars.find((c) => c.primary) || calendars[0]);
  }

  const allEvents = [];
  await Promise.all(targets.map(async (cal) => {
    const items = await gcalList(
      `${eventsPath(cal.id)}?singleEvents=true&orderBy=startTime&maxResults=2500&timeMin=${timeMin}&timeMax=${timeMax}`
    );
    for (const item of items) {
      if (item.status === 'cancelled') continue;
      allEvents.push(...normalizeGoogleEvent(item, cal));
    }
  }));

  allEvents.sort((a, b) => `${a.date} ${a.time || '00:00'}`.localeCompare(`${b.date} ${b.time || '00:00'}`));
  return allEvents;
}

/* ==================== ĐẨY GHI CHÚ LÊN GOOGLE CALENDAR ==================== */

function buildEventBody(note, isoDate) {
  const lunarTag = note.repeat === 'yearly_lunar'
    ? ` (ÂL ${note.lunarDay}/${note.lunarMonth})`
    : note.repeat === 'monthly_lunar'
      ? ` (ÂL ngày ${note.lunarDay})`
      : '';
  const [y, m, d] = isoDate.split('-').map(Number);
  const body = {
    summary: `${note.title}${lunarTag}`,
    description: note.description ? `${note.description}\n\n— ${APP_MARKER}` : APP_MARKER,
    reminders: {
      useDefault: false,
      overrides: [{ method: 'popup', minutes: getRemindMinutes(note) }]
    },
    extendedProperties: { private: { [NOTE_ID_PROP]: note.id } }
  };

  if (note.time) {
    const [hh, mm] = note.time.split(':').map(Number);
    body.start = { dateTime: new Date(y, m - 1, d, hh, mm).toISOString() };
    body.end = { dateTime: new Date(y, m - 1, d, hh + 1, mm).toISOString() };
  } else {
    const nextDt = new Date(y, m - 1, d + 1);
    body.start = { date: isoDate };
    body.end = { date: formatIsoDate(nextDt.getFullYear(), nextDt.getMonth() + 1, nextDt.getDate()) };
  }
  return body;
}

function getEventDate(item) {
  if (item.start?.date) return item.start.date;
  const dt = new Date(item.start?.dateTime);
  return formatIsoDate(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
}

const isGone = (err) => err.status === 404 || err.status === 410;

async function deleteEvents(calendarId, events) {
  for (const ev of events) {
    try {
      await gcalFetch(eventsPath(calendarId, ev.id), { method: 'DELETE' });
    } catch (err) {
      if (!isGone(err)) throw err; // Đã bị xóa trên Google từ trước thì coi như xong
    }
  }
}

/**
 * Sự kiện do bản 1.0 đẩy lên chưa gắn mã ghi chú: tìm lại từ ID sự kiện đầu tiên đã lưu.
 * Chỉ ghi chú lặp theo Âm lịch mới có thêm các sự kiện cùng tên ở những lần kế tiếp.
 */
async function listLegacyEvents(calendarId, firstEventId) {
  let first;
  try {
    first = await gcalFetch(eventsPath(calendarId, firstEventId));
  } catch (err) {
    if (isGone(err)) return [];
    throw err;
  }
  const isUntagged = (ev) => !ev.extendedProperties?.private?.[NOTE_ID_PROP];
  if (first.status === 'cancelled' || !isUntagged(first)) return [];
  if (!/ \(ÂL .+\)$/.test(first.summary || '')) return [first];

  const found = await gcalList(`${eventsPath(calendarId)}?singleEvents=true&q=${encodeURIComponent(first.summary)}`);
  const siblings = found.filter((ev) => ev.id !== first.id
    && ev.summary === first.summary
    && ev.description?.includes(APP_MARKER)
    && isUntagged(ev));
  return [first, ...siblings];
}

/** Mọi sự kiện trên Google thuộc về một ghi chú */
async function listNoteEvents(calendarId, noteId, firstEventId) {
  const filter = encodeURIComponent(`${NOTE_ID_PROP}=${noteId}`);
  const tagged = await gcalList(`${eventsPath(calendarId)}?singleEvents=true&privateExtendedProperty=${filter}`);
  if (!firstEventId || tagged.some((ev) => ev.id === firstEventId)) return tagged;
  return [...tagged, ...await listLegacyEvents(calendarId, firstEventId)];
}

/**
 * Làm cho sự kiện trên Google khớp với ghi chú: tạo phần còn thiếu, cập nhật phần đã có, gỡ phần thừa.
 * Gọi lại bao nhiêu lần cũng không sinh sự kiện trùng. Lần nhắc đã qua của ghi chú lặp được giữ nguyên.
 * @returns {{ eventIds: string[], syncedUntil: string | null }}
 */
export async function syncNoteToGoogleCalendar(calendarId, note, todayIso = getTodaySolar().iso) {
  const existing = await listNoteEvents(calendarId, note.id, note.gcalEventId);
  const isRecurring = Boolean(note.repeat) && note.repeat !== 'none';
  const dates = expandNoteOccurrences(note, todayIso, note.repeat === 'monthly_lunar' ? 1 : 3);

  const eventIds = [];
  for (const isoDate of dates) {
    const body = JSON.stringify(buildEventBody(note, isoDate));
    const match = existing.find((ev) => getEventDate(ev) === isoDate
      && Boolean(ev.start?.dateTime) === Boolean(note.time)
      && !eventIds.includes(ev.id));
    const saved = match
      ? await gcalFetch(eventsPath(calendarId, match.id), { method: 'PATCH', body })
      : await gcalFetch(eventsPath(calendarId), { method: 'POST', body });
    eventIds.push(match?.id || saved.id);
  }

  // Gỡ phần thừa sau cùng: nếu lỗi giữa chừng thì dư lời nhắc chứ không bị thiếu
  await deleteEvents(calendarId, existing.filter((ev) => !eventIds.includes(ev.id)
    && (!isRecurring || getEventDate(ev) >= todayIso)));

  return { eventIds, syncedUntil: dates.at(-1) || null };
}

/** Gỡ toàn bộ sự kiện của một ghi chú đã xóa */
export async function deleteNoteFromGoogleCalendar({ calendarId, noteId, eventId }) {
  try {
    await deleteEvents(calendarId, await listNoteEvents(calendarId, noteId, eventId));
  } catch (err) {
    if (!isGone(err)) throw err; // Lịch không còn tồn tại
  }
}
