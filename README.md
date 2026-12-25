# Lịch Âm Dương & Ghi Chú Gia Đình (PWA)

Ứng dụng web xem **Âm lịch Việt Nam** và **Dương lịch** xen kẽ, hỗ trợ ghi chú theo ngày Dương / lặp lại theo ngày Âm (ngày giỗ, rằm, mùng 1), kết nối với **Google Calendar**, cài đặt được như app gốc (**PWA**) trên iPhone (iOS), Android và máy tính, triển khai miễn phí trên **GitHub Pages**.

## Tính năng chính

- **Lịch Âm - Dương Việt Nam chuẩn thiên văn (UTC+7)**:
  - Hiển thị song song ngày Dương lịch và ngày Âm lịch trên từng ô ngày, nổi bật **Mùng 1**, **Rằm**, **tháng nhuận** và các **ngày lễ Tết Việt Nam**.
  - Xem chi tiết ngày: Can Chi (Năm, Tháng, Ngày), 24 Tiết khí, Giờ Hoàng Đạo, Ngày lễ Âm & Dương.
  - Công cụ **Đổi ngày Dương ↔ Âm** nhanh chóng.
- **Ghi chú theo lịch & Lặp theo Ngày Âm**:
  - Thêm, sửa, xóa ghi chú ngay trên từng ngày.
  - Hỗ trợ lặp lại: *Không lặp*, *Hàng năm theo Dương lịch*, *Hàng năm theo Âm lịch* (ngày giỗ, sinh nhật âm), *Hàng tháng theo Âm lịch* (cúng Mùng 1, Rằm).
  - Xuất/nhập sao lưu dữ liệu `.json` và xuất/nhập lịch `.ics`.
- **Tích hợp Google Calendar**:
  - Đăng nhập Google an toàn bằng OAuth 2.0 (Google Identity Services) — không cần backend server.
  - Chọn nhiều lịch (lịch cá nhân, lịch chung của 2 vợ chồng) hiển thị xen kẽ ngay trên lưới lịch Âm - Dương.
  - Đẩy ghi chú (kể cả ghi chú Âm lịch cho nhiều năm tới) sang Google Calendar kèm thời gian nhắc để điện thoại tự đổ chuông chuẩn giờ.
  - Sửa hoặc xóa ghi chú đã đẩy thì sự kiện trên Google được cập nhật hoặc gỡ theo; nếu chưa đăng nhập, thay đổi được giữ lại và gửi ở lần kết nối sau. Sửa trực tiếp trên Google Calendar **không** đổi ngược lại ghi chú trong app.
- **PWA Offline-first (Thêm vào màn hình chính)**:
  - Hoạt động mượt ngay cả khi không có mạng nhờ Service Worker cache.
  - Tự động gợi ý cài đặt chuẩn cho cả Android/Chrome và iPhone/Safari.

## Tài liệu dự án

- [Phân tích dự án & Kiến trúc kỹ thuật](docs/PROJECT_ANALYSIS.md)
- [Hướng dẫn kết nối Google Calendar & Thông báo tự động](docs/GOOGLE_CALENDAR_SETUP.md)

## Cách triển khai lên GitHub Pages

1. Tạo một repository mới trên GitHub (ví dụ `amlich`) và push toàn bộ mã nguồn này lên nhánh `main`.
2. Trên GitHub, vào **Settings → Pages**:
   - Mục **Build and deployment → Source**: chọn **GitHub Actions** (đã có sẵn file `.github/workflows/deploy.yml`).
   - Hoặc chọn **Deploy from a branch** → nhánh `main` → thư mục `/ (root)`.
3. Chờ khoảng 1 phút, ứng dụng sẽ sẵn sàng tại `https://<username>.github.io/<repo>/`.
4. (Tùy chọn) Xem [docs/GOOGLE_CALENDAR_SETUP.md](docs/GOOGLE_CALENDAR_SETUP.md) để điền `DEFAULT_GOOGLE_CLIENT_ID` trong `js/config.js` nếu muốn dùng đồng bộ Google Calendar.

## Chạy thử & Kiểm thử tại máy cục bộ

Chạy toàn bộ kiểm thử (cần Node.js 22 trở lên):

```bash
node --test "tests/*.test.mjs"
```

Khi phát hành bản mới, tăng `APP_VERSION` trong `js/config.js` và `CACHE_NAME` trong `sw.js` cùng lúc; thêm file JS mới thì thêm vào `CORE_ASSETS` trong `sw.js`.

Chạy máy chủ web cục bộ để xem trên trình duyệt:

```bash
npx serve .
# hoặc dùng Live Server trong VS Code
```
