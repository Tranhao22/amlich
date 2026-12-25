/**
 * Bộ điều phối chính của ứng dụng Lịch Âm Dương & Ghi Chú Gia Đình (PWA)
 */

import {
  convertLunar2Solar,
  convertSolar2Lunar,
  formatIsoDate,
  getDayDetails,
  getLeapMonthOfYear,
  getTodaySolar,
  getYearCanChi,
  parseIsoDate
} from './lunar.js';

import {
  NOTE_COLORS,
  clearGCalCache,
  deleteNote,
  exportBackupJson,
  exportNotesToIcs,
  getNotesForDate,
  importBackupJson,
  loadGCalCache,
  loadIcsEvents,
  loadNotes,
  loadSettings,
  parseIcsText,
  saveGCalCache,
  saveIcsEvents,
  saveSettings,
  upsertNote
} from './storage.js';

import {
  fetchGoogleCalendars,
  fetchGoogleEvents,
  isGoogleSignedIn,
  pushNoteToGoogleCalendar,
  signInGoogle,
  signOutGoogle
} from './gcal.js';

import {
  buildDailyReminders,
  checkAndTriggerNotifications,
  isNotificationSupported,
  requestNotificationPermission
} from './notifications.js';

/* ==================== TRẠNG THÁI ỨNG DỤNG ==================== */

const today = getTodaySolar();

const state = {
  viewYear: today.year,
  viewMonth: today.month, // 1..12
  selectedIso: today.iso,
  settings: loadSettings(),
  notes: loadNotes(),
  gcalCache: loadGCalCache(),
  icsEvents: loadIcsEvents(),
  isSyncingGCal: false,
  selectedNoteColor: NOTE_COLORS[0].hex,
  deferredInstallPrompt: null,
  convMode: 's2l',
  convResolvedIso: today.iso
};

/* ==================== TIỆN ÍCH CHUNG ==================== */

const $ = (id) => document.getElementById(id);

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(message, type = 'info') {
  const container = $('toastContainer');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s';
    setTimeout(() => el.remove(), 260);
  }, 3200);
}

function downloadTextFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getAllExternalEvents() {
  const gcalEvents = Array.isArray(state.gcalCache.events) ? state.gcalCache.events : [];
  const icsEvents = Array.isArray(state.icsEvents) ? state.icsEvents : [];
  return [...gcalEvents, ...icsEvents];
}

function openModal(id) {
  $(id)?.classList.remove('hidden');
}

function closeModal(id) {
  $(id)?.classList.add('hidden');
}

function applyTheme() {
  document.documentElement.dataset.theme = state.settings.theme || 'auto';
}

/* ==================== RENDER: THANH NHẮC VIỆC ==================== */

function renderReminderStrip() {
  const strip = $('reminderStrip');
  const reminders = buildDailyReminders({
    notes: state.notes,
    externalEvents: getAllExternalEvents(),
    notifyMung1Ram: state.settings.notifyMung1Ram
  });

  if (reminders.length === 0) {
    strip.classList.add('hidden');
    strip.innerHTML = '';
    return;
  }

  strip.classList.remove('hidden');
  strip.innerHTML = `
    <span class="small muted" style="font-weight:700;white-space:nowrap;">Nhắc việc:</span>
    ${reminders.slice(0, 8).map((r) => `
      <button type="button" class="reminder-chip" data-jump-iso="${escapeHtml(r.date)}">
        <span class="reminder-chip-dot" style="background:${escapeHtml(r.color)}"></span>
        <strong>${escapeHtml(r.dayLabel)}${r.time ? ` ${escapeHtml(r.time)}` : ''}:</strong>
        <span>${escapeHtml(r.title)}</span>
      </button>
    `).join('')}
  `;

  strip.querySelectorAll('[data-jump-iso]').forEach((btn) => {
    btn.addEventListener('click', () => {
      jumpToIsoDate(btn.dataset.jumpIso);
    });
  });
}

/* ==================== RENDER: LƯỚI LỊCH THÁNG ÂM - DƯƠNG ==================== */

function renderWeekdayHeader() {
  const header = $('weekdayHeader');
  const labels = state.settings.weekStartsOn === 0
    ? [
      { label: 'CN', sun: true }, { label: 'T2' }, { label: 'T3' },
      { label: 'T4' }, { label: 'T5' }, { label: 'T6' }, { label: 'T7' }
    ]
    : [
      { label: 'T2' }, { label: 'T3' }, { label: 'T4' }, { label: 'T5' },
      { label: 'T6' }, { label: 'T7' }, { label: 'CN', sun: true }
    ];

  header.innerHTML = labels
    .map((d) => `<div class="weekday-cell${d.sun ? ' is-sunday' : ''}">${d.label}</div>`)
    .join('');
}

