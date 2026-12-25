import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deleteNote,
  doesNoteMatchDate,
  expandNoteOccurrences,
  exportBackupJson,
  exportNotesToIcs,
  getRemindMinutes,
  importBackupJson,
  loadIcsEvents,
  loadNotes,
  mergeIcsEvents,
  parseIcsText,
  saveGCalCache,
  saveIcsEvents,
  updateNoteFields,
  upsertNote
} from '../js/storage.js';
import { convertSolar2Lunar, formatIsoDate } from '../js/lunar.js';
import { FakeStorage, makeNote } from './helpers.mjs';

test.beforeEach(() => {
  globalThis.localStorage = new FakeStorage();
});

test('Ghi chú lặp hàng năm theo Âm lịch (Ngày Giỗ) khớp chính xác qua nhiều năm', () => {
  // Ngày giỗ mùng 10 tháng 3 Âm lịch (Giỗ Tổ)
  const gioNote = {
    id: 'gio_1',
    title: 'Giỗ gia đình',
    solarDate: '2026-04-26',
    solarDay: 26,
    solarMonth: 4,
    lunarDay: 10,
    lunarMonth: 3,
    lunarLeap: false,
    repeat: 'yearly_lunar',
    time: '09:00',
    remindMinutes: 60
  };

  // Năm 2026: 10/3 Âm lịch rơi vào 26/04/2026
  const l2026 = convertSolar2Lunar(26, 4, 2026);
  assert.equal(doesNoteMatchDate(gioNote, 26, 4, 2026, l2026), true);

  // Năm 2027: 10/3 Âm lịch rơi vào 16/04/2027
  const l2027 = convertSolar2Lunar(16, 4, 2027);
  assert.equal(l2027.day, 10);
  assert.equal(l2027.month, 3);
  assert.equal(doesNoteMatchDate(gioNote, 16, 4, 2027, l2027), true);
  assert.equal(doesNoteMatchDate(gioNote, 26, 4, 2027, convertSolar2Lunar(26, 4, 2027)), false);

  // Kiểm tra mở rộng 3 năm tới (2026, 2027, 2028)
  const expanded = expandNoteOccurrences(gioNote, '2026-01-01', 3);
  assert.equal(expanded.length, 3);
  assert.equal(expanded[0], '2026-04-26');
  assert.equal(expanded[1], '2027-04-16');
});

test('Ngày giỗ mùng 30 tháng Chạp tự động rơi vào 29 khi tháng Chạp thiếu (năm 2025 ÂL)', () => {
  const note30Tet = {
    id: 'gio_30',
    title: 'Cúng Tất Niên 30 Tết',
    solarDate: '2024-02-09',
    lunarDay: 30,
    lunarMonth: 12,
    lunarLeap: false,
    repeat: 'yearly_lunar'
  };
  // 16/02/2026 là 29 tháng Chạp năm Ất Tỵ (tháng 12 thiếu 29 ngày)
  const lunar29 = convertSolar2Lunar(16, 2, 2026);
  assert.equal(lunar29.day, 29);
  assert.equal(lunar29.month, 12);
  assert.equal(doesNoteMatchDate(note30Tet, 16, 2, 2026, lunar29), true);
});

test('Xuất .ics và phân tích ngược .ics giữ nguyên tiêu đề & ngày', () => {
  const notes = [
    {
      id: 'n1',
      title: 'Khám sức khỏe gia đình',
      description: 'Nhớ mang sổ khám',
      solarDate: '2026-12-28',
      solarDay: 28,
      solarMonth: 12,
      lunarDay: 20,
      lunarMonth: 11,
      lunarLeap: false,
      repeat: 'none',
      time: '08:30',
      remindMinutes: 30
    }
  ];
  const ics = exportNotesToIcs(notes, 1);
  assert.ok(ics.includes('BEGIN:VCALENDAR'));
  assert.ok(ics.includes('BEGIN:VALARM'));

  const parsed = parseIcsText(ics, 'Test');
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].title, 'Khám sức khỏe gia đình');
  assert.equal(parsed[0].date, '2026-12-28');
  assert.equal(parsed[0].time, '08:30');
  assert.equal(parsed[0].description, 'Nhớ mang sổ khám', 'mô tả không bị thay bằng nội dung chuông nhắc');
});

/* ---------- Tính ngày lặp ---------- */

test('Chỉ liệt kê các lần sắp tới, tính từ hôm nay chứ không từ đầu năm', () => {
  const birthday = makeNote({ solarDate: '2026-03-20', repeat: 'yearly_solar' });
  assert.deepEqual(expandNoteOccurrences(birthday, '2026-12-25', 3), ['2027-03-20', '2028-03-20', '2029-03-20']);

  const gio = makeNote({ solarDate: '2026-04-26', repeat: 'yearly_lunar' });
  assert.deepEqual(expandNoteOccurrences(gio, '2026-12-25', 2), ['2027-04-16', '2028-04-04']);
  assert.equal(expandNoteOccurrences(gio, '2027-04-16', 1)[0], '2027-04-16', 'tính cả hôm nay');
});

