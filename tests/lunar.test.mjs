import test from 'node:test';
import assert from 'node:assert/strict';
import {
  convertSolar2Lunar,
  convertLunar2Solar,
  getYearCanChi,
  getDayDetails,
  getLeapMonthOfYear,
  getLunarMonthLength
} from '../js/lunar.js';

test('Kiểm chứng các mốc Tết Nguyên Đán Việt Nam (2023 - 2028)', () => {
  const tetDates = [
    { solar: [22, 1, 2023], lunarYear: 2023, canChi: 'Quý Mão' },
    { solar: [10, 2, 2024], lunarYear: 2024, canChi: 'Giáp Thìn' },
    { solar: [29, 1, 2025], lunarYear: 2025, canChi: 'Ất Tỵ' },
    { solar: [17, 2, 2026], lunarYear: 2026, canChi: 'Bính Ngọ' },
    { solar: [6, 2, 2027], lunarYear: 2027, canChi: 'Đinh Mùi' },
    { solar: [26, 1, 2028], lunarYear: 2028, canChi: 'Mậu Thân' }
  ];

  for (const item of tetDates) {
    const [d, m, y] = item.solar;
    const lunar = convertSolar2Lunar(d, m, y);
    assert.equal(lunar.day, 1, `Tết ${item.lunarYear} phải là mùng 1`);
    assert.equal(lunar.month, 1, `Tết ${item.lunarYear} phải là tháng 1`);
    assert.equal(lunar.year, item.lunarYear);
    assert.equal(lunar.isLeap, false);
    assert.equal(getYearCanChi(lunar.year), item.canChi);

    const back = convertLunar2Solar(1, 1, item.lunarYear, false);
    assert.deepEqual([back.day, back.month, back.year], item.solar);
  }
});

test('Kiểm chứng các năm nhuận Âm lịch Việt Nam (2023, 2025, 2028)', () => {
  assert.equal(getLeapMonthOfYear(2023), 2, '2023 nhuận tháng 2');
  assert.equal(getLeapMonthOfYear(2024), 0, '2024 không nhuận');
  assert.equal(getLeapMonthOfYear(2025), 6, '2025 nhuận tháng 6');
  assert.equal(getLeapMonthOfYear(2026), 0, '2026 không nhuận');
  assert.equal(getLeapMonthOfYear(2028), 5, '2028 nhuận tháng 5');

  // 25/07/2025 là mùng 1 tháng 6 nhuận năm Ất Tỵ
  const leap2025 = convertSolar2Lunar(25, 7, 2025);
  assert.equal(leap2025.day, 1);
  assert.equal(leap2025.month, 6);
  assert.equal(leap2025.year, 2025);
  assert.equal(leap2025.isLeap, true);

  const back2025 = convertLunar2Solar(1, 6, 2025, true);
  assert.deepEqual([back2025.day, back2025.month, back2025.year], [25, 7, 2025]);
});

test('Kiểm chứng chuyển đổi khứ hồi Dương <-> Âm xuyên suốt 3 năm liên tiếp (2025-2027)', () => {
  let count = 0;
  for (let y = 2025; y <= 2027; y++) {
    for (let m = 1; m <= 12; m++) {
      const daysInMonth = new Date(y, m, 0).getDate();
      for (let d = 1; d <= daysInMonth; d++) {
        const lunar = convertSolar2Lunar(d, m, y);
        const solar = convertLunar2Solar(lunar.day, lunar.month, lunar.year, lunar.isLeap);
        assert.ok(solar, `Không đổi ngược được ngày ${d}/${m}/${y}`);
        assert.deepEqual([solar.day, solar.month, solar.year], [d, m, y]);
        count++;
      }
    }
  }
  assert.equal(count, 365 * 3);
});

test('Kiểm chứng chi tiết ngày 25/12/2026 & ngày Giao Thừa 2026', () => {
  const xmas2026 = getDayDetails(25, 12, 2026);
  assert.equal(xmas2026.solar.dowName, 'Thứ Sáu');
  assert.equal(xmas2026.lunar.day, 17);
  assert.equal(xmas2026.lunar.month, 11);
  assert.equal(xmas2026.lunar.year, 2026);
  assert.ok(xmas2026.holidays.some((h) => h.name.includes('Giáng sinh')));

  // Tháng Chạp năm Ất Tỵ (2025) có 29 ngày -> Giao Thừa là 16/02/2026
  const dec2025Len = getLunarMonthLength(12, 2025, false);
  assert.equal(dec2025Len, 29);
  const giaoThua = getDayDetails(16, 2, 2026);
  assert.ok(giaoThua.holidays.some((h) => h.name.includes('Giao Thừa')));
});

test('Không có ngày Âm nào bằng 0 (7/5/2054, 9/4/2062)', () => {
  const a = convertSolar2Lunar(7, 5, 2054);
  assert.deepEqual([a.day, a.month], [30, 3]);
  const b = convertSolar2Lunar(9, 4, 2062);
  assert.deepEqual([b.day, b.month], [30, 2]);
});

test('Ngày Văn hóa Việt Nam 24/11 chỉ hiện từ năm 2026', () => {
  const names = (year) => getDayDetails(24, 11, year).holidays.map((h) => h.name);
  assert.ok(names(2026).includes('Ngày Văn hóa Việt Nam'));
  assert.ok(!names(2025).includes('Ngày Văn hóa Việt Nam'));
});