function renderCalendarGrid() {
  const year = state.viewYear;
  const month = state.viewMonth;
  $('currentMonthLabel').textContent = `Tháng ${month}, ${year}`;

  const daysInMonth = new Date(year, month, 0).getDate();
  const firstLunar = convertSolar2Lunar(1, month, year);
  const lastLunar = convertSolar2Lunar(daysInMonth, month, year);

  const firstMonthStr = `${firstLunar.month}${firstLunar.isLeap ? ' nhuận' : ''}`;
  const lastMonthStr = `${lastLunar.month}${lastLunar.isLeap ? ' nhuận' : ''}`;
  const rangeText = firstLunar.year === lastLunar.year
    ? (firstMonthStr === lastMonthStr
      ? `Tháng ${firstMonthStr} năm ${getYearCanChi(firstLunar.year)}`
      : `Tháng ${firstMonthStr} – ${lastMonthStr} năm ${getYearCanChi(lastLunar.year)}`)
    : `Tháng ${firstMonthStr} (${getYearCanChi(firstLunar.year)}) – ${lastMonthStr} (${getYearCanChi(lastLunar.year)})`;
  $('lunarMonthRange').textContent = rangeText;

  // Chuẩn bị map sự kiện Google Calendar / ICS theo ngày để tra nhanh O(1)
  const extByDate = new Map();
  for (const ev of getAllExternalEvents()) {
    if (!extByDate.has(ev.date)) extByDate.set(ev.date, []);
    extByDate.get(ev.date).push(ev);
  }

  const firstDow = new Date(year, month - 1, 1).getDay(); // 0=CN..6=T7
  const offset = state.settings.weekStartsOn === 0
    ? firstDow
    : (firstDow === 0 ? 6 : firstDow - 1);

  const totalCells = Math.ceil((offset + daysInMonth) / 7) * 7;
  const todayIso = getTodaySolar().iso;
  const grid = $('calendarGrid');
  const fragment = document.createDocumentFragment();

  for (let i = 0; i < totalCells; i++) {
    const cellDate = new Date(year, month - 1, 1 - offset + i);
    const cYear = cellDate.getFullYear();
    const cMonth = cellDate.getMonth() + 1;
    const cDay = cellDate.getDate();
    const iso = formatIsoDate(cYear, cMonth, cDay);
    const isOtherMonth = cMonth !== month;
    const isToday = iso === todayIso;
    const isSelected = iso === state.selectedIso;

    const details = getDayDetails(cDay, cMonth, cYear);
    const dayNotes = getNotesForDate(state.notes, cDay, cMonth, cYear, details.lunar);
    const dayExt = extByDate.get(iso) || [];
    const majorHoliday = details.holidays.find((h) => h.major);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = [
      'day-cell',
      isOtherMonth ? 'other-month' : '',
      isToday ? 'is-today' : '',
      isSelected ? 'is-selected' : '',
      details.solar.dow === 0 ? 'is-sunday' : '',
      majorHoliday ? 'has-major-holiday' : ''
    ].filter(Boolean).join(' ');
    btn.dataset.iso = iso;

    const isSpecialLunar = details.lunar.isMung1 || details.lunar.isRam;
    const lunarBadgeText = details.lunar.isMung1
      ? `M1/${details.lunar.month}${details.lunar.isLeap ? 'N' : ''}`
      : details.lunar.isRam
        ? `Rằm`
        : details.lunar.shortLabel;

    // Xây dựng danh sách preview cho desktop & chấm tròn cho mobile
    const previewItems = [];
    if (majorHoliday) {
      previewItems.push({ label: majorHoliday.name, isHoliday: true, color: '#b92b27' });
    }
    for (const n of dayNotes) {
      previewItems.push({
        label: `${n.time ? n.time + ' ' : ''}${n.title}`,
        color: n.color || '#d97706'
      });
    }
    for (const ev of dayExt) {
      previewItems.push({
        label: `${ev.time ? ev.time + ' ' : ''}${ev.title}`,
        color: ev.color || '#2563eb'
      });
    }

    const maxPills = 2;
    const visiblePills = previewItems.slice(0, maxPills);
    const hiddenCount = Math.max(0, previewItems.length - maxPills);

    btn.innerHTML = `
      <div class="day-top-row">
        <span class="solar-num">${cDay}</span>
        <span class="lunar-num${isSpecialLunar ? ' special' : ''}">${escapeHtml(lunarBadgeText)}</span>
      </div>
      ${details.quality.isHoangDao ? '<span class="hoang-dao-star" title="Ngày Hoàng đạo">✦</span>' : ''}
      <div class="cell-events">
        ${visiblePills.map((p) => p.isHoliday
          ? `<span class="cell-pill is-holiday">${escapeHtml(p.label)}</span>`
          : `<span class="cell-pill" style="background:${escapeHtml(p.color)}">${escapeHtml(p.label)}</span>`
        ).join('')}
        ${hiddenCount > 0 ? `<span class="cell-more">+${hiddenCount} khác</span>` : ''}
      </div>
      <div class="cell-dots-mobile">
        ${previewItems.slice(0, 4).map((p) => `<span class="cell-dot" style="background:${escapeHtml(p.color)}"></span>`).join('')}
      </div>
    `;

    btn.addEventListener('click', () => {
      state.selectedIso = iso;
      if (isOtherMonth) {
        state.viewYear = cYear;
        state.viewMonth = cMonth;
        renderAll();
      } else {
        renderCalendarGrid();
        renderSelectedDayPanel();
      }
    });

    fragment.appendChild(btn);
  }

  grid.innerHTML = '';
  grid.appendChild(fragment);
}

/* ==================== RENDER: CHI TIẾT NGÀY & SỰ KIỆN XEN KẼ ==================== */

