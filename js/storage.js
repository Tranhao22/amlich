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
  parseIsoDate
} from './lunar.js';

const KEYS = {
  NOTES: 'amlich_notes_v1',
  SETTINGS: 'amlich_settings_v1',
  GCAL_CACHE: 'amlich_gcal_cache_v1',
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
  safeWriteJson(KEYS.NOTES, notes);
}

export function upsertNote(noteInput) {
  const notes = loadNotes();
  const now = Date.now();
  const { year, month, day } = parseIsoDate(noteInput.solarDate);
  const lunar = convertSolar2Lunar(day, month, year);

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
    gcalEventId: noteInput.gcalEventId || null,
    gcalCalendarId: noteInput.gcalCalendarId || null,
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

export function deleteNote(noteId) {
  const notes = loadNotes().filter((n) => n.id !== noteId);
  saveNotes(notes);
  return notes;
}

/**
 * Kiểm tra một ghi chú có xuất hiện vào ngày Dương (dd/mm/yy) và Âm (lunarInfo) không
 */
export function doesNoteMatchDate(note, dd, mm, yy, lunarInfo) {
  const iso = formatIsoDate(yy, mm, dd);
  if (note.repeat === 'none' || !note.repeat) {
    return note.solarDate === iso;
  }
  if (note.repeat === 'yearly_solar') {
    return note.solarDay === dd && note.solarMonth === mm;
  }
  if (note.repeat === 'yearly_lunar') {
    if (lunarInfo.isLeap && !note.lunarLeap) return false;
    if (note.lunarMonth !== lunarInfo.month) return false;
    if (note.lunarDay === lunarInfo.day) return true;
    // Nếu ngày giỗ/ghi chú rơi vào mùng 30 nhưng năm nay tháng đó thiếu (chỉ có 29 ngày) -> hiển thị vào ngày 29
    if (note.lunarDay === 30 && lunarInfo.day === 29) {
      const len = getLunarMonthLength(lunarInfo.month, lunarInfo.year, lunarInfo.isLeap);
      return len === 29;
    }
    return false;
  }
  if (note.repeat === 'monthly_lunar') {
    if (note.lunarDay === lunarInfo.day) return true;
    if (note.lunarDay === 30 && lunarInfo.day === 29) {
      const len = getLunarMonthLength(lunarInfo.month, lunarInfo.year, lunarInfo.isLeap);
      return len === 29;
    }
    return false;
  }
  return false;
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
 * Quy đổi ghi chú (đặc biệt ghi chú lặp theo Âm lịch) ra danh sách ngày Dương cụ thể cho N năm tới
 * Dùng khi xuất file .ics hoặc đẩy sang Google Calendar
 */
export function expandNoteOccurrences(note, startYear = new Date().getFullYear(), yearsCount = 3) {
  const dates = [];
  if (note.repeat === 'none' || !note.repeat) {
    dates.push(note.solarDate);
    return dates;
  }

  if (note.repeat === 'yearly_solar') {
    for (let y = startYear; y < startYear + yearsCount; y++) {
      const maxDay = new Date(y, note.solarMonth, 0).getDate();
      const d = Math.min(note.solarDay, maxDay);
      dates.push(formatIsoDate(y, note.solarMonth, d));
    }
    return dates;
  }

  if (note.repeat === 'yearly_lunar') {
    for (let ly = startYear; ly < startYear + yearsCount; ly++) {
      const len = getLunarMonthLength(note.lunarMonth, ly, false);
      if (!len) continue;
      const d = Math.min(note.lunarDay, len);
      const solar = convertLunar2Solar(d, note.lunarMonth, ly, false);
      if (solar) {
        dates.push(formatIsoDate(solar.year, solar.month, solar.day));
      }
    }
    return dates;
  }

  if (note.repeat === 'monthly_lunar') {
    for (let ly = startYear; ly < startYear + Math.min(yearsCount, 2); ly++) {
      for (let lm = 1; lm <= 12; lm++) {
        const len = getLunarMonthLength(lm, ly, false);
        if (!len) continue;
        const d = Math.min(note.lunarDay, len);
        const solar = convertLunar2Solar(d, lm, ly, false);
        if (solar) {
          dates.push(formatIsoDate(solar.year, solar.month, solar.day));
        }
      }
    }
    return dates;
  }

  return dates;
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

export function saveGCalCache(cache) {
  safeWriteJson(KEYS.GCAL_CACHE, {
    ...loadGCalCache(),
    ...cache
  });
}

export function clearGCalCache() {
  localStorage.removeItem(KEYS.GCAL_CACHE);
}

/* ==================== SỰ KIỆN FILE .ICS ==================== */

export function loadIcsEvents() {
  const list = safeReadJson(KEYS.ICS_EVENTS, []);
  return Array.isArray(list) ? list : [];
}

export function saveIcsEvents(events) {
  safeWriteJson(KEYS.ICS_EVENTS, events);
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
  for (const item of data.notes) {
    if (!item || !item.title || !item.solarDate) continue;
    const id = item.id || `imp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    map.set(id, { ...item, id });
    importedCount++;
  }
  const merged = Array.from(map.values());
  saveNotes(merged);
  return { importedCount, totalNotes: merged.length };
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
export function exportNotesToIcs(notes, yearsAhead = 3) {
  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const startYear = new Date().getFullYear();
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Lich Am Duong Gia Dinh//PWA//VI',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:Lịch Âm Dương & Ghi Chú Gia Đình'
  ];

  for (const note of notes) {
    const occurrences = expandNoteOccurrences(note, startYear, yearsAhead);
    occurrences.forEach((isoDate, idx) => {
      const compactDate = isoDate.replace(/-/g, '');
      const uid = `${note.id}-${idx}@amlich-pwa`;
      lines.push('BEGIN:VEVENT');
      lines.push(`UID:${uid}`);
      lines.push(`DTSTAMP:${nowStamp}`);

      if (note.time) {
        const [hh, mm] = note.time.split(':').map((x) => String(x || '00').padStart(2, '0'));
        const endHour = String(Math.min(23, Number(hh) + 1)).padStart(2, '0');
        lines.push(`DTSTART:${compactDate}T${hh}${mm}00`);
        lines.push(`DTEND:${compactDate}T${endHour}${mm}00`);
      } else {
        const dt = parseIsoDate(isoDate);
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
      if (note.remindMinutes > 0) {
        lines.push('BEGIN:VALARM');
        lines.push(`TRIGGER:-PT${note.remindMinutes}M`);
        lines.push('ACTION:DISPLAY');
        lines.push(`DESCRIPTION:${escapeIcsText(note.title)}`);
        lines.push('END:VALARM');
      }
      lines.push('END:VEVENT');
    });
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

/**
 * Phân tích file .ics (Google Calendar / Apple Calendar export) thành danh sách sự kiện hiển thị xen kẽ
 */
export function parseIcsText(icsText, calendarName = 'Lịch .ics đã nhập') {
  // Nối các dòng gập (RFC 5545 folded lines)
  const unfolded = String(icsText || '').replace(/\r?\n[ \t]/g, '');
  const lines = unfolded.split(/\r?\n/);
  const events = [];
  let current = null;

  const unescape = (val) => val
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\');

  const parseIcsDate = (rawVal) => {
    const clean = rawVal.trim();
    const dateOnly = /^(\d{4})(\d{2})(\d{2})$/.exec(clean);
    if (dateOnly) {
      return {
        date: `${dateOnly[1]}-${dateOnly[2]}-${dateOnly[3]}`,
        time: '',
        allDay: true
      };
    }
    const dateTime = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/.exec(clean);
    if (dateTime) {
      if (dateTime[7] === 'Z') {
        const dt = new Date(Date.UTC(
          Number(dateTime[1]), Number(dateTime[2]) - 1, Number(dateTime[3]),
          Number(dateTime[4]), Number(dateTime[5]), Number(dateTime[6])
        ));
        return {
          date: formatIsoDate(dt.getFullYear(), dt.getMonth() + 1, dt.getDate()),
          time: `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`,
          allDay: false
        };
      }
      return {
        date: `${dateTime[1]}-${dateTime[2]}-${dateTime[3]}`,
        time: `${dateTime[4]}:${dateTime[5]}`,
        allDay: false
      };
    }
    return null;
  };

  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') {
      current = {};
      continue;
    }
    if (line === 'END:VEVENT') {
      if (current && current.startDate && current.title) {
        events.push({
          id: current.uid || `ics_${events.length}_${current.startDate}`,
          title: current.title,
          description: current.description || '',
          location: current.location || '',
          date: current.startDate,
          time: current.startTime || '',
          allDay: Boolean(current.allDay),
          calendarName,
          color: '#0284c7',
          source: 'ics'
        });
      }
      current = null;
      continue;
    }
    if (!current) continue;

    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const propKey = line.slice(0, colonIdx).split(';')[0].toUpperCase();
    const propVal = line.slice(colonIdx + 1);

    if (propKey === 'UID') current.uid = propVal.trim();
    else if (propKey === 'SUMMARY') current.title = unescape(propVal);
    else if (propKey === 'DESCRIPTION') current.description = unescape(propVal);
    else if (propKey === 'LOCATION') current.location = unescape(propVal);
    else if (propKey === 'DTSTART') {
      const parsed = parseIcsDate(propVal);
      if (parsed) {
        current.startDate = parsed.date;
        current.startTime = parsed.time;
        current.allDay = parsed.allDay;
      }
    }
  }
  return events;
}
