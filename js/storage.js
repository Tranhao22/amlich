/**
 * Quản lý lưu trữ cục bộ (Offline-first):
 *  - Ghi chú theo ngày Dương / lặp lại theo ngày Âm
 *  - Cache sự kiện Google Calendar để xem khi mất mạng
 *  - Sự kiện nhập từ file .ics
 *  - Xuất / Nhập sao lưu JSON và file lịch .ics
 */

import { APP_CONFIG } from './config.js';
import {
  convertLunar2Solar,
  convertSolar2Lunar,
  formatIsoDate,
  getLunarMonthLength,
  getTodaySolar,
  parseIsoDate
} from './lunar.js';
import { expandRrule, parseIcsDate } from './rrule.js';

const KEYS = {
  NOTES: 'amlich_notes_v1',
  SETTINGS: 'amlich_settings_v1',
  GCAL_CACHE: 'amlich_gcal_cache_v1',
  GCAL_PENDING_DELETES: 'amlich_gcal_pending_deletes_v1',
  ICS_EVENTS: 'amlich_ics_events_v1'
};

export const NOTE_COLORS = [
  { id: 'crimson', hex: '#c83e3b', label: 'Đỏ son (Lễ / Giỗ)' },
  { id: 'amber', hex: '#d97706', label: 'Vàng hổ phách (Gia đình)' },
  { id: 'emerald', hex: '#0f766e', label: 'Xanh ngọc (Cá nhân)' },
  { id: 'indigo', hex: '#2563eb', label: 'Xanh lam (Công việc)' },
  { id: 'violet', hex: '#7c3aed', label: 'Tím (Kỷ niệm)' }
];

export const DEFAULT_SETTINGS = {
  theme: 'auto', // 'auto' | 'light' | 'dark'
  weekStartsOn: 1, // 1 = Thứ Hai, 0 = Chủ Nhật
  googleClientId: APP_CONFIG.DEFAULT_GOOGLE_CLIENT_ID || '',
  selectedCalendarIds: ['primary'],
  defaultWriteCalendarId: 'primary',
  notifyEnabled: false,
  notifyMung1Ram: true
};

function safeReadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function safeWriteJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (err) {
    console.error('Lỗi lưu localStorage:', err);
    return false;
  }
}

/**
 * Ghi dữ liệu người dùng tự tạo: phải lưu được, không thì báo lỗi rõ ràng.
 * Khi bộ nhớ đầy, bỏ cache Google Calendar trước vì phần đó đồng bộ lại được.
 */
function writeOrThrow(key, value) {
  if (safeWriteJson(key, value)) return;
  clearGCalCache();
  if (safeWriteJson(key, value)) return;
  throw new Error('Không lưu được: bộ nhớ trình duyệt đã đầy hoặc bị chặn. Hãy xuất sao lưu rồi xóa bớt dữ liệu.');
}

/* ==================== CÀI ĐẶT ==================== */

export function loadSettings() {
  const saved = safeReadJson(KEYS.SETTINGS, {});
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    googleClientId: saved.googleClientId || APP_CONFIG.DEFAULT_GOOGLE_CLIENT_ID || ''
  };
}

export function saveSettings(partial) {
  const next = { ...loadSettings(), ...partial };
  safeWriteJson(KEYS.SETTINGS, next);
  return next;
}

/* ==================== GHI CHÚ (NOTES) ==================== */

export function loadNotes() {
  const list = safeReadJson(KEYS.NOTES, []);
  return Array.isArray(list) ? list : [];
}

export function saveNotes(notes) {
  writeOrThrow(KEYS.NOTES, notes);
}