test('Đầu năm Dương không bỏ sót giỗ tháng Chạp của năm Âm đang diễn ra', () => {
  const gioChap = makeNote({ solarDate: '2026-02-02', repeat: 'yearly_lunar' }); // 15/12 Âm lịch
  assert.deepEqual([gioChap.lunarDay, gioChap.lunarMonth], [15, 12]);
  assert.equal(expandNoteOccurrences(gioChap, '2027-01-05', 3)[0], '2027-01-22');
});

test('Rằm hàng tháng gồm cả rằm tháng nhuận', () => {
  const ram = makeNote({ solarDate: '2025-02-12', repeat: 'monthly_lunar' });
  assert.equal(ram.lunarDay, 15);
  // Rằm tháng 6, tháng 6 nhuận và tháng 7 năm Ất Tỵ
  assert.deepEqual(expandNoteOccurrences(ram, '2025-07-01', 1).slice(0, 3), ['2025-07-09', '2025-08-08', '2025-09-06']);
});

test('Ghi chú tạo trong tháng nhuận chỉ hiện 1 lần mỗi năm', () => {
  const note = makeNote({ solarDate: '2025-08-03', repeat: 'yearly_lunar' }); // 10/6 nhuận
  assert.equal(note.lunarLeap, true);
  const dates = expandNoteOccurrences(note, '2025-01-01', 2);
  assert.equal(dates[0], '2025-08-03', 'năm có tháng 6 nhuận: đúng ngày đã chọn');
  assert.equal(convertSolar2Lunar(...dates[1].split('-').reverse().map(Number)).isLeap, false);
  assert.equal(dates[1].slice(0, 4), '2026');
});

test('Sinh nhật 29/2 rơi vào 28/2 ở năm không nhuận', () => {
  const note = makeNote({ solarDate: '2024-02-29', repeat: 'yearly_solar' });
  assert.deepEqual(expandNoteOccurrences(note, '2027-01-01', 2), ['2027-02-28', '2028-02-29']);
});

test('Ngày xuất/đẩy đi luôn trùng với ngày hiển thị trên lưới lịch', () => {
  const samples = [
    ['2025-08-03', 'yearly_lunar'], ['2024-02-09', 'yearly_lunar'], ['2026-04-26', 'yearly_lunar'],
    ['2024-02-29', 'yearly_solar'], ['2026-12-25', 'yearly_solar'],
    ['2024-02-09', 'monthly_lunar'], ['2026-12-23', 'monthly_lunar']
  ];
  for (const [solarDate, repeat] of samples) {
    const note = makeNote({ solarDate, repeat });
    const shown = [];
    for (const cur = new Date(2025, 0, 1); cur < new Date(2028, 0, 1); cur.setDate(cur.getDate() + 1)) {
      const [d, m, y] = [cur.getDate(), cur.getMonth() + 1, cur.getFullYear()];
      if (doesNoteMatchDate(note, d, m, y, convertSolar2Lunar(d, m, y))) shown.push(formatIsoDate(y, m, d));
    }
    const exported = expandNoteOccurrences(note, '2025-01-01', 4).filter((iso) => iso < '2028-01-01');
    assert.deepEqual(exported, shown, `${solarDate} ${repeat}`);
  }
});

/* ---------- Thời gian nhắc ---------- */

test('Ghi chú cả ngày không bao giờ nhắc lúc nửa đêm', () => {
  assert.equal(getRemindMinutes({ time: '', remindMinutes: 30 }), 240, '20:00 tối hôm trước');
  assert.equal(getRemindMinutes({ time: '', remindMinutes: 1440 }), 960, '08:00 sáng hôm trước');
  assert.equal(getRemindMinutes({ time: '', remindMinutes: 2400 }), 2400);
  assert.equal(getRemindMinutes({ time: '08:00', remindMinutes: 0 }), 0);
});

/* ---------- Lưu trữ & sao lưu ---------- */

test('Sửa ghi chú giữ liên kết Google Calendar và đánh dấu cần cập nhật', () => {
  const note = upsertNote({ title: 'Khám', solarDate: '2026-12-31' });
  assert.equal(note.gcalPending, false);
  updateNoteFields(note.id, { gcalEventId: 'ev1', gcalCalendarId: 'fam', gcalPending: false });

  upsertNote({ id: note.id, title: 'Khám răng', solarDate: '2027-01-02' });
  const [saved] = loadNotes();
  assert.equal(saved.title, 'Khám răng');
  assert.equal(saved.gcalEventId, 'ev1');
  assert.equal(saved.gcalCalendarId, 'fam');
  assert.equal(saved.gcalPending, true);
});

test('Bộ nhớ đầy: bỏ cache Google trước, vẫn không đủ thì báo lỗi thay vì im lặng', () => {
  saveGCalCache({ events: [{ title: 'x'.repeat(2000) }] });
  localStorage.maxLength = 2300;
  upsertNote({ title: 'Vẫn lưu được', solarDate: '2026-12-31' });
  assert.equal(loadNotes().length, 1);

  assert.throws(() => upsertNote({ title: 'y'.repeat(3000), solarDate: '2026-12-31' }), /Không lưu được/);
  assert.deepEqual(loadNotes().map((n) => n.title), ['Vẫn lưu được'], 'ghi chú cũ còn nguyên');
});