function renderSelectedDayPanel() {
  const { year, month, day } = parseIsoDate(state.selectedIso);
  const info = getDayDetails(day, month, year);

  const hero = $('dayHeroCard');
  hero.innerHTML = `
    <div class="hero-top">
      <div class="hero-solar-box">
        <div class="hero-day-big">${String(day).padStart(2, '0')}</div>
        <div class="hero-solar-meta">
          <h2>${escapeHtml(info.solar.dowName)}</h2>
          <p>Tháng ${month} năm ${year}</p>
        </div>
      </div>
      <div class="hero-lunar-badge">
        <div class="hero-lunar-date">${info.lunar.day}/${info.lunar.monthText} ÂL</div>
        <div class="hero-lunar-year">Năm ${escapeHtml(info.canChi.year)}</div>
      </div>
    </div>

    ${info.holidays.length > 0 || info.lunar.isMung1 || info.lunar.isRam ? `
      <div class="hero-holidays">
        ${info.lunar.isMung1 ? '<span class="holiday-tag">🌑 Mùng 1 Âm lịch</span>' : ''}
        ${info.lunar.isRam ? '<span class="holiday-tag">🌕 Ngày Rằm (15 Âm lịch)</span>' : ''}
        ${info.holidays.map((h) => `<span class="holiday-tag">${h.type === 'lunar' ? '🏮' : '🎉'} ${escapeHtml(h.name)}</span>`).join('')}
      </div>
    ` : ''}

    <div class="hero-meta-grid">
      <div class="meta-item">
        <span class="meta-label">Can Chi ngày</span>
        <span class="meta-val">${escapeHtml(info.canChi.day)}</span>
      </div>
      <div class="meta-item">
        <span class="meta-label">Can Chi tháng</span>
        <span class="meta-val">${escapeHtml(info.canChi.month)}</span>
      </div>
      <div class="meta-item">
        <span class="meta-label">Tiết khí</span>
        <span class="meta-val">${escapeHtml(info.solarTerm.name)}${info.solarTerm.isStart ? ' (Bắt đầu)' : ''}</span>
      </div>
      <div class="meta-item">
        <span class="meta-label">Trực / Ngày</span>
        <span class="meta-val ${info.quality.isHoangDao ? 'good' : 'bad'}">${escapeHtml(info.quality.label)}</span>
      </div>
    </div>

    <details class="gio-details">
      <summary>✦ Xem 6 Giờ Hoàng Đạo trong ngày</summary>
      <div class="gio-chips">
        ${info.gioHoangDao.map((g) => `<span class="gio-chip">${escapeHtml(g.label)}</span>`).join('')}
      </div>
    </details>
  `;

  $('selectedDateSub').textContent = `${day}/${month}/${year} (${info.lunar.day}/${info.lunar.monthText} Âm lịch)`;

  const dayNotes = getNotesForDate(state.notes, day, month, year, info.lunar);
  const dayExternal = getAllExternalEvents().filter((ev) => ev.date === state.selectedIso);

  const combined = [
    ...dayNotes.map((n) => ({ kind: 'note', time: n.time || '', sortKey: n.time || '00:00', data: n })),
    ...dayExternal.map((ev) => ({ kind: 'ext', time: ev.time || '', sortKey: ev.time || '00:00', data: ev }))
  ].sort((a, b) => a.sortKey.localeCompare(b.sortKey));

  const listEl = $('dayEventsList');
  if (combined.length === 0) {
    listEl.innerHTML = `
      <div class="empty-state">
        Chưa có ghi chú hay sự kiện Google Calendar nào trong ngày này.<br>
        Bấm <strong>+ Thêm ghi chú</strong> để lưu lịch hoặc tạo ngày giỗ lặp theo Âm lịch.
      </div>
    `;
    return;
  }

  const repeatLabel = (rep) => {
    if (rep === 'yearly_lunar') return 'Lặp hàng năm (Âm lịch)';
    if (rep === 'monthly_lunar') return 'Lặp hàng tháng (Âm lịch)';
    if (rep === 'yearly_solar') return 'Lặp hàng năm (Dương lịch)';
    return '';
  };

  listEl.innerHTML = combined.map((item) => {
    if (item.kind === 'note') {
      const n = item.data;
      const repText = repeatLabel(n.repeat);
      return `
        <article class="event-card" style="--ev-color:${escapeHtml(n.color || '#c83e3b')}">
          <div class="event-card-top">
            <div class="event-title">${escapeHtml(n.title)}</div>
          </div>
          <div class="event-badges">
            <span class="badge">${n.time ? `🕒 ${escapeHtml(n.time)}` : 'Cả ngày'}</span>
            ${repText ? `<span class="badge badge-lunar">🔁 ${escapeHtml(repText)}</span>` : '<span class="badge">📝 Ghi chú</span>'}
            ${n.gcalEventId ? '<span class="badge badge-gcal">Đã đẩy Google Cal</span>' : ''}
          </div>
          ${n.description ? `<p class="event-desc">${escapeHtml(n.description)}</p>` : ''}
          <div class="event-actions">
            <button type="button" class="link-btn" data-edit-note="${escapeHtml(n.id)}">Sửa</button>
            ${isGoogleSignedIn() ? `<button type="button" class="link-btn" data-push-note="${escapeHtml(n.id)}">Đẩy lên Google Cal</button>` : ''}
            <button type="button" class="link-btn danger" data-del-note="${escapeHtml(n.id)}">Xóa</button>
          </div>
        </article>
      `;
    }

    const ev = item.data;
    return `
      <article class="event-card" style="--ev-color:${escapeHtml(ev.color || '#2563eb')}">
        <div class="event-card-top">
          <div class="event-title">${escapeHtml(ev.title)}</div>
        </div>
        <div class="event-badges">
          <span class="badge">${ev.allDay || !ev.time ? 'Cả ngày' : `🕒 ${escapeHtml(ev.time)}${ev.endTime ? ` – ${escapeHtml(ev.endTime)}` : ''}`}</span>
          <span class="badge badge-gcal">${ev.source === 'gcal' ? 'Google: ' : 'ICS: '}${escapeHtml(ev.calendarName || 'Lịch')}</span>
        </div>
        ${ev.location ? `<p class="event-desc">📍 ${escapeHtml(ev.location)}</p>` : ''}
        ${ev.description ? `<p class="event-desc">${escapeHtml(ev.description.slice(0, 260))}</p>` : ''}
        ${ev.htmlLink ? `
          <div class="event-actions">
            <a href="${escapeHtml(ev.htmlLink)}" target="_blank" rel="noopener noreferrer" class="link-btn">Mở trong Google Calendar ↗</a>
          </div>
        ` : ''}
      </article>
    `;
  }).join('');

  listEl.querySelectorAll('[data-edit-note]').forEach((btn) => {
    btn.addEventListener('click', () => openNoteModal(btn.dataset.editNote));
  });
  listEl.querySelectorAll('[data-del-note]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (confirm('Bạn có chắc muốn xóa ghi chú này?')) {
        state.notes = deleteNote(btn.dataset.delNote);
        renderAll();
        showToast('Đã xóa ghi chú.');
      }
    });
  });
  listEl.querySelectorAll('[data-push-note]').forEach((btn) => {
    btn.addEventListener('click', () => handlePushSingleNoteToGCal(btn.dataset.pushNote));
  });
}

/* ==================== RENDER: TRẠNG THÁI GOOGLE CALENDAR ==================== */

