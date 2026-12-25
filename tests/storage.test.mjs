import test from 'node:test';
import assert from 'node:assert/strict';
import {
  doesNoteMatchDate,
  expandNoteOccurrences,
  exportNotesToIcs,
  parseIcsText
} from '../js/storage.js';
import { convertSolar2Lunar } from '../js/lunar.js';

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
  const expanded = expandNoteOccurrences(gioNote, 2026, 3);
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
});
