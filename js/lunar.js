/**
 * Động cơ tính Âm lịch Việt Nam chuẩn thiên văn (UTC+7)
 * Dựa trên thuật toán thiên văn Hồ Ngọc Đức / Jean Meeus.
 * Hỗ trợ:
 *  - Chuyển đổi Dương lịch <-> Âm lịch chính xác (bao gồm tháng nhuận)
 *  - Tính Can Chi (Năm, Tháng, Ngày, Giờ)
 *  - Tính 24 Tiết khí
 *  - Tính Ngày Hoàng Đạo / Hắc Đạo & Giờ Hoàng Đạo
 *  - Danh sách ngày lễ Dương lịch & Âm lịch Việt Nam
 */

const PI = Math.PI;
const DEFAULT_TZ = 7; // Việt Nam (GMT+7)

export const CAN = ['Giáp', 'Ất', 'Bính', 'Đinh', 'Mậu', 'Kỷ', 'Canh', 'Tân', 'Nhâm', 'Quý'];
export const CHI = ['Tý', 'Sửu', 'Dần', 'Mão', 'Thìn', 'Tỵ', 'Ngọ', 'Mùi', 'Thân', 'Dậu', 'Tuất', 'Hợi'];
export const CON_GIAP = ['Chuột', 'Trâu', 'Hổ', 'Mèo', 'Rồng', 'Rắn', 'Ngựa', 'Dê', 'Khỉ', 'Gà', 'Chó', 'Lợn'];

export const GIO_CHI_RANGES = [
  '23-1h', '1-3h', '3-5h', '5-7h', '7-9h', '9-11h',
  '11-13h', '13-15h', '15-17h', '17-19h', '19-21h', '21-23h'
];

export const TIET_KHI = [
  'Xuân Phân', 'Thanh Minh', 'Cốc Vũ', 'Lập Hạ', 'Tiểu Mãn', 'Mang Chủng',
  'Hạ Chí', 'Tiểu Thử', 'Đại Thử', 'Lập Thu', 'Xử Thử', 'Bạch Lộ',
  'Thu Phân', 'Hàn Lộ', 'Sương Giáng', 'Lập Đông', 'Tiểu Tuyết', 'Đại Tuyết',
  'Đông Chí', 'Tiểu Hàn', 'Đại Hàn', 'Lập Xuân', 'Vũ Thủy', 'Kinh Trập'
];

export const DAY_OF_WEEK_VI = [
  'Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'
];

export const DAY_OF_WEEK_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

const GIO_HOANG_DAO_TABLE = [
  [0, 1, 3, 6, 8, 9],     // Tý, Ngọ
  [2, 3, 5, 8, 10, 11],   // Sửu, Mùi
  [0, 1, 4, 5, 7, 10],    // Dần, Thân
  [0, 2, 3, 6, 7, 9],     // Mão, Dậu
  [2, 4, 5, 8, 9, 11],    // Thìn, Tuất
  [1, 4, 6, 7, 10, 11]    // Tỵ, Hợi
];

const HOANG_DAO_STARS = [
  { name: 'Thanh Long', good: true },
  { name: 'Minh Đường', good: true },
  { name: 'Thiên Hình', good: false },
  { name: 'Chu Tước', good: false },
  { name: 'Kim Quỹ', good: true },
  { name: 'Bảo Quang', good: true },
  { name: 'Bạch Hổ', good: false },
  { name: 'Ngọc Đường', good: true },
  { name: 'Thiên Lao', good: false },
  { name: 'Huyền Vũ', good: false },
  { name: 'Tư Mệnh', good: true },
  { name: 'Câu Trận', good: false }
];

const SOLAR_HOLIDAYS = {
  '1-1': { name: 'Tết Dương lịch', major: true },
  '14-2': { name: 'Lễ Tình nhân (Valentine)', major: false },
  '8-3': { name: 'Quốc tế Phụ nữ', major: false },
  '30-4': { name: 'Ngày Giải phóng miền Nam', major: true },
  '1-5': { name: 'Quốc tế Lao động', major: true },
  '1-6': { name: 'Quốc tế Thiếu nhi', major: false },
  '28-6': { name: 'Ngày Gia đình Việt Nam', major: false },
  '2-9': { name: 'Quốc khánh Việt Nam', major: true },
  '20-10': { name: 'Ngày Phụ nữ Việt Nam', major: false },
  '20-11': { name: 'Ngày Nhà giáo Việt Nam', major: false },
  '24-11': { name: 'Ngày Văn hóa Việt Nam', major: true, since: 2026 },
  '24-12': { name: 'Đêm Giáng sinh', major: false },
  '25-12': { name: 'Lễ Giáng sinh', major: false }
};