function renderGCalStatusUI() {
  const dot = $('gcalStatusDot');
  const label = $('gcalStatusLabel');
  const signedIn = isGoogleSignedIn();

  dot.className = 'status-dot';
  if (state.isSyncingGCal) {
    dot.classList.add('syncing');
    label.textContent = 'Đang đồng bộ...';
  } else if (signedIn) {
    dot.classList.add('connected');
    label.textContent = 'Đồng bộ GC';
  } else if (state.gcalCache.events?.length > 0) {
    label.textContent = 'Google (Cache)';
  } else {
    label.textContent = 'Google Cal';
  }

  $('btnGoogleSyncNow').classList.toggle('hidden', !signedIn);
  $('btnGoogleDisconnect').classList.toggle('hidden', !signedIn && !state.gcalCache.calendars?.length);

  if (state.gcalCache.lastSyncAt) {
    const dt = new Date(state.gcalCache.lastSyncAt);
    $('gcalLastSyncText').textContent = `Đồng bộ gần nhất: ${dt.toLocaleString('vi-VN')} (${state.gcalCache.events?.length || 0} sự kiện).`;
  } else {
    $('gcalLastSyncText').textContent = 'Chưa đồng bộ Google Calendar.';
  }

  const calendars = state.gcalCache.calendars || [];
  const calBox = $('gcalCalendarsBox');
  if (calendars.length === 0) {
    calBox.classList.add('hidden');
    return;
  }

  calBox.classList.remove('hidden');
  const selectedIds = state.settings.selectedCalendarIds || [];
  const checkboxHost = $('gcalCalendarCheckboxes');
  checkboxHost.innerHTML = calendars.map((c) => `
    <label class="checkbox-field">
      <input type="checkbox" value="${escapeHtml(c.id)}" ${selectedIds.includes(c.id) ? 'checked' : ''}>
      <span>
        <span class="cal-color-dot" style="background:${escapeHtml(c.color)}"></span>
        ${escapeHtml(c.summary)}${c.primary ? ' <em>(Chính)</em>' : ''}
      </span>
    </label>
  `).join('');

  checkboxHost.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
    cb.addEventListener('change', async () => {
      const checked = Array.from(checkboxHost.querySelectorAll('input:checked')).map((el) => el.value);
      state.settings = saveSettings({ selectedCalendarIds: checked });
      if (isGoogleSignedIn()) {
        await syncGoogleCalendarEvents();
      }
    });
  });

  const writeSelect = $('settingDefaultWriteCal');
  const writable = calendars.filter((c) => c.canWrite);
  writeSelect.innerHTML = (writable.length ? writable : calendars)
    .map((c) => `<option value="${escapeHtml(c.id)}" ${state.settings.defaultWriteCalendarId === c.id ? 'selected' : ''}>${escapeHtml(c.summary)}</option>`)
    .join('');
}

function renderAll() {
  applyTheme();
  renderWeekdayHeader();
  renderCalendarGrid();
  renderSelectedDayPanel();
  renderReminderStrip();
  renderGCalStatusUI();
  $('btnClearIcs').classList.toggle('hidden', state.icsEvents.length === 0);
}

/* ==================== ĐIỀU HƯỚNG THÁNG & NGÀY ==================== */

function shiftMonth(delta) {
  const dt = new Date(state.viewYear, state.viewMonth - 1 + delta, 1);
  state.viewYear = dt.getFullYear();
  state.viewMonth = dt.getMonth() + 1;
  renderCalendarGrid();
}

function jumpToIsoDate(iso) {
  const { year, month } = parseIsoDate(iso);
  state.selectedIso = iso;
  state.viewYear = year;
  state.viewMonth = month;
  renderAll();
}

/* ==================== MODAL GHI CHÚ ==================== */

function renderColorPicker() {
  const host = $('colorPicker');
  host.innerHTML = NOTE_COLORS.map((c) => `
    <button type="button"
      class="color-swatch${state.selectedNoteColor === c.hex ? ' selected' : ''}"
      style="background:${c.hex}"
      title="${escapeHtml(c.label)}"
      data-color="${c.hex}">
    </button>
  `).join('');

  host.querySelectorAll('[data-color]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.selectedNoteColor = btn.dataset.color;
      renderColorPicker();
    });
  });
}

function updateNoteLunarPreview() {
  const val = $('noteDate').value;
  if (!val) {
    $('noteLunarPreview').textContent = '';
    return;
  }
  const { year, month, day } = parseIsoDate(val);
  const info = getDayDetails(day, month, year);
  $('noteLunarPreview').textContent = `Âm lịch tương ứng: ${info.lunar.day}/${info.lunar.monthText} năm ${info.canChi.year} (${info.solar.dowName})`;

  const rep = $('noteRepeat').value;
  if (rep === 'yearly_lunar') {
    $('pushGCalHint').textContent = 'Tự động quy đổi và đẩy sự kiện cho 3 năm Âm lịch liên tiếp lên Google Calendar để điện thoại tự nhắc!';
  } else {
    $('pushGCalHint').textContent = 'Tạo sự kiện kèm nhắc giờ trên Google Calendar để điện thoại tự đổ chuông.';
  }
}

function openNoteModal(editNoteId = null) {
  const existing = editNoteId ? state.notes.find((n) => n.id === editNoteId) : null;
  $('noteModalTitle').textContent = existing ? 'Chỉnh sửa ghi chú' : 'Thêm ghi chú mới';
  $('noteId').value = existing?.id || '';
  $('noteTitle').value = existing?.title || '';
  $('noteDate').value = existing?.solarDate || state.selectedIso;
  $('noteTime').value = existing?.time || '';
  $('noteRepeat').value = existing?.repeat || 'none';
  $('noteRemind').value = String(existing?.remindMinutes ?? 30);
  $('noteDesc').value = existing?.description || '';
  state.selectedNoteColor = existing?.color || NOTE_COLORS[0].hex;
  $('btnDeleteNote').classList.toggle('hidden', !existing);

  const canPush = isGoogleSignedIn();
  $('pushGCalWrapper').classList.toggle('hidden', !canPush);
  $('notePushGCal').checked = false;

  renderColorPicker();
  updateNoteLunarPreview();
  openModal('modalNote');
  setTimeout(() => $('noteTitle').focus(), 60);
}