export function upsertNote(noteInput) {
  const notes = loadNotes();
  const now = Date.now();
  const { year, month, day } = parseIsoDate(noteInput.solarDate);
  const lunar = convertSolar2Lunar(day, month, year);
  const existing = notes.find((n) => n.id === noteInput.id);

  const normalized = {
    id: noteInput.id || `note_${now}_${Math.random().toString(36).slice(2, 7)}`,
    title: String(noteInput.title || '').trim(),
    description: String(noteInput.description || '').trim(),
    solarDate: noteInput.solarDate,
    solarDay: day,
    solarMonth: month,
    solarYear: year,
    lunarDay: noteInput.lunarDay ?? lunar.day,
    lunarMonth: noteInput.lunarMonth ?? lunar.month,
    lunarLeap: Boolean(noteInput.lunarLeap ?? lunar.isLeap),
    repeat: noteInput.repeat || 'none', // 'none' | 'yearly_solar' | 'yearly_lunar' | 'monthly_lunar'
    time: noteInput.time || '',
    remindMinutes: Number.isFinite(Number(noteInput.remindMinutes)) ? Number(noteInput.remindMinutes) : 30,
    color: noteInput.color || NOTE_COLORS[0].hex,
    // Giữ liên kết Google Calendar khi sửa ghi chú, đồng thời đánh dấu cần cập nhật lại sự kiện
    gcalEventId: noteInput.gcalEventId ?? existing?.gcalEventId ?? null,
    gcalCalendarId: noteInput.gcalCalendarId ?? existing?.gcalCalendarId ?? null,
    gcalPending: Boolean(noteInput.gcalPending ?? existing?.gcalCalendarId),
    createdAt: noteInput.createdAt || now,
    updatedAt: now
  };

  const idx = notes.findIndex((n) => n.id === normalized.id);
  if (idx >= 0) {
    notes[idx] = { ...notes[idx], ...normalized, createdAt: notes[idx].createdAt || now };
  } else {
    notes.push(normalized);
  }
  saveNotes(notes);
  return normalized;
}

/**
 * Cập nhật thông tin đồng bộ của ghi chú mà không coi là người dùng vừa sửa (giữ nguyên updatedAt)
 */
export function updateNoteFields(noteId, fields) {
  const notes = loadNotes().map((n) => (n.id === noteId ? { ...n, ...fields } : n));
  saveNotes(notes);
  return notes;
}

export function deleteNote(noteId) {
  const notes = loadNotes().filter((n) => n.id !== noteId);
  saveNotes(notes);
  return notes;
}

function matchesLunarDay(noteLunarDay, lunarInfo) {
  if (noteLunarDay === lunarInfo.day) return true;
  // Ghi chú ngày 30 nhưng tháng này thiếu (chỉ có 29 ngày) -> tính vào ngày 29
  return noteLunarDay === 30
    && lunarInfo.day === 29
    && getLunarMonthLength(lunarInfo.month, lunarInfo.year, lunarInfo.isLeap) === 29;
}

/**
 * Kiểm tra một ghi chú có xuất hiện vào ngày Dương (dd/mm/yy) và Âm (lunarInfo) không.
 * Đây là nơi duy nhất quyết định ngày lặp: lưới lịch, xuất .ics và đẩy Google Calendar đều dùng chung.
 */
export function doesNoteMatchDate(note, dd, mm, yy, lunarInfo) {
  if (note.repeat === 'yearly_solar') {
    if (note.solarDay === dd && note.solarMonth === mm) return true;
    // Ngày 29/2 ở năm không nhuận -> tính vào 28/2
    return note.solarDay === 29 && note.solarMonth === 2
      && dd === 28 && mm === 2
      && new Date(yy, 2, 0).getDate() === 28;
  }
  if (note.repeat === 'yearly_lunar') {
    if (note.lunarMonth !== lunarInfo.month || !matchesLunarDay(note.lunarDay, lunarInfo)) return false;
    // Ghi chú tạo trong tháng nhuận: theo tháng nhuận nếu năm đó có, còn lại theo tháng thường
    const useLeapMonth = Boolean(note.lunarLeap)
      && convertLunar2Solar(1, note.lunarMonth, lunarInfo.year, true) !== null;
    return lunarInfo.isLeap === useLeapMonth;
  }
  if (note.repeat === 'monthly_lunar') {
    return matchesLunarDay(note.lunarDay, lunarInfo);
  }
  return note.solarDate === formatIsoDate(yy, mm, dd);
}

/**
 * Lấy danh sách ghi chú của một ngày cụ thể
 */
export function getNotesForDate(notes, dd, mm, yy, lunarInfo) {
  return notes
    .filter((note) => doesNoteMatchDate(note, dd, mm, yy, lunarInfo))
    .sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'));
}

/**
 * Liệt kê các ngày Dương sắp tới của ghi chú, tính từ fromIso (mặc định hôm nay).
 * Dùng khi xuất file .ics hoặc đẩy sang Google Calendar.
 *  - Không lặp: đúng ngày của ghi chú
 *  - Lặp hàng năm: `years` lần kế tiếp
 *  - Lặp hàng tháng: mọi lần trong `years` năm tới, gồm cả tháng nhuận
 */