const LUNAR_HOLIDAYS = {
  '1-1': { name: 'Mùng 1 Tết Nguyên Đán', major: true },
  '2-1': { name: 'Mùng 2 Tết Nguyên Đán', major: true },
  '3-1': { name: 'Mùng 3 Tết Nguyên Đán', major: true },
  '15-1': { name: 'Tết Nguyên Tiêu (Rằm tháng Giêng)', major: true },
  '3-3': { name: 'Tết Hàn Thực', major: false },
  '10-3': { name: 'Giỗ Tổ Hùng Vương', major: true },
  '15-4': { name: 'Lễ Phật Đản', major: false },
  '5-5': { name: 'Tết Đoan Ngọ', major: false },
  '15-7': { name: 'Lễ Vu Lan (Rằm tháng 7)', major: true },
  '15-8': { name: 'Tết Trung Thu', major: true },
  '23-12': { name: 'Ông Công Ông Táo', major: true }
};

function INT(d) {
  return Math.floor(d);
}

/**
 * Đổi ngày Dương lịch (dd/mm/yy) sang số ngày Julius (Julian Day Number)
 */
export function jdFromDate(dd, mm, yy) {
  const a = INT((14 - mm) / 12);
  const y = yy + 4800 - a;
  const m = mm + 12 * a - 3;
  let jd = dd + INT((153 * m + 2) / 5) + 365 * y + INT(y / 4) - INT(y / 100) + INT(y / 400) - 32045;
  if (jd < 2299161) {
    jd = dd + INT((153 * m + 2) / 5) + 365 * y + INT(y / 4) - 32083;
  }
  return jd;
}

/**
 * Đổi số ngày Julius sang ngày Dương lịch { day, month, year }
 */
export function jdToDate(jd) {
  let a, b, c;
  if (jd > 2299160) {
    a = jd + 32044;
    b = INT((4 * a + 3) / 146097);
    c = a - INT((b * 146097) / 4);
  } else {
    b = 0;
    c = jd + 32082;
  }
  const d = INT((4 * c + 3) / 1461);
  const e = c - INT((1461 * d) / 4);
  const m = INT((5 * e + 2) / 153);
  const day = e - INT((153 * m + 2) / 5) + 1;
  const month = m + 3 - 12 * INT(m / 10);
  const year = b * 100 + d - 4800 + INT(m / 10);
  return { day, month, year };
}

/**
 * Tính thời điểm Sóc thứ k kể từ ngày 1/1/1900 (trả về Julian Day Number theo múi giờ)
 */
export function getNewMoonDay(k, timeZone = DEFAULT_TZ) {
  const T = k / 1236.85;
  const T2 = T * T;
  const T3 = T2 * T;
  const dr = PI / 180;
  let Jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
  Jd1 = Jd1 + 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
  const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
  const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
  const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
  let C1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M);
  C1 = C1 - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr);
  C1 = C1 - 0.0004 * Math.sin(dr * 3 * Mpr);
  C1 = C1 + 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr));
  C1 = C1 - 0.0074 * Math.sin(dr * (M - Mpr)) + 0.0004 * Math.sin(dr * (2 * F + M));
  C1 = C1 - 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr));
  C1 = C1 + 0.0010 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M));
  const deltat = T < -11
    ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3
    : -0.000278 + 0.000265 * T + 0.000262 * T2;
  const JdNew = Jd1 + C1 - deltat;
  return INT(JdNew + 0.5 + timeZone / 24);
}

/**
 * Kinh độ Mặt Trời (đơn vị radian, chuẩn hóa [0, 2*PI)) tại thời điểm Julian Day thực
 */