async function handleNoteSubmit(e) {
  e.preventDefault();
  const title = $('noteTitle').value.trim();
  const solarDate = $('noteDate').value;
  if (!title || !solarDate) return;

  const { year, month, day } = parseIsoDate(solarDate);
  const lunar = convertSolar2Lunar(day, month, year);

  const saved = upsertNote({
    id: $('noteId').value || undefined,
    title,
    description: $('noteDesc').value,
    solarDate,
    lunarDay: lunar.day,
    lunarMonth: lunar.month,
    lunarLeap: lunar.isLeap,
    repeat: $('noteRepeat').value,
    time: $('noteTime').value,
    remindMinutes: Number($('noteRemind').value),
    color: state.selectedNoteColor
  });

  state.notes = loadNotes();
  const shouldPush = $('notePushGCal').checked && isGoogleSignedIn();
  closeModal('modalNote');
  renderAll();
  showToast('Đã lưu ghi chú thành công!', 'success');

  if (shouldPush) {
    await handlePushSingleNoteToGCal(saved.id);
  }
}

async function handlePushSingleNoteToGCal(noteId) {
  const note = state.notes.find((n) => n.id === noteId);
  if (!note) return;
  if (!isGoogleSignedIn()) {
    showToast('Vui lòng kết nối Google Calendar trong Cài đặt trước.', 'error');
    return;
  }
  try {
    state.isSyncingGCal = true;
    renderGCalStatusUI();
    const targetCal = state.settings.defaultWriteCalendarId || 'primary';
    const yearsAhead = note.repeat === 'yearly_lunar' ? 3 : 1;
    const created = await pushNoteToGoogleCalendar(targetCal, note, yearsAhead);
    if (created[0]?.id) {
      upsertNote({ ...note, gcalEventId: created[0].id, gcalCalendarId: targetCal });
      state.notes = loadNotes();
    }
    await syncGoogleCalendarEvents();
    showToast(`Đã đẩy ${created.length} sự kiện lên Google Calendar kèm nhắc giờ!`, 'success');
  } catch (err) {
    showToast(err.message || 'Không đẩy được lên Google Calendar.', 'error');
  } finally {
    state.isSyncingGCal = false;
    renderAll();
  }
}

/* ==================== GOOGLE CALENDAR SYNC ==================== */

async function handleGoogleConnect() {
  const inputId = $('settingGoogleClientId').value.trim();
  if (!inputId) {
    showToast('Hãy nhập Google OAuth Client ID (xem docs/GOOGLE_CALENDAR_SETUP.md).', 'error');
    openModal('modalSettings');
    return;
  }
  state.settings = saveSettings({ googleClientId: inputId });

  try {
    state.isSyncingGCal = true;
    renderGCalStatusUI();
    await signInGoogle(inputId, 'consent');
    const calendars = await fetchGoogleCalendars();
    const existingSelected = state.settings.selectedCalendarIds || [];
    const validSelected = existingSelected.filter((id) => calendars.some((c) => c.id === id));
    const finalSelected = validSelected.length > 0
      ? validSelected
      : calendars.filter((c) => c.primary).map((c) => c.id);

    state.settings = saveSettings({
      selectedCalendarIds: finalSelected.length ? finalSelected : calendars.slice(0, 1).map((c) => c.id),
      defaultWriteCalendarId: state.settings.defaultWriteCalendarId || calendars.find((c) => c.primary)?.id || 'primary'
    });
    saveGCalCache({ calendars });
    state.gcalCache = loadGCalCache();

    await syncGoogleCalendarEvents();
    showToast(`Đã kết nối Google Calendar (${calendars.length} lịch).`, 'success');
  } catch (err) {
    showToast(err.message || 'Kết nối Google Calendar thất bại.', 'error');
  } finally {
    state.isSyncingGCal = false;
    renderAll();
  }
}

async function syncGoogleCalendarEvents() {
  if (!isGoogleSignedIn()) return;
  try {
    state.isSyncingGCal = true;
    renderGCalStatusUI();
    let calendars = state.gcalCache.calendars || [];
    if (calendars.length === 0) {
      calendars = await fetchGoogleCalendars();
    }
    const events = await fetchGoogleEvents(
      calendars,
      state.settings.selectedCalendarIds || [],
      state.viewYear,
      state.viewMonth
    );
    saveGCalCache({
      calendars,
      events,
      lastSyncAt: Date.now()
    });
    state.gcalCache = loadGCalCache();
    checkAndTriggerNotifications({
      notes: state.notes,
      externalEvents: getAllExternalEvents(),
      settings: state.settings
    });
  } catch (err) {
    showToast(err.message || 'Lỗi đồng bộ Google Calendar.', 'error');
  } finally {
    state.isSyncingGCal = false;
    renderAll();
  }
}

/* ==================== ĐỔI NGÀY DƯƠNG ↔ ÂM ==================== */

