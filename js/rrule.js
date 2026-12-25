/**
 * Đọc ngày giờ và khai triển sự kiện lặp (RRULE) trong file .ics theo RFC 5545.
 * Hỗ trợ các kiểu lặp mà Google Calendar / Apple Calendar thường xuất ra:
 * FREQ=DAILY|WEEKLY|MONTHLY|YEARLY kèm INTERVAL, COUNT, UNTIL, BYDAY, BYMONTHDAY, BYMONTH, WKST.
 */

import { formatIsoDate, parseIsoDate } from './lunar.js';

const DAY_MS = 86_400_000;
const DOW = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
const FREQS = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'];
const SUPPORTED_PARTS = ['FREQ', 'INTERVAL', 'COUNT', 'UNTIL', 'BYDAY', 'BYMONTHDAY', 'BYMONTH', 'WKST'];

/**
 * Đổi giá trị DATE / DATE-TIME của .ics sang ngày giờ địa phương
 * @returns {{ date: string, time: string, allDay: boolean } | null}
 */
export function parseIcsDate(rawVal) {
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(String(rawVal).trim());
  if (!match) return null;
  const [, y, m, d, hh, mm, ss, utc] = match;
  if (hh === undefined) {
    return { date: `${y}-${m}-${d}`, time: '', allDay: true };
  }
  if (!utc) {
    return { date: `${y}-${m}-${d}`, time: `${hh}:${mm}`, allDay: false };
  }
  const dt = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss)));
  return {
    date: formatIsoDate(dt.getFullYear(), dt.getMonth() + 1, dt.getDate()),
    time: `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`,
    allDay: false
  };
}

// Đếm ngày theo UTC để không bị lệch bởi giờ mùa hè
function isoToDayNumber(iso) {
  const { year, month, day } = parseIsoDate(iso);
  return Date.UTC(year, month - 1, day) / DAY_MS;
}

function dayNumberToParts(n) {
  const dt = new Date(n * DAY_MS);
  const y = dt.getUTCFullYear();
  const m = dt.getUTCMonth() + 1;
  return {
    y,
    m,
    d: dt.getUTCDate(),
    dow: dt.getUTCDay(),
    daysInMonth: new Date(Date.UTC(y, m, 0)).getUTCDate()
  };
}

function parseRule(ruleText) {
  const parts = {};
  for (const chunk of String(ruleText).trim().toUpperCase().split(';')) {
    if (!chunk) continue;
    const [key, value] = chunk.split('=');
    if (!SUPPORTED_PARTS.includes(key) || !value) return null;
    parts[key] = value;
  }
  if (!FREQS.includes(parts.FREQ)) return null;

  const numbers = (value) => (value ? value.split(',').map(Number) : null);
  const byDay = parts.BYDAY
    ? parts.BYDAY.split(',').map((token) => {
      const m = /^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(token);
      return m ? { ordinal: Number(m[1] || 0), dow: DOW[m[2]] } : null;
    })
    : null;

  const rule = {
    freq: parts.FREQ,
    interval: Number(parts.INTERVAL || 1),
    count: parts.COUNT ? Number(parts.COUNT) : Infinity,
    until: parts.UNTIL ? parseIcsDate(parts.UNTIL)?.date : null,
    byDay,
    byMonthDay: numbers(parts.BYMONTHDAY),
    byMonth: numbers(parts.BYMONTH),
    weekStart: DOW[parts.WKST || 'MO']
  };

  const hasOrdinal = byDay?.some((x) => x?.ordinal);
  const invalid = !(rule.interval >= 1)
    || !(rule.count >= 1)
    || (parts.UNTIL && !rule.until)
    || byDay?.includes(null)
    || (hasOrdinal && (rule.freq === 'DAILY' || rule.freq === 'WEEKLY'))
    || (rule.byMonthDay && rule.freq === 'WEEKLY')
    // "Thứ mấy thứ n trong năm" hiếm gặp, chưa hỗ trợ
    || (byDay && rule.freq === 'YEARLY' && !rule.byMonth);
  return invalid ? null : rule;
}

function buildMatcher(rule, startNum) {
  const start = dayNumberToParts(startNum);
  const weekIndex = (n, dow) => (n - ((dow - rule.weekStart + 7) % 7)) / 7;
  const startWeek = weekIndex(startNum, start.dow);

  return (n) => {
    const { y, m, d, dow, daysInMonth } = dayNumberToParts(n);
    if (rule.byMonth && !rule.byMonth.includes(m)) return false;

    const monthDayOk = !rule.byMonthDay
      || rule.byMonthDay.some((x) => d === (x > 0 ? x : daysInMonth + x + 1));
    const dayOk = !rule.byDay || rule.byDay.some((x) => {
      if (x.dow !== dow) return false;
      if (!x.ordinal) return true;
      return x.ordinal > 0
        ? Math.ceil(d / 7) === x.ordinal
        : Math.ceil((daysInMonth - d + 1) / 7) === -x.ordinal;
    });
    if (!monthDayOk || !dayOk) return false;
    const hasDayFilter = Boolean(rule.byMonthDay || rule.byDay);

    switch (rule.freq) {
      case 'DAILY':
        return (n - startNum) % rule.interval === 0;
      case 'WEEKLY':
        return (weekIndex(n, dow) - startWeek) % rule.interval === 0 && (hasDayFilter || dow === start.dow);
      case 'MONTHLY':
        return ((y - start.y) * 12 + m - start.m) % rule.interval === 0 && (hasDayFilter || d === start.d);
      default: // YEARLY
        return (y - start.y) % rule.interval === 0
          && (hasDayFilter || (d === start.d && (Boolean(rule.byMonth) || m === start.m)));
    }
  };
}

/**
 * Khai triển RRULE thành danh sách ngày YYYY-MM-DD nằm trong [fromIso, toIso]
 * @returns {string[] | null} null nếu luật lặp chưa được hỗ trợ
 */
export function expandRrule(startIso, ruleText, { fromIso, toIso }) {
  const rule = parseRule(ruleText);
  if (!rule) return null;

  const startNum = isoToDayNumber(startIso);
  const fromNum = isoToDayNumber(fromIso);
  const lastNum = Math.min(isoToDayNumber(toIso), rule.until ? isoToDayNumber(rule.until) : Infinity);
  const matches = buildMatcher(rule, startNum);

  const dates = [];
  let seen = 0;
  // Có COUNT thì phải đếm từ lần đầu tiên, còn lại nhảy thẳng tới khoảng cần lấy
  for (let n = rule.count === Infinity ? Math.max(startNum, fromNum) : startNum; n <= lastNum && seen < rule.count; n++) {
    if (n !== startNum && !matches(n)) continue;
    seen++;
    if (n >= fromNum) {
      const { y, m, d } = dayNumberToParts(n);
      dates.push(formatIsoDate(y, m, d));
    }
  }
  return dates;
}