function sunLongitudeRad(jdnFloat) {
  const T = (jdnFloat - 2451545.0) / 36525;
  const T2 = T * T;
  const dr = PI / 180;
  const M = 357.52910 + 35999.05030 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
  const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
  let DL = (1.914600 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M);
  DL = DL + (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.000290 * Math.sin(dr * 3 * M);
  let L = (L0 + DL) * dr;
  L = L - PI * 2 * INT(L / (PI * 2));
  return L;
}

/**
 * Cung Mặt Trời (0..11) tại 00:00 giờ địa phương của ngày jdn
 */
export function getSunLongitude(jdn, timeZone = DEFAULT_TZ) {
  const L = sunLongitudeRad(jdn - 0.5 - timeZone / 24);
  return INT((L / PI) * 6);
}

/**
 * Chỉ số 24 Tiết khí (0..23) tại cuối ngày địa phương (23:59) của ngày jdn
 */
export function getSolarTermIndex(jdn, timeZone = DEFAULT_TZ) {
  const L = sunLongitudeRad(jdn + 0.5 - timeZone / 24);
  return INT((L / PI) * 12) % 24;
}

/**
 * Tìm ngày bắt đầu tháng 11 Âm lịch chứa Đông Chí của năm Dương yy
 */
export function getLunarMonth11(yy, timeZone = DEFAULT_TZ) {
  const off = jdFromDate(31, 12, yy) - 2415021;
  const k = INT(off / 29.530588853);
  let nm = getNewMoonDay(k, timeZone);
  const sunLong = getSunLongitude(nm, timeZone);
  if (sunLong >= 9) {
    nm = getNewMoonDay(k - 1, timeZone);
  }
  return nm;
}

/**
 * Xác định vị trí tháng nhuận kể từ tháng 11 Âm lịch (a11)
 */
export function getLeapMonthOffset(a11, timeZone = DEFAULT_TZ) {
  const k = INT((a11 - 2415021.076998695) / 29.530588853 + 0.5);
  let last = 0;
  let i = 1;
  let arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone);
  do {
    last = arc;
    i++;
    arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone);
  } while (arc !== last && i < 14);
  return i - 1;
}

/**
 * Chuyển Dương lịch -> Âm lịch Việt Nam
 * @returns {{ day: number, month: number, year: number, isLeap: boolean, jd: number }}
 */
export function convertSolar2Lunar(dd, mm, yy, timeZone = DEFAULT_TZ) {
  const dayNumber = jdFromDate(dd, mm, yy);
  const k = INT((dayNumber - 2415021.076998695) / 29.530588853);
  // k chỉ là ước lượng theo tháng trung bình, có thể lệch 1 tháng nên lùi dần tới tháng chứa ngày này
  let monthIndex = k + 1;
  let monthStart = getNewMoonDay(monthIndex, timeZone);
  while (monthStart > dayNumber) {
    monthIndex--;
    monthStart = getNewMoonDay(monthIndex, timeZone);
  }
  let a11 = getLunarMonth11(yy, timeZone);
  let b11 = a11;
  let lunarYear;
  if (a11 >= monthStart) {
    lunarYear = yy;
    a11 = getLunarMonth11(yy - 1, timeZone);
  } else {
    lunarYear = yy + 1;
    b11 = getLunarMonth11(yy + 1, timeZone);
  }
  const lunarDay = dayNumber - monthStart + 1;
  const diff = INT((monthStart - a11) / 29);
  let lunarLeap = 0;
  let lunarMonth = diff + 11;
  if (b11 - a11 > 365) {
    const leapMonthDiff = getLeapMonthOffset(a11, timeZone);
    if (diff >= leapMonthDiff) {
      lunarMonth = diff + 10;
      if (diff === leapMonthDiff) {
        lunarLeap = 1;
      }
    }
  }
  if (lunarMonth > 12) {
    lunarMonth = lunarMonth - 12;
  }
  if (lunarMonth >= 11 && diff < 4) {
    lunarYear -= 1;
  }
  return {
    day: lunarDay,
    month: lunarMonth,
    year: lunarYear,
    isLeap: lunarLeap === 1,
    jd: dayNumber
  };
}

/**
 * Chuyển Âm lịch -> Dương lịch Việt Nam
 * Trả về null nếu tháng nhuận yêu cầu không tồn tại trong năm đó.
 * @returns {{ day: number, month: number, year: number, jd: number } | null}
 */
