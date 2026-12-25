# Phân Tích Dự Án: Lịch Âm Dương & Ghi Chú Gia Đình (PWA)

> Tài liệu phân tích yêu cầu, kiến trúc kỹ thuật, bài toán thông báo Google Calendar và kế hoạch triển khai trên GitHub Pages.

---

## 1. Tổng Quan & Mục Tiêu Dự Án

### 1.1. Bối cảnh & Nhu cầu
Xây dựng một ứng dụng web (HTML/CSS/JS) gọn nhẹ, dễ sử dụng trên cả máy tính và điện thoại (cài được ra màn hình chính như ứng dụng gốc thông qua **PWA - Progressive Web App**), phục vụ cho hai vợ chồng, gia đình và người thân:

- **Xem lịch Âm - Dương xen kẽ trực quan**: Mỗi ngày trong lịch tháng hiển thị rõ đồng thời ngày Dương lịch và ngày Âm lịch (đánh dấu nổi bật Mùng 1, Rằm, tháng nhuận, ngày lễ Tết Việt Nam).
- **Ghi chú theo lịch (Note)**: Thêm ghi chú cho bất kỳ ngày nào, đặc biệt hỗ trợ **lặp lại hàng năm theo Ngày Âm** (ngày giỗ, cúng rằm/mùng 1, sinh nhật âm lịch) hoặc **lặp theo Ngày Dương**.
- **Kéo & đồng bộ sự kiện từ Google Calendar xen kẽ**: Hiển thị các lịch hẹn từ Google Calendar (lịch cá nhân, lịch chung của 2 vợ chồng) ngay trên cùng lưới lịch Âm - Dương.
- **Triển khai miễn phí trên GitHub Pages**: Không cần thuê server/VPS, không tốn chi phí duy trì hàng tháng, dễ chỉnh sửa và cập nhật mã nguồn.

### 1.2. Đối tượng sử dụng
1. **Hai vợ chồng / Gia đình**: Dùng chung lịch gia đình qua Google Calendar Shared Calendar, cùng theo dõi ngày giỗ/rằm/lịch sinh hoạt chung.
2. **Người thân / Bạn bè**: Chỉ cần mở link web trên GitHub Pages và chọn *"Thêm vào màn hình chính"* là có thể dùng ngay (có thể dùng độc lập offline không cần đăng nhập Google, hoặc tự đăng nhập tài khoản Google của riêng họ).

---

## 2. Phân Tích Chuyên Sâu: Bài Toán Đồng Bộ & Thông Báo Google Calendar

### 2.1. Cách kéo thông tin Google Calendar trên GitHub Pages (Frontend-only)

Vì GitHub Pages chỉ lưu trữ file tĩnh (không có backend server), có 3 cách tiếp cận khi làm việc với Google Calendar:

| Phương án | Cách hoạt động | Ưu điểm | Nhược điểm | Đánh giá |
|---|---|---|---|---|
| **1. Google Identity Services (OAuth 2.0 Client-side)** | Người dùng đăng nhập Google ngay trên trình duyệt bằng `Client ID` (không cần Client Secret), gọi trực tiếp Google Calendar REST API v3. | - **Bảo mật cao**: Lịch gia đình vẫn để chế độ riêng tư (Private).<br>- **Đọc được nhiều lịch** (Lịch cá nhân + Lịch chung 2 vợ chồng).<br>- **Đồng bộ 2 chiều**: Tạo ghi chú trên web đẩy thẳng lên Google Calendar. | - Chủ dự án cần tạo 1 `OAuth Client ID` miễn phí trên Google Cloud Console (làm 1 lần, mất ~5 phút).<br>- Ở chế độ `Testing`, cần thêm email người dùng (tối đa 100 người, rất thoải mái cho gia đình/bạn bè) mà không cần Google duyệt app. | **Khuyên dùng (Chính)** |
| **2. Import file `.ics` (iCalendar)** | Xuất file `.ics` từ Google Calendar / Apple Calendar rồi nạp vào web app. | - Không cần đăng nhập, không cần cấu hình Google Cloud.<br>- Hoạt động 100% offline. | - Không tự động cập nhật theo thời gian thực (phải import lại khi có thay đổi).<br>- Lưu ý: Không thể `fetch` trực tiếp link `.ics` của Google từ trình duyệt do chính sách chặn **CORS** của Google. | **Hỗ trợ song song (Dự phòng)** |
| **3. API Key + Public Calendar** | Mở lịch sang chế độ công khai (Public) và đọc bằng API Key. | - Không cần người dùng đăng nhập. | - **Rủi ro riêng tư**: Bất kỳ ai có Calendar ID đều đọc được lịch gia đình. Không ghi ngược được. | **Không khuyến nghị cho lịch cá nhân** |

