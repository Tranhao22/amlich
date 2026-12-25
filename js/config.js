/**
 * Cấu hình ứng dụng Lịch Âm Dương & Ghi Chú Gia Đình (PWA)
 *
 * Nếu muốn chia sẻ cho vợ/người thân đăng nhập Google Calendar ngay mà không
 * cần tự nhập Client ID, hãy dán Google OAuth Client ID vào biến bên dưới
 * trước khi push lên GitHub Pages.
 * Hướng dẫn tạo Client ID: xem docs/GOOGLE_CALENDAR_SETUP.md
 */
export const APP_CONFIG = {
  APP_NAME: 'Lịch Âm Dương',
  APP_VERSION: '1.1.0',
  TIMEZONE_OFFSET: 7, // Giờ Việt Nam (UTC+7)
  // Google OAuth 2.0 Web Client ID (chỉ dùng Client ID công khai, KHÔNG lưu Client Secret)
  DEFAULT_GOOGLE_CLIENT_ID: '184166616502-sg67jknedls0b6tklmbirkcik0ch07oh.apps.googleusercontent.com',
  GOOGLE_SCOPES: [
    'https://www.googleapis.com/auth/calendar.readonly',
    'https://www.googleapis.com/auth/calendar.events'
  ].join(' ')
};
