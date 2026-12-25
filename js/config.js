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
  APP_VERSION: '1.0.0',
  TIMEZONE_OFFSET: 7, // Giờ Việt Nam (UTC+7)
  // Dán Google OAuth 2.0 Web Client ID vào đây (tùy chọn), ví dụ:
  // '1234567890-abcdefg.apps.googleusercontent.com'
  DEFAULT_GOOGLE_CLIENT_ID: '',
  GOOGLE_SCOPES: [
    'https://www.googleapis.com/auth/calendar.readonly',
    'https://www.googleapis.com/auth/calendar.events'
  ].join(' ')
};
