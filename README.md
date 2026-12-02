# TÍNH TRƯỚC KHI TING

Mini website khảo sát cho chiến dịch **Con Nhà “Lính”, Tính Rồi Mua**: Campaign Communication Evaluation + BNPL Decision Check, cùng một hành trình và một Response ID. Kèm trang quản trị (Admin Dashboard).

Chạy trên **Cloudflare Workers** (miễn phí, không ngủ) với cơ sở dữ liệu **Cloudflare D1** (SQLite).

- Bản online: https://tinhtruockhiting.tinh-truoc-khi-ting.workers.dev/
- Quản trị: https://tinhtruockhiting.tinh-truoc-khi-ting.workers.dev/admin/

## Chạy trên máy

Yêu cầu: Node.js 20 trở lên.

```powershell
npm install
npm run dev
```

Mở http://localhost:8787/. Dữ liệu khi chạy thử trên máy nằm trong thư mục `.wrangler/` (tách biệt với dữ liệu online).

Tạo tài khoản quản trị cho bản chạy trên máy:

```powershell
npm run admin -- testadmin admin --local
```

## Deploy

```powershell
npx wrangler login     # lần đầu, đăng nhập tài khoản Cloudflare
npm run deploy         # cập nhật cấu trúc CSDL (nếu có) rồi đưa code mới lên
```

### Quản lý tài khoản quản trị (bản online)

```powershell
npm run admin -- <ten-dang-nhap> admin    # xem dashboard + xuất dữ liệu
npm run admin -- <ten-dang-nhap> viewer   # chỉ xem dashboard
```

Mật khẩu được tạo ngẫu nhiên và ghi vào file `admin-password.txt` (không đưa lên git). Chạy lại lệnh với cùng tên đăng nhập để đổi mật khẩu. Muốn tự đặt mật khẩu (ít nhất 10 ký tự), đặt biến môi trường `ADMIN_PASSWORD` trước khi chạy lệnh.

## Cấu trúc

```
public/                      Giao diện (file tĩnh)
  index.html, css/, js/      Khảo sát (js/app.js = luồng, js/art.js = hình minh họa SVG)
  shared/survey-config.js    Toàn bộ nội dung câu hỏi, phương án, phản hồi Round, lời nhận xét kết quả (dùng chung giao diện + server)
  admin/                     Admin Dashboard (export.js tạo file .xlsx/.csv ngay trên trình duyệt)
src/worker.js                API trên Cloudflare Workers
src/auth.js                  Đăng nhập, phiên, phân quyền
lib/                         Kiểm tra/chấm điểm (survey), chỉ số dashboard (metrics), bảng dữ liệu xuất (table)
migrations/                  Cấu trúc CSDL D1
scripts/create-admin.mjs     Tạo tài khoản quản trị
wrangler.toml                Cấu hình Cloudflare
```

**Sửa nội dung:** chỉ cần sửa `public/shared/survey-config.js` rồi `npm run deploy`. Không đổi giá trị `v` (mã lưu trữ) sau khi đã thu thập dữ liệu.

**Thay hình ảnh nhận diện:** nhân vật và hình minh họa hiện là SVG tạm trong `public/js/art.js`. Khi có nhân vật, bộ màu và font chính thức, đặt ảnh vào `public/assets/` và thay các hàm trong `art.js`; màu và font chỉnh ở đầu `public/css/style.css` (`:root`).

## Logic khảo sát

Introduction → Quyền riêng tư (phải đồng ý) → Screening → Campaign Evaluation → Decision Check (4 Round) → Intention Check → Result & Feedback.

- Không đạt 1 trong 3 tiêu chí sàng lọc → cảm ơn, kết thúc, lưu là **Invalid**.
- Câu 2 chọn “Chưa từng” hoặc “Không chắc/Không nhớ” → bỏ qua Câu 3-13, sang thẳng Decision Check (vẫn được tính trong Decision Check và Intention Check).
- Câu 4 và Câu 6 chỉ hiện các phương án đã chọn ở Câu 3 và Câu 5 (cộng “Không nhớ rõ” / “Không có nội dung nào đặc biệt ấn tượng”).
- Tự động lưu sau mỗi màn hình, đồng thời lưu trên trình duyệt nên tải lại trang không mất dữ liệu.
- Phản hồi được đánh dấu **Completed** khi bấm “XEM KẾT QUẢ” ở Intention Check (đã trả lời đủ câu bắt buộc). Góp ý ở màn hình Kết quả được lưu khi bấm HOÀN TẤT. Gửi lặp lại không tạo bản ghi trùng.
- Điểm Decision Check được server tự tính lại từ lựa chọn, không lấy từ trình duyệt.

## Định nghĩa chỉ số trên Dashboard

- **Phản hồi hợp lệ**: đạt cả 3 tiêu chí sàng lọc. **Không hợp lệ**: không đạt. **Hoàn thành**: hợp lệ và đã làm xong Intention Check. **Chưa hoàn thành**: còn đang làm hoặc bỏ dở.
- Chỉ số Campaign, Decision, Intention tính trên phản hồi **hợp lệ đã hoàn thành**. Các chỉ số đánh giá chiến dịch (Câu 3-13) tính trên nhóm đã tiếp cận.
- **Awareness Rate** = % chọn “Đã từng” ở Câu 2. **Message Recall** = % “Đã từng” ở Câu 11. **Message Understanding Rate** = % chọn B ở Câu 12.
- **INT Score** = trung bình INT1-INT3. **Positive Intention Rate** = % có INT Score ≥ 5 (có thể đổi `POSITIVE_INTENTION_MIN` trong file cấu hình).

## Xuất dữ liệu

Tab **Dữ liệu** (vai trò admin): lọc theo trạng thái, nhóm tuổi, khu vực, trải nghiệm BNPL, tiếp cận chiến dịch, khoảng ngày; xuất **.xlsx** (kèm sheet *Codebook* mô tả từng cột) hoặc **.csv** (UTF-8, mở được bằng Excel).

Mỗi câu hỏi là một cột. Câu nhiều lựa chọn có thêm cột 0/1 cho từng phương án (ví dụ `Campaign_Channels_TikTok`), thang đo lưu dạng số, câu bỏ qua để trống. Thời gian theo giờ Việt Nam (UTC+7). Dùng trực tiếp được trong Excel và SPSS.

## Sao lưu dữ liệu

```powershell
npx wrangler d1 export DB --remote --output backup.sql
```

## Giới hạn gói miễn phí Cloudflare (đủ cho một đợt khảo sát)

100.000 lượt gọi API/ngày, D1 5 GB lưu trữ, 100.000 lượt ghi/ngày.