function updateConverterResult() {
  const box = $('convResultBox');
  if (state.convMode === 's2l') {
    const iso = $('convSolarInput').value;
    if (!iso) {
      box.innerHTML = '<span class="muted">Chọn một ngày Dương lịch để quy đổi.</span>';
      return;
    }
    const { year, month, day } = parseIsoDate(iso);
    const info = getDayDetails(day, month, year);
    state.convResolvedIso = iso;
    box.innerHTML = `
      <div><strong>Âm lịch:</strong> <span style="color:var(--accent);font-weight:800;">Ngày ${info.lunar.day} tháng ${info.lunar.monthText} năm ${escapeHtml(info.canChi.year)} (${info.lunar.year})</span></div>
      <div class="small muted">${escapeHtml(info.solar.dowName)} • Ngày ${escapeHtml(info.canChi.day)} • Tháng ${escapeHtml(info.canChi.month)}</div>
      <div class="small muted">Tiết khí: ${escapeHtml(info.solarTerm.name)} • ${escapeHtml(info.quality.label)}</div>
    `;
  } else {
    const ld = Number($('convLunarDay').value);
    const lm = Number($('convLunarMonth').value);
    const ly = Number($('convLunarYear').value);
    const isLeap = $('convLunarLeap').checked;
    const leapMonth = getLeapMonthOfYear(ly);
    const solar = convertLunar2Solar(ld, lm, ly, isLeap);
    if (!solar) {
      const hint = isLeap
        ? (leapMonth ? `Năm ${ly} chỉ có tháng ${leapMonth} nhuận.` : `Năm ${ly} không có tháng nhuận.`)
        : 'Ngày này không tồn tại (tháng Âm lịch đó chỉ có 29 ngày).';
      box.innerHTML = `<span style="color:var(--accent);font-weight:600;">${escapeHtml(hint)}</span>`;
      state.convResolvedIso = '';
      return;
    }
    const iso = formatIsoDate(solar.year, solar.month, solar.day);
    const info = getDayDetails(solar.day, solar.month, solar.year);
    state.convResolvedIso = iso;
    box.innerHTML = `
      <div><strong>Dương lịch:</strong> <span style="color:var(--accent);font-weight:800;">${escapeHtml(info.solar.dowName)}, ${solar.day}/${solar.month}/${solar.year}</span></div>
      <div class="small muted">Năm ${escapeHtml(info.canChi.year)} • Ngày ${escapeHtml(info.canChi.day)} • ${escapeHtml(info.quality.label)}</div>
    `;
  }
}

/* ==================== TÌM KIẾM & LỊCH SẮP TỚI 30 NGÀY ==================== */

function renderSearchResults() {
  const q = $('searchInput').value.trim().toLowerCase();
  const host = $('searchResults');
  const results = [];

  if (!q) {
    // Hiển thị các sự kiện & ghi chú trong 30 ngày tới
    const base = getTodaySolar();
    const ext = getAllExternalEvents();
    for (let offset = 0; offset < 30; offset++) {
      const dt = new Date(base.year, base.month - 1, base.day + offset);
      const y = dt.getFullYear(), m = dt.getMonth() + 1, d = dt.getDate();
      const iso = formatIsoDate(y, m, d);
      const details = getDayDetails(d, m, y);
      const dayNotes = getNotesForDate(state.notes, d, m, y, details.lunar);
      const dayExt = ext.filter((ev) => ev.date === iso);
      for (const n of dayNotes) {
        results.push({
          iso,
          title: n.title,
          meta: `${d}/${m}/${y} (${details.lunar.day}/${details.lunar.monthText} ÂL)${n.time ? ` • ${n.time}` : ''}`,
          badge: n.repeat === 'yearly_lunar' ? 'Âm lịch' : 'Ghi chú',
          color: n.color
        });
      }
      for (const ev of dayExt) {
        results.push({
          iso,
          title: ev.title,
          meta: `${d}/${m}/${y} (${details.lunar.day}/${details.lunar.monthText} ÂL)${ev.time ? ` • ${ev.time}` : ''}`,
          badge: ev.calendarName || 'Google Cal',
          color: ev.color || '#2563eb'
        });
      }
    }
  } else {
    for (const n of state.notes) {
      if (`${n.title} ${n.description}`.toLowerCase().includes(q)) {
        results.push({
          iso: n.solarDate,
          title: n.title,
          meta: `${n.solarDate} (${n.lunarDay}/${n.lunarMonth} ÂL)`,
          badge: 'Ghi chú',
          color: n.color
        });
      }
    }
    for (const ev of getAllExternalEvents()) {
      if (`${ev.title} ${ev.description} ${ev.location}`.toLowerCase().includes(q)) {
        results.push({
          iso: ev.date,
          title: ev.title,
          meta: `${ev.date}${ev.time ? ` • ${ev.time}` : ''}`,
          badge: ev.calendarName || 'Google Cal',
          color: ev.color || '#2563eb'
        });
      }
    }
  }

  if (results.length === 0) {
    host.innerHTML = `<div class="empty-state">${q ? 'Không tìm thấy kết quả phù hợp.' : 'Không có ghi chú hay sự kiện nào trong 30 ngày tới.'}</div>`;
    return;
  }

  host.innerHTML = `
    <div class="small muted">${q ? `Tìm thấy ${results.length} kết quả` : `Sắp diễn ra trong 30 ngày tới (${results.length})`}</div>
    ${results.slice(0, 60).map((r) => `
      <button type="button" class="search-item" data-jump-iso="${escapeHtml(r.iso)}">
        <div>
          <div style="font-weight:700;">${escapeHtml(r.title)}</div>
          <div class="small muted">${escapeHtml(r.meta)}</div>
        </div>
        <span class="badge" style="border-color:${escapeHtml(r.color || '#ccc')}">${escapeHtml(r.badge)}</span>
      </button>
    `).join('')}
  `;

  host.querySelectorAll('[data-jump-iso]').forEach((btn) => {
    btn.addEventListener('click', () => {
      closeModal('modalSearch');
      jumpToIsoDate(btn.dataset.jumpIso);
    });
  });
}

/* ==================== CÀI ĐẶT & PWA ==================== */

function syncSettingsModalFields() {
  $('settingGoogleClientId').value = state.settings.googleClientId || '';
  $('settingTheme').value = state.settings.theme || 'auto';
  $('settingWeekStart').value = String(state.settings.weekStartsOn ?? 1);
  $('settingNotifyMung1Ram').checked = Boolean(state.settings.notifyMung1Ram);

  const permStatus = $('notifyPermissionStatus');
  if (!isNotificationSupported()) {
    permStatus.textContent = 'Trình duyệt này chưa hỗ trợ Web Notification.';
    $('btnEnableBrowserNotify').disabled = true;
  } else if (Notification.permission === 'granted') {
    permStatus.textContent = 'Đã bật quyền thông báo trên thiết bị này.';
  } else if (Notification.permission === 'denied') {
    permStatus.textContent = 'Quyền thông báo đang bị chặn trong cài đặt trình duyệt.';
  } else {
    permStatus.textContent = 'Chưa cấp quyền thông báo.';
  }
  renderGCalStatusUI();
}