> **Giải pháp dùng chung cho 2 vợ chồng cực gọn:**
> Anh tạo 1 lịch phụ trên Google Calendar tên **"Lịch Gia Đình"** rồi chia sẻ quyền **"Thực hiện thay đổi đối với sự kiện"** cho email của vợ. Khi cả hai đăng nhập Google trên PWA này và chọn lịch "Lịch Gia Đình" làm lịch đồng bộ mặc định, mọi ghi chú 2 người thêm sẽ tự động xuất hiện trên máy của nhau!

---

### 2.2. Trả lời câu hỏi: *"Có thể bắt thông báo từ Google Calendar về PWA không?"*

Đây là câu hỏi kỹ thuật rất quan trọng, cần phân rõ **giới hạn thật của trình duyệt / iOS / GitHub Pages** và **giải pháp thực tế nhất**:

#### A. Giới hạn kỹ thuật thực tế
1. **GitHub Pages không có Backend chạy ngầm**: Để PWA tự đổ chuông/bắn Web Push Notification khi người dùng **đã đóng hẳn app hoặc khóa màn hình**, bắt buộc phải có một máy chủ (Push Server) gọi Web Push API (VAPID) hoặc Firebase Cloud Messaging (FCM) gửi tới thiết bị.
2. **Google Calendar không gửi Web Push trực tiếp tới PWA**: Google Calendar API chỉ hỗ trợ Webhook (`events.watch`) bắn về một **HTTPS Server có backend**, chứ không bắn thẳng về trình duyệt người dùng.
3. **Giới hạn của iOS (iPhone/iPad)**: Apple chỉ hỗ trợ Web Push từ **iOS 16.4+** với điều kiện web đã cài ra màn hình chính (Home Screen PWA) VÀ thông báo phải đến từ một Push Server. Các bộ đếm thời gian (`setTimeout` / `setInterval`) trong JavaScript sẽ bị iOS tạm đóng băng ngay khi tắt màn hình hoặc chuyển app.

#### B. Giải pháp kiến trúc 2 lớp (Áp dụng ngay — Tin cậy 100%, chi phí 0đ)

Thay vì cố "ép" một web tĩnh chạy ngầm (vốn dễ bị iOS/Android giết tiến trình và mất thông báo), ta kết hợp **2 cơ chế thông báo bổ trợ nhau**:

1. **Lớp 1 — Thông báo hệ thống chuẩn giờ qua Google Calendar (Khi tắt app / khóa màn hình)**:
   - Khi anh hoặc vợ tạo ghi chú trên PWA và bật tùy chọn **"Đồng bộ Google Calendar"** kèm thời gian nhắc (ví dụ: trước 30 phút, trước 1 ngày, hoặc 08:00 sáng), PWA sẽ tạo sự kiện lên Google Calendar kèm `reminders.overrides`.
   - Ứng dụng **Google Calendar có sẵn trên điện thoại iPhone/Android** sẽ chịu trách nhiệm bắn thông báo hệ thống (Push Notification) đúng giờ 100%, không bao giờ bị trễ hay bị hệ điều hành chặn!
   - Với **ghi chú Âm lịch hàng năm** (như ngày giỗ, rằm, mùng 1), PWA hỗ trợ tính sẵn ngày Dương tương ứng của nhiều năm tiếp theo (ví dụ 3–5 năm tới) và đẩy lên Google Calendar chỉ với 1 bấm để điện thoại tự nhắc hàng năm.

2. **Lớp 2 — Thông báo chủ động ngay trong PWA (In-app & Local Notification)**:
   - Khi mở PWA (hoặc để mở trên máy tính/điện thoại), module `notifications.js` tự động tổng hợp:
     - Các sự kiện sắp diễn ra kéo về từ Google Calendar.
     - Ghi chú cá nhân / Ghi chú ngày Âm hôm nay và ngày mai.
     - Nhắc tự động **Mùng 1** và **Rằm (15 Âm lịch)** (tùy chọn bật/tắt).
   - Hiển thị thanh nhắc việc thông minh ngay trong app + bắn **Web Notification API** (qua Service Worker `showNotification`) khi trình duyệt cho phép.

