import { convertSolar2Lunar, parseIsoDate } from '../js/lunar.js';

/** localStorage / sessionStorage giả lập; đặt maxLength để thử trường hợp bộ nhớ đầy */
export class FakeStorage {
  #data = new Map();
  maxLength = Infinity;

  getItem(key) {
    return this.#data.has(key) ? this.#data.get(key) : null;
  }

  setItem(key, value) {
    let total = String(value).length;
    for (const [k, v] of this.#data) if (k !== key) total += v.length;
    if (total > this.maxLength) throw new Error('QuotaExceededError');
    this.#data.set(key, String(value));
  }

  removeItem(key) {
    this.#data.delete(key);
  }
}

/** Tạo ghi chú với ngày Âm tính sẵn từ solarDate, giống như upsertNote lưu */
export function makeNote(fields) {
  const { year, month, day } = parseIsoDate(fields.solarDate);
  const lunar = convertSolar2Lunar(day, month, year);
  return {
    id: 'note_1',
    title: 'Ghi chú',
    description: '',
    solarDay: day,
    solarMonth: month,
    solarYear: year,
    lunarDay: lunar.day,
    lunarMonth: lunar.month,
    lunarLeap: lunar.isLeap,
    repeat: 'none',
    time: '',
    remindMinutes: 30,
    ...fields
  };
}