export function expandNoteOccurrences(note, fromIso = getTodaySolar().iso, years = 3) {
  if (note.repeat === 'none' || !note.repeat) return [note.solarDate];

  const from = parseIsoDate(fromIso);
  const isMonthly = note.repeat === 'monthly_lunar';
  const maxCount = isMonthly ? Infinity : years;
  // Ngày Âm lệch tối đa khoảng 1 tháng giữa các năm nên quét dư 1 năm cho đủ số lần
  const end = new Date(from.year + years + (isMonthly ? 0 : 1), from.month - 1, from.day);

  const dates = [];
  for (let cur = new Date(from.year, from.month - 1, from.day); cur < end && dates.length < maxCount; cur.setDate(cur.getDate() + 1)) {
    const d = cur.getDate();
    const m = cur.getMonth() + 1;
    const y = cur.getFullYear();
    if (doesNoteMatchDate(note, d, m, y, convertSolar2Lunar(d, m, y))) {
      dates.push(formatIsoDate(y, m, d));
    }
  }
  return dates;
}

/* ==================== THỜI GIAN NHẮC ==================== */

export const TIMED_REMIND_OPTIONS = [
  { value: 0, label: 'Đúng giờ' },
  { value: 15, label: '15 phút' },
  { value: 30, label: '30 phút' },
  { value: 60, label: '1 tiếng' },
  { value: 1440, label: '1 ngày trước' }
];

// Ghi chú cả ngày bắt đầu lúc 00:00, Google Calendar chỉ nhận số phút TRƯỚC mốc này
export const ALL_DAY_REMIND_OPTIONS = [
  { value: 240, label: '20:00 tối hôm trước' },
  { value: 960, label: '08:00 sáng hôm trước' },
  { value: 2400, label: '08:00 sáng, trước 2 ngày' }
];

/**
 * Số phút nhắc trước thực tế. Ghi chú cả ngày lưu từ bản cũ (ví dụ 30 phút = 23:30 đêm trước)
 * được quy về mốc giờ hợp lý.
 */
export function getRemindMinutes({ time, remindMinutes }) {
  const minutes = Number(remindMinutes ?? 30);
  if (time || ALL_DAY_REMIND_OPTIONS.some((o) => o.value === minutes)) return minutes;
  return minutes >= 1440 ? 960 : 240;
}

/* ==================== GOOGLE CALENDAR CACHE ==================== */

export function loadGCalCache() {
  return safeReadJson(KEYS.GCAL_CACHE, {
    calendars: [],
    events: [],
    lastSyncAt: null,
    userEmail: ''
  });
}

/** Trả về cache mới để dùng tiếp ngay cả khi không ghi được xuống bộ nhớ */
export function saveGCalCache(cache) {
  const next = { ...loadGCalCache(), ...cache };
  safeWriteJson(KEYS.GCAL_CACHE, next);
  return next;
}

export function clearGCalCache() {
  localStorage.removeItem(KEYS.GCAL_CACHE);
}

/* ==================== HÀNG ĐỢI XÓA TRÊN GOOGLE CALENDAR ==================== */

export function loadPendingGCalDeletes() {
  const list = safeReadJson(KEYS.GCAL_PENDING_DELETES, []);
  return Array.isArray(list) ? list : [];
}

/** Ghi nhớ ghi chú vừa xóa để gỡ sự kiện tương ứng ở lần đồng bộ kế tiếp */
export function queueGCalDelete(note) {
  const list = loadPendingGCalDeletes().filter((x) => x.noteId !== note.id);
  list.push({ noteId: note.id, calendarId: note.gcalCalendarId || 'primary', eventId: note.gcalEventId || null });
  writeOrThrow(KEYS.GCAL_PENDING_DELETES, list);
}

export function removePendingGCalDelete(noteId) {
  safeWriteJson(KEYS.GCAL_PENDING_DELETES, loadPendingGCalDeletes().filter((x) => x.noteId !== noteId));
}

/* ==================== SỰ KIỆN FILE .ICS ==================== */

export function loadIcsEvents() {
  const list = safeReadJson(KEYS.ICS_EVENTS, []);
  return Array.isArray(list) ? list : [];
}

export function saveIcsEvents(events) {
  writeOrThrow(KEYS.ICS_EVENTS, events);
}

/** Gộp sự kiện mới nhập; sự kiện trùng UID được thay bằng bản mới nên nhập lại không bị nhân đôi */
export function mergeIcsEvents(existing, incoming) {
  const uidOf = (ev) => ev.uid || ev.id;
  const incomingUids = new Set(incoming.map(uidOf));
  return [...existing.filter((ev) => !incomingUids.has(uidOf(ev))), ...incoming];
}