export function convertLunar2Solar(lunarDay, lunarMonth, lunarYear, lunarLeap = false, timeZone = DEFAULT_TZ) {
  const isLeap = Boolean(lunarLeap);
  let a11, b11;
  if (lunarMonth < 11) {
    a11 = getLunarMonth11(lunarYear - 1, timeZone);
    b11 = getLunarMonth11(lunarYear, timeZone);
  } else {
    a11 = getLunarMonth11(lunarYear, timeZone);
    b11 = getLunarMonth11(lunarYear + 1, timeZone);
  }
  const k = INT(0.5 + (a11 - 2415021.076998695) / 29.530588853);
  let off = lunarMonth - 11;
  if (off < 0) {
    off += 12;
  }
  if (b11 - a11 > 365) {
    const leapOff = getLeapMonthOffset(a11, timeZone);
    let leapMonth = leapOff - 2;
    if (leapMonth < 0) {
      leapMonth += 12;
    }
    if (isLeap && lunarMonth !== leapMonth) {
      return null;
    } else if (isLeap || off >= leapOff) {
      off += 1;
    }
  } else if (isLeap) {
    return null;
  }
  const monthStart = getNewMoonDay(k + off, timeZone);
  const nextMonthStart = getNewMoonDay(k + off + 1, timeZone);
  const monthLength = nextMonthStart - monthStart;
  if (lunarDay < 1 || lunarDay > monthLength) {
    return null;
  }
  const jd = monthStart + lunarDay - 1;
  const solar = jdToDate(jd);
  return { ...solar, jd };
}

/**
 * Lấy số ngày (29 hoặc 30) của một tháng Âm lịch cụ thể
 */
export function getLunarMonthLength(lunarMonth, lunarYear, lunarLeap = false, timeZone = DEFAULT_TZ) {
  const start = convertLunar2Solar(1, lunarMonth, lunarYear, lunarLeap, timeZone);
  if (!start) return 0;
  const day30 = convertLunar2Solar(30, lunarMonth, lunarYear, lunarLeap, timeZone);
  return day30 ? 30 : 29;
}

/**
 * Tìm tháng nhuận (1..12) của một năm Âm lịch, trả về 0 nếu không có tháng nhuận
 */
export function getLeapMonthOfYear(lunarYear, timeZone = DEFAULT_TZ) {
  for (let m = 1; m <= 12; m++) {
    if (convertLunar2Solar(1, m, lunarYear, true, timeZone)) {
      return m;
    }
  }
  return 0;
}

/**
 * Tính Can Chi năm, tháng, ngày
 */
export function getYearCanChi(lunarYear) {
  const can = CAN[(lunarYear + 6) % 10];
  const chiIndex = (lunarYear + 8) % 12;
  const chi = CHI[chiIndex];
  return `${can} ${chi}`;
}

export function getMonthCanChi(lunarMonth, lunarYear) {
  const can = CAN[(lunarYear * 12 + lunarMonth + 3) % 10];
  const chi = CHI[(lunarMonth + 1) % 12];
  return `${can} ${chi}`;
}

export function getDayCanChi(jd) {
  const canIndex = (jd + 9) % 10;
  const chiIndex = (jd + 1) % 12;
  return {
    canIndex,
    chiIndex,
    text: `${CAN[canIndex]} ${CHI[chiIndex]}`
  };
}

/**
 * Lấy danh sách Giờ Hoàng Đạo trong ngày
 */
export function getGioHoangDao(jd) {
  const chiIndex = (jd + 1) % 12;
  const hours = GIO_HOANG_DAO_TABLE[chiIndex % 6];
  return hours.map((h) => ({
    chi: CHI[h],
    range: GIO_CHI_RANGES[h],
    label: `${CHI[h]} (${GIO_CHI_RANGES[h]})`
  }));
}

/**
 * Lấy thông tin Ngày Hoàng Đạo / Hắc Đạo
 */
export function getDayQuality(lunarMonth, jd) {
  const dayChi = (jd + 1) % 12;
  const thanhLongStart = ((lunarMonth - 1) % 6) * 2;
  const starIndex = (dayChi - thanhLongStart + 12) % 12;
  const star = HOANG_DAO_STARS[starIndex];
  return {
    isHoangDao: star.good,
    starName: star.name,
    label: star.good ? `Hoàng đạo (${star.name})` : `Hắc đạo (${star.name})`
  };
}