test('Nhập sao lưu: không ghi đè ghi chú mới hơn, khôi phục cả sự kiện .ics', () => {
  const note = upsertNote({ title: 'Bản cũ', solarDate: '2026-12-31' });
  updateNoteFields(note.id, { updatedAt: 1000 });
  const removed = upsertNote({ title: 'Đã xóa nhầm', solarDate: '2026-12-30' });
  saveIcsEvents([{ id: 'i1', uid: 'i1', title: 'Họp', date: '2026-12-29' }]);
  const backup = exportBackupJson();

  upsertNote({ id: note.id, title: 'Bản mới', solarDate: '2026-12-31' });
  deleteNote(removed.id);
  saveIcsEvents([]);

  const result = importBackupJson(backup);
  assert.deepEqual(loadNotes().map((n) => n.title).sort(), ['Bản mới', 'Đã xóa nhầm'].sort());
  assert.deepEqual([result.importedCount, result.keptCount, result.icsCount], [1, 1, 1]);
  assert.equal(loadIcsEvents().length, 1);
});

/* ---------- File .ics ---------- */

const vevent = (...lines) => ['BEGIN:VEVENT', 'UID:u1', 'SUMMARY:Họp', ...lines, 'END:VEVENT'].join('\r\n');
const parsedDates = (ics) => parseIcsText(ics, 'Test', '2026-12-25').map((ev) => ev.date);

test('Xuất .ics: "Đúng giờ" vẫn có chuông, sự kiện 23:30 kết thúc sang ngày sau', () => {
  const ics = exportNotesToIcs([makeNote({ solarDate: '2026-12-31', time: '23:30', remindMinutes: 0 })]);
  assert.ok(ics.includes('TRIGGER:PT0M'));
  assert.ok(ics.includes('DTSTART:20261231T233000'));
  assert.ok(ics.includes('DTEND:20270101T003000'));
});

test('Nhập .ics: khai triển các kiểu lặp thường gặp', () => {
  assert.deepEqual(
    parsedDates(vevent('DTSTART;VALUE=DATE:20261201', 'RRULE:FREQ=WEEKLY;COUNT=4', 'EXDATE;VALUE=DATE:20261208')),
    ['2026-12-01', '2026-12-15', '2026-12-22']
  );
  assert.deepEqual(
    parsedDates(vevent('DTSTART;VALUE=DATE:20261130', 'RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,FR;UNTIL=20261220')),
    ['2026-11-30', '2026-12-04', '2026-12-14', '2026-12-18']
  );
  assert.deepEqual(
    parsedDates(vevent('DTSTART;VALUE=DATE:20261025', 'RRULE:FREQ=MONTHLY;BYDAY=-1SU;COUNT=3')),
    ['2026-10-25', '2026-11-29', '2026-12-27']
  );
  assert.deepEqual(
    parsedDates(vevent('DTSTART;VALUE=DATE:19900315', 'RRULE:FREQ=YEARLY')),
    ['2026-03-15', '2027-03-15', '2028-03-15'],
    'sinh nhật từ năm 1990 vẫn hiện ở các năm hiện tại'
  );
});

test('Nhập .ics: lần lặp bị dời hoặc hủy riêng không hiện ở ngày cũ', () => {
  const ics = [
    vevent('DTSTART;VALUE=DATE:20261201', 'RRULE:FREQ=DAILY;COUNT=3'),
    vevent('RECURRENCE-ID;VALUE=DATE:20261202', 'DTSTART;VALUE=DATE:20261210'),
    vevent('RECURRENCE-ID;VALUE=DATE:20261203', 'DTSTART;VALUE=DATE:20261203', 'STATUS:CANCELLED')
  ].join('\r\n');
  assert.deepEqual(parsedDates(ics), ['2026-12-01', '2026-12-10']);
});

test('Nhập .ics: kiểu lặp chưa hỗ trợ thì lấy lần đầu và đánh dấu', () => {
  const [ev, ...rest] = parseIcsText(vevent('DTSTART;VALUE=DATE:20261201', 'RRULE:FREQ=MONTHLY;BYDAY=MO;BYSETPOS=-1'), 'Test', '2026-12-25');
  assert.equal(rest.length, 0);
  assert.equal(ev.date, '2026-12-01');
  assert.equal(ev.recurrencePartial, true);
});

test('Nhập lại cùng một file .ics không nhân đôi sự kiện', () => {
  const first = parseIcsText(vevent('DTSTART;VALUE=DATE:20261201', 'RRULE:FREQ=WEEKLY;COUNT=4'), 'Test', '2026-12-25');
  const moved = parseIcsText(vevent('DTSTART;VALUE=DATE:20261202'), 'Test', '2026-12-25');
  assert.equal(mergeIcsEvents(first, first).length, 4);
  assert.deepEqual(mergeIcsEvents(first, moved).map((ev) => ev.date), ['2026-12-02']);
});