function setupPwaInstallAndSw() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch((err) => {
        console.warn('Đăng ký Service Worker thất bại:', err);
      });
    });
  }

  // Android / Chrome / Edge install prompt
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
    $('btnInstallPwa').classList.remove('hidden');
  });

  window.addEventListener('appinstalled', () => {
    state.deferredInstallPrompt = null;
    $('btnInstallPwa').classList.add('hidden');
    showToast('Đã cài Lịch Âm Dương lên màn hình chính!', 'success');
  });

  $('btnInstallPwa').addEventListener('click', async () => {
    if (!state.deferredInstallPrompt) return;
    state.deferredInstallPrompt.prompt();
    await state.deferredInstallPrompt.userChoice;
    state.deferredInstallPrompt = null;
    $('btnInstallPwa').classList.add('hidden');
  });

  // Gợi ý cài đặt cho iPhone/iPad Safari khi chưa ở chế độ standalone
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const dismissed = localStorage.getItem('amlich_ios_banner_dismissed');
  if (isIos && !isStandalone && !dismissed) {
    $('iosInstallBanner').classList.remove('hidden');
  }
  $('btnCloseIosBanner').addEventListener('click', () => {
    $('iosInstallBanner').classList.add('hidden');
    localStorage.setItem('amlich_ios_banner_dismissed', '1');
  });
}

/* ==================== GẮN SỰ KIỆN GIAO DIỆN ==================== */