#### C. Phương án mở rộng Giai đoạn 2 (Nếu muốn nhận thông báo nền độc lập không qua app Google Calendar)
Nếu sau này anh muốn tự động nhận thông báo mỗi sáng về **Lịch Âm + Sự kiện Google Calendar** ngay cả khi không mở app:
- **Cách dễ nhất (0đ, 10 phút thiết lập)**: Dùng **Google Apps Script** (có sẵn trong tài khoản Google, chạy Time-driven Trigger mỗi ngày lúc 07:00 sáng) đọc trực tiếp Google Calendar của anh + tính ngày Âm lịch rồi gửi tin nhắn tổng hợp vào nhóm chat **Telegram** của 2 vợ chồng (đã đính kèm code mẫu trong `docs/GOOGLE_CALENDAR_SETUP.md`).
- **Cách chuẩn Web Push PWA (0đ trong hạn mức miễn phí)**: Dùng **Cloudflare Workers** (Cron Trigger) + **Cloudflare KV** + **Web Push (VAPID)** để bắn thông báo trực tiếp tới biểu tượng PWA trên cả iOS và Android.

---

## 3. Kiến Trúc Kỹ Thuật & Lựa Chọn Công Nghệ

### 3.1. Tại sao chọn Vanilla HTML / CSS / ES Modules (Zero-build)?
- **Tương thích tuyệt đối với GitHub Pages**: Có thể bật GitHub Pages trực tiếp từ nhánh `main` hoặc dùng GitHub Actions mà không cần cài Node/Webpack phức tạp mỗi khi sửa nhỏ.
- **Tốc độ tải siêu nhanh & Offline 100%**: Tổng dung lượng mã nguồn nhỏ gọn, Service Worker cache toàn bộ tài nguyên ngay lần truy cập đầu tiên.
- **Không phụ thuộc thư viện ngoài cho lõi Âm lịch**: Thuật toán thiên văn Âm lịch Việt Nam (múi giờ UTC+7, chuẩn thuật toán Hồ Ngọc Đức / Jean Meeus) được viết thuần JavaScript, kiểm thử tự động bằng Node test runner để đảm bảo chính xác tuyệt đối tháng nhuận và ngày Sóc.
- **Dễ bảo trì & mở rộng**: Chia tách rõ ràng theo module ES6 (`lunar.js`, `storage.js`, `gcal.js`, `notifications.js`, `app.js`).

### 3.2. Cấu trúc thư mục dự án

```text
amlich/
├── index.html                      # Trang chính PWA (tích hợp meta iOS/Android & manifest)
├── manifest.webmanifest            # Cấu hình PWA (tên app, màu chủ đạo, icon, standalone)
├── sw.js                           # Service Worker (cache offline, cập nhật tự động, notification)
├── css/
│   └── styles.css                  # Giao diện responsive (Mobile-first + Desktop 2 cột, Dark/Light mode)
├── js/
│   ├── config.js                   # Cấu hình mặc định (Google Client ID tùy chọn, phiên bản)
│   ├── lunar.js                    # Động cơ tính Âm lịch Việt Nam (UTC+7), Can Chi, Tiết khí, Hoàng đạo, Ngày lễ
│   ├── rrule.js                    # Đọc ngày giờ & khai triển sự kiện lặp (RRULE) trong file .ics
│   ├── storage.js                  # Quản lý ghi chú, cài đặt, cache Google Calendar, Export/Import JSON & ICS
│   ├── gcal.js                     # Kết nối Google Calendar API v3 (OAuth 2.0 GIS), đọc/ghi 2 chiều, parser ICS
│   ├── notifications.js            # Quản lý thông báo trình duyệt, nhắc Mùng 1/Rằm, nhắc sự kiện sắp tới
│   └── app.js                      # Bộ điều phối giao diện, lưới lịch, tìm kiếm, đổi ngày, PWA install prompt
├── icons/                          # Bộ biểu tượng PWA chuẩn PNG & SVG (180, 192, 512, maskable)
├── tests/
│   ├── lunar.test.mjs              # Độ chính xác Âm lịch Việt Nam
│   ├── storage.test.mjs            # Ngày lặp, sao lưu, nhập/xuất .ics
│   ├── gcal.test.mjs               # Đẩy / sửa / xóa sự kiện với Google Calendar giả lập
│   ├── notifications.test.mjs      # Thời điểm nhắc trong app
│   └── pwa.test.mjs                # Phiên bản cache & danh sách file offline
├── docs/
│   ├── PROJECT_ANALYSIS.md         # Tài liệu phân tích dự án (file này)
│   └── GOOGLE_CALENDAR_SETUP.md    # Hướng dẫn cấu hình Google Cloud OAuth & Apps Script Telegram
├── .github/
│   └── workflows/
│       └── deploy.yml              # GitHub Actions tự động deploy lên GitHub Pages
└── README.md                       # Hướng dẫn nhanh triển khai & sử dụng
```