/**
 * Lấy ngày lễ Việt Nam (cả Dương lịch và Âm lịch) cho một ngày cụ thể
 */
export function getHolidaysForDate(dd, mm, yy, lunarInfo) {
  const holidays = [];
  const solarHoliday = SOLAR_HOLIDAYS[`${dd}-${mm}`];
  if (solarHoliday && yy >= (solarHoliday.since ?? 0)) {
    holidays.push({ ...solarHoliday, type: 'solar' });
  }
  if (!lunarInfo.isLeap) {
    const lunarKey = `${lunarInfo.day}-${lunarInfo.month}`;
    if (LUNAR_HOLIDAYS[lunarKey]) {
      holidays.push({ ...LUNAR_HOLIDAYS[lunarKey], type: 'lunar' });
    }
    // Kiểm tra đêm Giao Thừa (ngày cuối tháng Chạp - 29 hoặc 30 tháng 12 Âm lịch)
    if (lunarInfo.month === 12 && lunarInfo.day >= 29) {
      const monthLen = getLunarMonthLength(12, lunarInfo.year, false);
      if (lunarInfo.day === monthLen) {
        holidays.push({ name: 'Giao Thừa (Tất Niên)', major: true, type: 'lunar' });
      }
    }
  }
  return holidays;
}

/**
 * Lấy đầy đủ thông tin phong phú cho một ngày Dương lịch
 */
export function getDayDetails(dd, mm, yy, timeZone = DEFAULT_TZ) {
  const lunar = convertSolar2Lunar(dd, mm, yy, timeZone);
  const jd = lunar.jd;
  const dow = (jd + 1) % 7; // 0 = Chủ Nhật, 1 = Thứ Hai...
  const dayCanChi = getDayCanChi(jd);
  const termIdx = getSolarTermIndex(jd, timeZone);
  const prevTermIdx = getSolarTermIndex(jd - 1, timeZone);
  const isSolarTermStart = termIdx !== prevTermIdx;
  const quality = getDayQuality(lunar.month, jd);
  const holidays = getHolidaysForDate(dd, mm, yy, lunar);

  const lunarMonthText = lunar.isLeap ? `${lunar.month} nhuận` : `${lunar.month}`;
  const shortLunar = lunar.day === 1
    ? `1/${lunar.month}${lunar.isLeap ? 'N' : ''}`
    : `${lunar.day}`;

  return {
    solar: {
      day: dd,
      month: mm,
      year: yy,
      iso: formatIsoDate(yy, mm, dd),
      dow,
      dowName: DAY_OF_WEEK_VI[dow],
      dowShort: DAY_OF_WEEK_SHORT[dow]
    },
    lunar: {
      ...lunar,
      monthText: lunarMonthText,
      shortLabel: shortLunar,
      fullLabel: `Mùng ${lunar.day <= 10 ? lunar.day : ''}`.trim()
        ? (lunar.day <= 10 ? `Mùng ${lunar.day}` : `Ngày ${lunar.day}`) + ` tháng ${lunarMonthText} năm ${getYearCanChi(lunar.year)}`
        : `${lunar.day}/${lunarMonthText}`,
      isMung1: lunar.day === 1,
      isRam: lunar.day === 15
    },
    canChi: {
      year: getYearCanChi(lunar.year),
      month: getMonthCanChi(lunar.month, lunar.year),
      day: dayCanChi.text,
      zodiac: CON_GIAP[(lunar.year + 8) % 12]
    },
    solarTerm: {
      name: TIET_KHI[termIdx],
      isStart: isSolarTermStart
    },
    quality,
    gioHoangDao: getGioHoangDao(jd),
    holidays
  };
}

/**
 * Format YYYY-MM-DD an toàn theo giờ địa phương
 */
export function formatIsoDate(year, month, day) {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Parse YYYY-MM-DD sang { year, month, day }
 */
export function parseIsoDate(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  return { year: y, month: m, day: d };
}

/**
 * Lấy ngày Dương lịch hôm nay theo giờ máy
 */
export function getTodaySolar() {
  const now = new Date();
  return {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
    iso: formatIsoDate(now.getFullYear(), now.getMonth() + 1, now.getDate())
  };
}
