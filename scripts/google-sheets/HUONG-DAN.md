# Đổ dữ liệu khảo sát về Google Sheets (Apps Script)

Sau khi cài, mỗi khi người tham gia **qua sàng lọc, xong một Round, nộp bài hoặc gửi góp ý**, website tự gửi dòng của người đó sang Google Sheet:

- Mỗi người là **một dòng** (theo `Response_ID`), được cập nhật dần, không bị trùng.
- Các cột giống hệt file Excel xuất từ Admin, thêm cột cuối `Updated_At` (dùng cho đồng bộ, đừng xóa).
- Sheet `Codebook` mô tả ý nghĩa từng cột (ghi khi bấm "Đồng bộ Google Sheet").
- Nếu Google lỗi tạm thời, khảo sát vẫn chạy bình thường và dữ liệu vẫn nằm trên website. Vào Admin bấm **Đồng bộ Google Sheet** để gửi lại toàn bộ.

## Cài đặt (khoảng 5 phút, làm một lần)

1. Tạo một Google Sheet mới (ví dụ: "TÍNH TRƯỚC KHI TING – Dữ liệu").
2. Trên thanh menu: **Tiện ích mở rộng → Apps Script**.
3. Xóa đoạn code mẫu, dán toàn bộ nội dung file `scripts/google-sheets/Code.gs`, bấm **Lưu** (biểu tượng đĩa).
4. Bấm biểu tượng bánh răng **Cài đặt dự án** → kéo xuống **Thuộc tính tập lệnh** → **Thêm thuộc tính tập lệnh**:
   - Thuộc tính: `TOKEN`
   - Giá trị: mã trong file `sheets-token.txt` (ở thư mục dự án, không đưa lên git)
   - Bấm **Lưu thuộc tính tập lệnh**.
5. Bấm **Triển khai → Tùy chọn triển khai mới**:
   - Bánh răng cạnh "Chọn loại" → **Ứng dụng web**.
   - Thực thi dưới dạng: **Tôi**.
   - Người có quyền truy cập: **Bất kỳ ai** (website không đăng nhập Google được; mã TOKEN ở bước 4 chặn người lạ).
   - Bấm **Triển khai** → **Cấp quyền truy cập** → chọn tài khoản Google → nếu hiện "Google chưa xác minh ứng dụng này": **Nâng cao → Đi tới … (không an toàn)** → **Cho phép**. (Đây là script của chính bạn, chỉ được quyền ghi vào Sheet này.)
6. Sao chép **URL ứng dụng web** (dạng `https://script.google.com/macros/s/…/exec`) và gửi cho người phụ trách website, hoặc tự chạy trong thư mục dự án:

   ```
   npx wrangler secret put SHEETS_WEBHOOK_URL
   ```

   rồi dán URL khi được hỏi.
7. (Tuỳ chọn) Để Admin có nút **Mở Google Sheet**, lưu link Sheet (dạng `https://docs.google.com/spreadsheets/d/…/edit`):

   ```
   npx wrangler secret put SHEETS_URL
   ```

8. Vào trang Admin → tab **Dữ liệu & Xuất file** → bấm **Đồng bộ Google Sheet** để gửi các phản hồi đã có. Từ đó trở đi dữ liệu tự chảy về.

## Lưu ý

- **Sửa Code.gs sau này:** phải vào **Triển khai → Quản lý các lần triển khai → ✏️ → Phiên bản: Phiên bản mới → Triển khai**, nếu không link cũ vẫn chạy code cũ. Link `/exec` giữ nguyên.
- **Đổi TOKEN** (khi lộ mã): đổi trong Thuộc tính tập lệnh và chạy `npx wrangler secret put SHEETS_TOKEN` với cùng giá trị mới.
- **Tắt đồng bộ:** `npx wrangler secret delete SHEETS_WEBHOOK_URL`.
- Có thể thêm sheet khác để vẽ biểu đồ/pivot; đừng sửa tay sheet `Responses` (lần đồng bộ sau sẽ ghi đè dòng đó).
- Chia sẻ Google Sheet chỉ trong nhóm dự án.