### 3.3. Thiết kế dữ liệu (Data Model)

#### Ghi chú cá nhân / gia đình (`NoteItem`)
```json
{
  "id": "note_1735100000_abc12",
  "title": "Giỗ Ông Nội",
  "description": "Chuẩn bị hoa quả, đặt mâm cúng sáng",
  "calendarType": "lunar",          // "solar" | "lunar"
  "solarDate": "2026-12-25",        // YYYY-MM-DD (ngày gốc)
  "lunarDay": 17,                   // 1..30
  "lunarMonth": 11,                 // 1..12
  "lunarLeap": false,               // true nếu thuộc tháng nhuận
  "repeat": "yearly_lunar",         // "none" | "yearly_solar" | "yearly_lunar" | "monthly_lunar"
  "time": "08:00",                  // Giờ nhắc (tùy chọn)
  "remindMinutes": 60,              // Số phút nhắc trước: có giờ (0, 15, 30, 60, 1440); cả ngày, tính từ 00:00 (240, 960, 2400)
  "color": "#c83e3b",               // Màu phân loại
  "category": "gia-dinh",           // "gia-dinh" | "ca-nhan" | "cong-viec" | "le-gio"
  "gcalEventId": null,              // ID sự kiện Google Calendar nếu đã đẩy 2 chiều
  "gcalCalendarId": null,           // Calendar ID nơi sự kiện được lưu
  "gcalPending": false,             // true: có thay đổi chưa gửi lên Google, sẽ gửi ở lần đồng bộ kế tiếp
  "gcalSyncedUntil": null,          // Ngày cuối cùng đã đẩy (ghi chú lặp tự đẩy tiếp khi còn dưới 6 tháng)
  "createdAt": 1735100000000,
  "updatedAt": 1735100000000
}
```

#### Sự kiện kéo từ Google Calendar (`GCalEventCache`)
- Lưu tạm (cache) trong `localStorage` theo tháng đã đồng bộ để **khi mất mạng vẫn xem lại được sự kiện Google Calendar xen kẽ trên lịch**.
- Phân biệt rõ bằng nhãn màu lịch Google và biểu tượng nhỏ để không nhầm lẫn với ghi chú nội bộ.

---

## 4. Chiến Lược PWA & Tương Thích Thiết Bị

Để hoạt động mượt trên cả **iPhone (Safari)**, **Android (Chrome/Edge)** và **Desktop** khi host trên GitHub Pages (thường có subpath dạng `https://user.github.io/amlich/`):

1. **Đường dẫn tương đối 100%**: Toàn bộ `manifest.webmanifest`, `sw.js`, `icons/`, `css/`, `js/` đều sử dụng đường dẫn tương đối (`./...`) để không bị lỗi 404 khi chạy trong thư mục con của GitHub Pages.
2. **Chuẩn icon PNG cho iOS & Android**:
   - `icons/apple-touch-icon.png` (180×180) cho màn hình chính iPhone/iPad.
   - `icons/icon-192.png` (192×192) và `icons/icon-512.png` (512×512) bắt buộc cho tiêu chuẩn Installable PWA của Chrome/Android.
   - `icons/icon-maskable-512.png` có vùng an toàn (safe zone) để Android cắt khung tròn/bo góc đẹp mắt.
3. **Hướng dẫn cài đặt thông minh theo hệ điều hành**:
   - Android / Chrome / Edge: Bắt sự kiện `beforeinstallprompt` để hiển thị nút **"Cài ứng dụng"** 1 chạm.
   - iOS Safari: Tự nhận diện đang mở bằng Safari và chưa ở chế độ `standalone`, hiện hướng dẫn ngắn gọn bấm nút **Chia sẻ (Share) → Thêm vào MH chính**.
