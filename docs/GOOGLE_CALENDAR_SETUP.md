# Hướng Dẫn Kết Nối Google Calendar & Thiết Lập Thông Báo Tự Động

Tài liệu này hướng dẫn từng bước để:
1. Kết nối **Google Calendar** vào ứng dụng Lịch Âm Dương (chạy hoàn toàn miễn phí trên GitHub Pages).
2. Tạo **Lịch Gia Đình dùng chung** cho 2 vợ chồng.
3. (Tùy chọn nâng cao) Cài đặt **Thông báo tự động mỗi sáng qua Telegram** bằng Google Apps Script miễn phí.

---

## Phần 1: Tạo Google OAuth Client ID (Miễn phí, làm 1 lần)

> **Lưu ý:** Chúng ta dùng `OAuth 2.0 Client ID` loại **Web application** (chỉ cần Client ID, **không** cần Client Secret). Client ID là thông tin công khai được phép đặt trong web frontend, miễn là bạn giới hạn đúng tên miền tại mục *Authorized JavaScript origins*.

### Bước 1: Tạo Project trên Google Cloud Console
1. Truy cập [Google Cloud Console](https://console.cloud.google.com/) và đăng nhập tài khoản Google của anh.
2. Nhấn chọn project ở góc trên bên trái → **New Project** → đặt tên ví dụ `Lich-Am-Duong-Gia-Dinh` → **Create**.

### Bước 2: Bật Google Calendar API
1. Ở menu trái chọn **APIs & Services** → **Library**.
2. Tìm từ khóa `Google Calendar API` → bấm vào kết quả → nhấn **Enable**.

### Bước 3: Cấu hình OAuth Consent Screen
1. Chọn **APIs & Services** → **OAuth consent screen** (hoặc **Google Auth Platform → Branding / Audience**).
2. Chọn **External** → điền tên ứng dụng (ví dụ `Lịch Âm Dương Gia Đình`) và email của anh.
3. Ở mục **Scopes**, thêm 2 quyền:
   - `https://www.googleapis.com/auth/calendar.readonly` (đọc danh sách lịch)
   - `https://www.googleapis.com/auth/calendar.events` (đọc và ghi sự kiện)
4. Ở mục **Test users (Người dùng thử nghiệm)**:
   - Bấm **+ Add Users** và thêm **email Gmail của anh, vợ anh và những người thân sẽ dùng**.
   - *(Quan trọng: Để nguyên trạng thái app là **Testing**, không cần gửi Google duyệt Verification — miễn phí và hỗ trợ tới 100 người dùng gia đình/bạn bè!)*

### Bước 4: Tạo OAuth Client ID
1. Chọn **APIs & Services** → **Credentials** → **+ Create Credentials** → **OAuth client ID**.
2. **Application type**: chọn **Web application**.
3. **Authorized JavaScript origins** (rất quan trọng — điền chính xác tên miền, không có dấu `/` ở cuối):
   - Khi chạy trên GitHub Pages: `https://<ten-github-cua-anh>.github.io`
   - Nếu muốn test thêm trên máy tính cá nhân: `http://localhost:8080` hoặc `http://127.0.0.1:5500`
4. Nhấn **Create** → sao chép chuỗi **Client ID** (dạng `1234567890-abcdefg.apps.googleusercontent.com`).

### Bước 5: Dán Client ID vào ứng dụng
Anh có 2 cách:
- **Cách 1 (Khuyên dùng khi chia sẻ cho vợ/người thân)**: Mở file `js/config.js`, dán Client ID vào dòng `DEFAULT_GOOGLE_CLIENT_ID`, sau đó commit & push lên GitHub. Khi vợ anh mở web chỉ cần bấm 1 nút **"Kết nối Google Calendar"** mà không phải tự nhập lại.
- **Cách 2 (Cấu hình ngay trên giao diện)**: Mở app → bấm biểu tượng **Cài đặt (⚙)** → dán **Google OAuth Client ID** → **Lưu & Kết nối Google**.

---

## Phần 2: Tạo Lịch Dùng Chung Cho Hai Vợ Chồng

Để mọi ghi chú (lịch khám, lịch học con, ngày giỗ, đi chơi) tự đồng bộ giữa điện thoại của anh và vợ anh — đồng thời **tự bắn thông báo trên cả 2 máy**:

1. Trên máy tính, mở [calendar.google.com](https://calendar.google.com/).
2. Bên cột trái mục **Lịch khác (Other calendars)** → bấm dấu **+** → **Tạo lịch mới (Create new calendar)**.
3. Đặt tên: `Lịch Gia Đình` → bấm **Tạo lịch**.
4. Vào phần **Cài đặt và chia sẻ** của `Lịch Gia Đình` → mục **Chia sẻ với những người cụ thể** → bấm **Thêm người** → nhập Gmail của vợ anh → chọn quyền **Thực hiện thay đổi đối với sự kiện (Make changes to events)**.
5. Vợ anh mở email chấp nhận lời mời tham gia lịch.
6. Trong app **Lịch Âm Dương PWA**:
   - Cả hai vợ chồng bấm kết nối Google Calendar.
   - Tích chọn hiển thị `Lịch Gia Đình` (và lịch cá nhân nếu muốn).
   - Chọn `Lịch Gia Đình` làm **Lịch mặc định khi đẩy ghi chú lên Google Calendar**.
   - Từ giờ, bất cứ ghi chú nào tạo trên app và bật *"Đẩy lên Google Calendar"* sẽ hiện trên cả 2 máy và **app Google Calendar trên iPhone/Android sẽ tự bắn thông báo đúng giờ!**

---

## Phần 3: (Tùy Chọn) Nhắc Lịch Tự Động Mỗi Sáng Qua Telegram Bằng Google Apps Script

Nếu anh muốn **không cần mở PWA** mà sáng nào lúc 7:00 hệ thống cũng tự gửi tin nhắn nhắc sự kiện Google Calendar hôm nay vào nhóm chat Telegram của 2 vợ chồng (miễn phí 100%, chạy trên server của Google):

1. Tạo một Bot trên Telegram qua `@BotFather` để lấy `BOT_TOKEN`, thêm Bot vào nhóm chat 2 vợ chồng và lấy `CHAT_ID`.
2. Truy cập [script.google.com](https://script.google.com/) → **New Project**.
3. Dán đoạn mã sau và thay `BOT_TOKEN`, `CHAT_ID`:

```javascript
const BOT_TOKEN = 'DAN_TOKEN_TELEGRAM_BOT_VAO_DAY';
const CHAT_ID = 'DAN_CHAT_ID_NHOM_GIA_DINH_VAO_DAY';

function guiNhacLichMoiSang() {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);

  const calendars = CalendarApp.getAllCalendars();
  const lines = [];
  const dateStr = Utilities.formatDate(now, 'Asia/Ho_Chi_Minh', 'dd/MM/yyyy');

  calendars.forEach(cal => {
    if (cal.isHidden()) return;
    const events = cal.getEvents(start, end);
    events.forEach(ev => {
      const timeStr = ev.isAllDayEvent()
        ? 'Cả ngày'
        : Utilities.formatDate(ev.getStartTime(), 'Asia/Ho_Chi_Minh', 'HH:mm');
      lines.push(`• [${timeStr}] ${ev.getTitle()} (${cal.getName()})`);
    });
  });

  if (lines.length === 0) return; // Không có sự kiện thì không làm phiền

  const text = `📅 Lịch hôm nay (${dateStr}):\n\n` + lines.join('\n');
  UrlFetchApp.fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({ chat_id: CHAT_ID, text })
  });
}
```

4. Ở cột trái Apps Script chọn biểu tượng **Đồng hồ (Triggers)** → **Add Trigger**:
   - Function: `guiNhacLichMoiSang`
   - Event source: `Time-driven`
   - Type: `Day timer` → `7am to 8am`
   - Nhấn **Save** và cấp quyền đọc Google Calendar.