function bindEvents() {
  $('btnPrevMonth').addEventListener('click', () => shiftMonth(-1));
  $('btnNextMonth').addEventListener('click', () => shiftMonth(1));
  $('btnToday').addEventListener('click', () => jumpToIsoDate(getTodaySolar().iso));

  // Vuốt trái/phải đổi tháng trên điện thoại
  let touchStartX = 0;
  const grid = $('calendarGrid');
  grid.addEventListener('touchstart', (e) => {
    touchStartX = e.changedTouches[0]?.clientX || 0;
  }, { passive: true });
  grid.addEventListener('touchend', (e) => {
    const dx = (e.changedTouches[0]?.clientX || 0) - touchStartX;
    if (Math.abs(dx) > 65) {
      shiftMonth(dx < 0 ? 1 : -1);
    }
  }, { passive: true });

  // Phím tắt nhanh trên máy tính
  document.addEventListener('keydown', (e) => {
    if (e.target.matches('input, textarea, select')) return;
    if (document.querySelector('.modal-backdrop:not(.hidden)')) {
      if (e.key === 'Escape') {
        document.querySelectorAll('.modal-backdrop').forEach((m) => m.classList.add('hidden'));
      }
      return;
    }
    if (e.key === 'ArrowLeft') shiftMonth(-1);
    else if (e.key === 'ArrowRight') shiftMonth(1);
    else if (e.key.toLowerCase() === 't') jumpToIsoDate(getTodaySolar().iso);
    else if (e.key.toLowerCase() === 'n') openNoteModal();
  });

  // Đóng modal chung
  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.close));
  });
  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.classList.add('hidden');
    });
  });

  // Chọn nhanh tháng/năm
  const pickMonth = $('pickMonth');
  for (let m = 1; m <= 12; m++) {
    const opt = document.createElement('option');
    opt.value = String(m);
    opt.textContent = `Tháng ${m}`;
    pickMonth.appendChild(opt);
  }
  $('btnMonthPicker').addEventListener('click', () => {
    $('pickMonth').value = String(state.viewMonth);
    $('pickYear').value = String(state.viewYear);
    openModal('modalMonthPicker');
  });
  $('monthPickerForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const y = Math.min(2100, Math.max(1900, Number($('pickYear').value) || state.viewYear));
    const m = Math.min(12, Math.max(1, Number($('pickMonth').value) || state.viewMonth));
    state.viewYear = y;
    state.viewMonth = m;
    closeModal('modalMonthPicker');
    renderCalendarGrid();
  });

  // Thêm / Sửa / Xóa ghi chú
  $('btnAddNote').addEventListener('click', () => openNoteModal());
  $('fabAddNote').addEventListener('click', () => openNoteModal());
  $('noteForm').addEventListener('submit', handleNoteSubmit);
  $('noteDate').addEventListener('change', updateNoteLunarPreview);
  $('noteRepeat').addEventListener('change', updateNoteLunarPreview);
  $('btnDeleteNote').addEventListener('click', () => {
    const id = $('noteId').value;
    if (id && confirm('Xóa ghi chú này?')) {
      state.notes = deleteNote(id);
      closeModal('modalNote');
      renderAll();
      showToast('Đã xóa ghi chú.');
    }
  });

  // Đổi ngày Dương ↔ Âm
  $('btnConverter').addEventListener('click', () => {
    $('convSolarInput').value = state.selectedIso;
    const { year, month, day } = parseIsoDate(state.selectedIso);
    const lunar = convertSolar2Lunar(day, month, year);
    $('convLunarDay').value = String(lunar.day);
    $('convLunarMonth').value = String(lunar.month);
    $('convLunarYear').value = String(lunar.year);
    $('convLunarLeap').checked = lunar.isLeap;
    updateConverterResult();
    openModal('modalConverter');
  });
  document.querySelectorAll('[data-conv-tab]').forEach((tab) => {
    tab.addEventListener('click', () => {
      state.convMode = tab.dataset.convTab;
      document.querySelectorAll('[data-conv-tab]').forEach((t) => t.classList.toggle('active', t === tab));
      $('convPanelS2L').classList.toggle('hidden', state.convMode !== 's2l');
      $('convPanelL2S').classList.toggle('hidden', state.convMode !== 'l2s');
      updateConverterResult();
    });
  });
  ['convSolarInput', 'convLunarDay', 'convLunarMonth', 'convLunarYear', 'convLunarLeap'].forEach((id) => {
    $(id).addEventListener('input', updateConverterResult);
    $(id).addEventListener('change', updateConverterResult);
  });
  $('btnConvGoToDate').addEventListener('click', () => {
    if (state.convResolvedIso) {
      closeModal('modalConverter');
      jumpToIsoDate(state.convResolvedIso);
    }
  });

  // Tìm kiếm & Sắp tới
  $('btnSearch').addEventListener('click', () => {
    $('searchInput').value = '';
    renderSearchResults();
    openModal('modalSearch');
    setTimeout(() => $('searchInput').focus(), 60);
  });
  $('searchInput').addEventListener('input', renderSearchResults);

  // Nút Google Calendar trên thanh topbar
  $('btnGCalQuick').addEventListener('click', () => {
    if (isGoogleSignedIn()) {
      syncGoogleCalendarEvents().then(() => showToast('Đã làm mới sự kiện Google Calendar!', 'success'));
    } else if (state.settings.googleClientId) {
      syncSettingsModalFields();
      handleGoogleConnect();
    } else {
      syncSettingsModalFields();
      openModal('modalSettings');
    }
  });

  // Cài đặt
  $('btnSettings').addEventListener('click', () => {
    syncSettingsModalFields();
    openModal('modalSettings');
  });
  $('btnGoogleConnect').addEventListener('click', handleGoogleConnect);
  $('btnGoogleSyncNow').addEventListener('click', async () => {
    await syncGoogleCalendarEvents();
    showToast('Đã đồng bộ sự kiện Google Calendar!', 'success');
  });
  $('btnGoogleDisconnect').addEventListener('click', () => {
    signOutGoogle();
    clearGCalCache();
    state.gcalCache = loadGCalCache();
    renderAll();
    syncSettingsModalFields();
    showToast('Đã ngắt kết nối Google Calendar.');
  });
  $('settingDefaultWriteCal').addEventListener('change', (e) => {
    state.settings = saveSettings({ defaultWriteCalendarId: e.target.value });
  });
  $('settingTheme').addEventListener('change', (e) => {
    state.settings = saveSettings({ theme: e.target.value });
    applyTheme();
  });
  $('settingWeekStart').addEventListener('change', (e) => {
    state.settings = saveSettings({ weekStartsOn: Number(e.target.value) });
    renderAll();
  });
  $('settingNotifyMung1Ram').addEventListener('change', (e) => {
    state.settings = saveSettings({ notifyMung1Ram: e.target.checked });
    renderReminderStrip();
  });
  $('btnEnableBrowserNotify').addEventListener('click', async () => {
    const res = await requestNotificationPermission();
    if (res === 'granted') {
      state.settings = saveSettings({ notifyEnabled: true });
      showToast('Đã bật thông báo trình duyệt!', 'success');
      checkAndTriggerNotifications({
        notes: state.notes,
        externalEvents: getAllExternalEvents(),
        settings: state.settings
      });
    } else {
      showToast('Chưa được cấp quyền thông báo từ trình duyệt.', 'error');
    }
    syncSettingsModalFields();
  });

  // Xuất / Nhập JSON & ICS
  $('btnExportJson').addEventListener('click', () => {
    const stamp = getTodaySolar().iso;
    downloadTextFile(`lich-am-duong-backup-${stamp}.json`, exportBackupJson(), 'application/json');
    showToast('Đã xuất file sao lưu JSON.', 'success');
  });
  $('btnImportJson').addEventListener('click', () => $('fileImportJson').click());
  $('fileImportJson').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const { importedCount } = importBackupJson(text);
      state.notes = loadNotes();
      renderAll();
      showToast(`Đã nhập ${importedCount} ghi chú từ file JSON!`, 'success');
    } catch (err) {
      showToast(err.message || 'File JSON không hợp lệ.', 'error');
    }
    e.target.value = '';
  });

  $('btnExportIcs').addEventListener('click', () => {
    if (state.notes.length === 0) {
      showToast('Chưa có ghi chú nào để xuất file .ics.', 'error');
      return;
    }
    const ics = exportNotesToIcs(state.notes, 3);
    downloadTextFile(`lich-am-duong-3nam.ics`, ics, 'text/calendar;charset=utf-8');
    showToast('Đã xuất file .ics (bao gồm ngày giỗ Âm lịch cho 3 năm tới)!', 'success');
  });
  $('btnImportIcs').addEventListener('click', () => $('fileImportIcs').click());
  $('fileImportIcs').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseIcsText(text, file.name.replace(/\.ics$/i, ''));
      if (parsed.length === 0) {
        showToast('Không tìm thấy sự kiện hợp lệ trong file .ics.', 'error');
      } else {
        const merged = [...state.icsEvents, ...parsed];
        saveIcsEvents(merged);
        state.icsEvents = merged;
        renderAll();
        showToast(`Đã nhập ${parsed.length} sự kiện từ file .ics!`, 'success');
      }
    } catch (err) {
      showToast('Không đọc được file .ics.', 'error');
    }
    e.target.value = '';
  });
  $('btnClearIcs').addEventListener('click', () => {
    if (confirm('Xóa toàn bộ sự kiện đã nhập từ file .ics?')) {
      saveIcsEvents([]);
      state.icsEvents = [];
      renderAll();
      showToast('Đã xóa các sự kiện .ics.');
    }
  });
}

/* ==================== KHỞI CHẠY ỨNG DỤNG ==================== */

function init() {
  bindEvents();
  setupPwaInstallAndSw();
  renderAll();

  // Kiểm tra nhắc việc khi mở app và mỗi 60 giây
  checkAndTriggerNotifications({
    notes: state.notes,
    externalEvents: getAllExternalEvents(),
    settings: state.settings
  });
  setInterval(() => {
    checkAndTriggerNotifications({
      notes: state.notes,
      externalEvents: getAllExternalEvents(),
      settings: state.settings
    });
  }, 60_000);
}

init();