4. **Safe-area & Giao diện thân thiện một tay**: Hỗ trợ `viewport-fit=cover`, thanh điều hướng tối ưu cho màn hình điện thoại, chế độ Sáng/Tối (Light/Dark theme).

---

## 5. Lộ Trình Phát Triển (Roadmap)

### Giai đoạn 1 — Bản hoàn chỉnh cốt lõi (MVP - Triển khai ngay)
- [x] Động cơ Âm lịch Việt Nam chuẩn thiên văn UTC+7 (Sóc, Trung khí, Tháng nhuận, Can Chi, 24 Tiết khí, Giờ Hoàng Đạo, Ngày lễ Việt Nam).
- [x] Bộ test tự động kiểm chứng các mốc Âm lịch thực tế (2023–2028, bao gồm tháng nhuận 2023, 2025, 2028).
- [x] Lưới lịch tháng hiển thị **Dương lịch & Âm lịch xen kẽ**, đánh dấu Mùng 1, Rằm, Lễ Tết, chấm màu sự kiện.
- [x] Xem chi tiết ngày + Công cụ **Đổi ngày Dương ↔ Âm** nhanh + Tìm kiếm ghi chú/sự kiện.
- [x] Quản lý Ghi chú (Thêm/Sửa/Xóa), hỗ trợ **lặp theo ngày Âm hàng năm / hàng tháng** (ngày giỗ, rằm, mùng 1) và **lặp theo ngày Dương**.
- [x] Tích hợp **Google Calendar API v3 (OAuth 2.0 GIS)**: Đăng nhập, chọn nhiều lịch hiển thị xen kẽ (Lịch cá nhân + Lịch chung 2 vợ chồng), tạo sự kiện 2 chiều lên Google Calendar kèm nhắc giờ.
- [x] Hỗ trợ **Nhập/Xuất JSON** (sao lưu dữ liệu) và **Nhập/Xuất `.ics`** (dùng khi chưa cấu hình Google OAuth hoặc muốn nạp ngày giỗ vào Apple/Google Calendar).
- [x] Hệ thống nhắc việc trong app + Web Notification (nhắc Mùng 1, Rằm, ghi chú & sự kiện Google Calendar hôm nay/sắp tới).
- [x] Đóng gói PWA hoàn chỉnh (`manifest.webmanifest`, `sw.js`, bộ icon PNG/SVG, banner hướng dẫn cài trên iOS & Android).
- [x] Workflow GitHub Actions deploy tự động lên GitHub Pages.

### Giai đoạn 2 — Mở rộng thông báo nền & đồng bộ gia đình (Tùy chọn sau khi dùng thử)
- [ ] Thiết lập Google Apps Script gửi tin nhắc mỗi sáng qua **Telegram Bot** (có sẵn hướng dẫn & mã mẫu trong `docs/GOOGLE_CALENDAR_SETUP.md`).
- [ ] (Nếu cần Web Push độc lập không qua Google Calendar App): Triển khai Cloudflare Worker miễn phí kết hợp Web Push VAPID.

### Giai đoạn 3 — Tiện ích nâng cao (Tương lai)
- [ ] Chế độ xem lịch theo Tuần / Danh sách sự kiện sắp tới (Agenda 30 ngày).
- [ ] Bộ đếm ngược ngày quan trọng (Đếm ngược Tết Nguyên Đán, kỷ niệm ngày cưới, sinh nhật).
- [ ] Đồng bộ trực tiếp danh sách ghi chú gia đình qua Firebase / Supabase nếu muốn chia sẻ không cần tài khoản Google.

---

## 6. Bảo Mật & Quyền Riêng Tư

- **Kiến trúc Client-side thuần túy**: Không có máy chủ bên thứ ba thu thập dữ liệu lịch cá nhân hay ghi chú của gia đình.
- **Lưu trữ cục bộ**: Ghi chú cá nhân lưu trên trình duyệt của thiết bị (`localStorage`).
- **Token Google OAuth**: Access token của Google chỉ giữ trong bộ nhớ phiên/trình duyệt theo cơ chế Google Identity Services và chỉ xin quyền tối thiểu (`calendar.events`, `calendar.readonly`). Không bao giờ lưu `Client Secret` trong mã nguồn GitHub công khai.