/* ==================== XUẤT / NHẬP JSON & ICS ==================== */

export function exportBackupJson() {
  const payload = {
    app: APP_CONFIG.APP_NAME,
    version: APP_CONFIG.APP_VERSION,
    exportedAt: new Date().toISOString(),
    notes: loadNotes(),
    icsEvents: loadIcsEvents()
  };
  return JSON.stringify(payload, null, 2);
}

export function importBackupJson(jsonText) {
  const data = JSON.parse(jsonText);
  if (!data || !Array.isArray(data.notes)) {
    throw new Error('File JSON không đúng định dạng sao lưu của Lịch Âm Dương.');
  }
  const existing = loadNotes();
  const map = new Map(existing.map((n) => [n.id, n]));
  let importedCount = 0;
  let keptCount = 0;
  for (const item of data.notes) {
    if (!item || !item.title || !item.solarDate) continue;
    const id = item.id || `imp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const current = map.get(id);
    if (current && (current.updatedAt || 0) >= (item.updatedAt || 0)) {
      keptCount++; // Bản trên máy mới hơn hoặc y hệt -> giữ nguyên
      continue;
    }
    map.set(id, { ...item, id });
    importedCount++;
  }
  const merged = Array.from(map.values());
  saveNotes(merged);

  const icsEvents = Array.isArray(data.icsEvents) ? data.icsEvents.filter((ev) => ev?.title && ev?.date) : [];
  if (icsEvents.length > 0) {
    saveIcsEvents(mergeIcsEvents(loadIcsEvents(), icsEvents));
  }
  return { importedCount, keptCount, icsCount: icsEvents.length, totalNotes: merged.length };
}

function escapeIcsText(str) {
  return String(str || '')
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

/**
 * Xuất toàn bộ ghi chú (kể cả ghi chú lặp Âm lịch cho N năm tới) thành file .ics chuẩn RFC 5545
 */
export function exportNotesToIcs(notes, yearsAhead = 3, fromIso = getTodaySolar().iso) {
  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Lich Am Duong Gia Dinh//PWA//VI',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:Lịch Âm Dương & Ghi Chú Gia Đình'
  ];

  for (const note of notes) {
    const isRecurring = Boolean(note.repeat) && note.repeat !== 'none';
    const occurrences = expandNoteOccurrences(note, fromIso, yearsAhead);
    occurrences.forEach((isoDate) => {
      const dt = parseIsoDate(isoDate);
      const compactDate = isoDate.replace(/-/g, '');
      // UID gắn với ngày để lần xuất sau nạp lại không bị trùng hay ghi đè nhầm năm khác
      const uid = `${note.id}${isRecurring ? `-${compactDate}` : ''}@amlich-pwa`;
      lines.push('BEGIN:VEVENT');
      lines.push(`UID:${uid}`);
      lines.push(`DTSTAMP:${nowStamp}`);

      if (note.time) {
        const [hh, mm] = note.time.split(':').map(Number);
        const endDt = new Date(dt.year, dt.month - 1, dt.day, hh + 1, mm);
        const endDate = formatIsoDate(endDt.getFullYear(), endDt.getMonth() + 1, endDt.getDate()).replace(/-/g, '');
        const endTime = `${String(endDt.getHours()).padStart(2, '0')}${String(endDt.getMinutes()).padStart(2, '0')}00`;
        lines.push(`DTSTART:${compactDate}T${note.time.replace(':', '')}00`);
        lines.push(`DTEND:${endDate}T${endTime}`);
      } else {
        const nextDt = new Date(dt.year, dt.month - 1, dt.day + 1);
        const nextCompact = formatIsoDate(nextDt.getFullYear(), nextDt.getMonth() + 1, nextDt.getDate()).replace(/-/g, '');
        lines.push(`DTSTART;VALUE=DATE:${compactDate}`);
        lines.push(`DTEND;VALUE=DATE:${nextCompact}`);
      }

      const suffix = note.repeat === 'yearly_lunar'
        ? ` (Âm lịch ${note.lunarDay}/${note.lunarMonth})`
        : note.repeat === 'monthly_lunar'
          ? ` (Âm lịch ngày ${note.lunarDay})`
          : '';
      lines.push(`SUMMARY:${escapeIcsText(note.title + suffix)}`);
      if (note.description) {
        lines.push(`DESCRIPTION:${escapeIcsText(note.description)}`);
      }
      const remindMinutes = getRemindMinutes(note);
      lines.push('BEGIN:VALARM');
      lines.push(remindMinutes > 0 ? `TRIGGER:-PT${remindMinutes}M` : 'TRIGGER:PT0M');
      lines.push('ACTION:DISPLAY');
      lines.push(`DESCRIPTION:${escapeIcsText(note.title)}`);
      lines.push('END:VALARM');
      lines.push('END:VEVENT');
    });
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

const ICS_UNESCAPE = { n: '\n', N: '\n' };

function unescapeIcsText(val) {
  return val.replace(/\\([nN,;\\])/g, (_, ch) => ICS_UNESCAPE[ch] ?? ch);
}

/** Đọc các khối VEVENT thô, bỏ qua khối con như VALARM để không lẫn mô tả chuông vào mô tả sự kiện */
function readVevents(icsText) {
  // Nối các dòng gập (RFC 5545 folded lines)
  const lines = String(icsText || '').replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  const vevents = [];
  let current = null;
  let nestedDepth = 0;

  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') {
      current = { exdates: [] };
      nestedDepth = 0;
      continue;
    }
    if (!current) continue;
    if (line === 'END:VEVENT') {
      vevents.push(current);
      current = null;
      continue;
    }
    if (line.startsWith('BEGIN:')) nestedDepth++;
    if (nestedDepth > 0) {
      if (line.startsWith('END:')) nestedDepth--;
      continue;
    }

    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const propKey = line.slice(0, colonIdx).split(';')[0].toUpperCase();
    const propVal = line.slice(colonIdx + 1);

    if (propKey === 'UID') current.uid = propVal.trim();
    else if (propKey === 'SUMMARY') current.title = unescapeIcsText(propVal);
    else if (propKey === 'DESCRIPTION') current.description = unescapeIcsText(propVal);
    else if (propKey === 'LOCATION') current.location = unescapeIcsText(propVal);
    else if (propKey === 'DTSTART') current.start = parseIcsDate(propVal);
    else if (propKey === 'RRULE') current.rrule = propVal;
    else if (propKey === 'STATUS') current.cancelled = propVal.trim().toUpperCase() === 'CANCELLED';
    else if (propKey === 'RECURRENCE-ID') current.recurrenceDate = parseIcsDate(propVal)?.date;
    else if (propKey === 'EXDATE') {
      current.exdates.push(...propVal.split(',').map((v) => parseIcsDate(v)?.date).filter(Boolean));
    }
  }
  return vevents;
}

/**
 * Phân tích file .ics (Google Calendar / Apple Calendar export) thành danh sách sự kiện hiển thị xen kẽ.
 * Sự kiện lặp được khai triển từ 1 năm trước tới 2 năm sau todayIso.
 * Luật lặp chưa hỗ trợ thì chỉ lấy lần đầu và đánh dấu recurrencePartial.
 */
export function parseIcsText(icsText, calendarName = 'Lịch .ics đã nhập', todayIso = getTodaySolar().iso) {
  const vevents = readVevents(icsText);
  const today = parseIsoDate(todayIso);
  const range = {
    fromIso: formatIsoDate(today.year - 1, today.month, 1),
    toIso: formatIsoDate(today.year + 2, today.month, 28)
  };

  // Lần lặp đã được dời/sửa riêng (RECURRENCE-ID) thì bỏ khỏi chuỗi gốc
  const movedDates = new Set(vevents.filter((ev) => ev.recurrenceDate).map((ev) => `${ev.uid}|${ev.recurrenceDate}`));

  const events = [];
  for (const ev of vevents) {
    if (!ev.start || !ev.title || ev.cancelled) continue;
    const uid = ev.uid || `ics_${ev.start.date}_${ev.start.time}_${ev.title}`;

    let dates = [ev.start.date];
    let recurrencePartial = false;
    if (ev.rrule) {
      const expanded = expandRrule(ev.start.date, ev.rrule, range);
      recurrencePartial = expanded === null;
      if (expanded) {
        dates = expanded.filter((d) => !ev.exdates.includes(d) && !movedDates.has(`${ev.uid}|${d}`));
      }
    }

    for (const date of dates) {
      events.push({
        id: ev.rrule || ev.recurrenceDate ? `${uid}_${date}` : uid,
        uid,
        title: ev.title,
        description: ev.description || '',
        location: ev.location || '',
        date,
        time: ev.start.time,
        allDay: ev.start.allDay,
        calendarName,
        color: '#0284c7',
        source: 'ics',
        ...(recurrencePartial ? { recurrencePartial } : {})
      });
    }
  }
  return events;
}
