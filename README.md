# TÍNH TRƯỚC KHI TING

Mini website khảo sát cho chiến dịch **Con Nhà “Lính”, Tính Rồi Mua**: Campaign Communication Evaluation + BNPL Decision Check, cùng một hành trình và một Response ID. Kèm trang quản trị (Admin Dashboard).

## Chạy trên máy

Yêu cầu: **Node.js 22.5 trở lên** (dùng SQLite có sẵn trong Node, không cần cài cơ sở dữ liệu).

```powershell
npm install
npm start
```

- Khảo sát: http://localhost:3000/
- Quản trị: http://localhost:3000/admin/

Lần chạy đầu tiên, hệ thống tự tạo tài khoản `admin` với mật khẩu ngẫu nhiên, lưu tại `data/initial-admin-password.txt`. Sau khi đăng nhập, nên đổi mật khẩu rồi xóa file đó.

### Quản lý tài khoản quản trị

```powershell
npm run user -- <ten-dang-nhap> <mat-khau> admin    # xem dashboard + xuất dữ liệu
npm run user -- <ten-dang-nhap> <mat-khau> viewer   # chỉ xem dashboard
```

Chạy lại lệnh với cùng tên đăng nhập để đổi mật khẩu hoặc vai trò.

### Biến môi trường (tùy chọn)

| Biến | Ý nghĩa |
|---|---|
| `PORT` | Cổng chạy web (mặc định 3000) |
| `DATA_DIR` | Thư mục lưu dữ liệu (mặc định `./data`) |
| `ADMIN_USER`, `ADMIN_PASSWORD` | Tài khoản admin tạo ở lần chạy đầu |
| `SESSION_SECRET` | Khóa ký phiên đăng nhập (mặc định tự sinh trong `data/secret.key`) |
| `TRUST_PROXY` | Đặt `1` khi chạy sau reverse proxy / hosting có HTTPS |

## Cấu trúc

```
shared/survey-config.js   Toàn bộ nội dung câu hỏi, phương án, phản hồi Round, lời nhận xét kết quả (dùng chung client + server)
public/                   Giao diện khảo sát (index.html, css/, js/app.js, js/art.js = hình minh họa SVG)
public/admin/             Admin Dashboard
server.js                 Máy chủ Express + API
lib/                      Lưu trữ (db), kiểm tra/chấm điểm (survey), chỉ số (metrics), xuất file (export), đăng nhập (auth)
data/                     CSDL survey.db, tài khoản, khóa phiên (không đưa lên git)
```

**Sửa nội dung:** chỉ cần sửa `shared/survey-config.js`. Không đổi giá trị `v` (mã lưu trữ) sau khi đã thu thập dữ liệu.

**Thay hình ảnh nhận diện:** nhân vật và hình minh họa hiện là SVG tạm trong `public/js/art.js`. Khi có nhân vật, bộ màu và font chính thức, đặt ảnh vào `public/assets/` và thay các hàm trong `art.js`; màu và font chỉnh ở đầu `public/css/style.css` (`:root`).

## Logic khảo sát

Introduction → Quyền riêng tư (phải đồng ý) → Screening → Campaign Evaluation → Decision Check (4 Round) → Intention Check → Result & Feedback.

- Không đạt 1 trong 3 tiêu chí sàng lọc → cảm ơn, kết thúc, lưu là **Invalid**.
- Câu 2 chọn “Chưa từng” hoặc “Không chắc/Không nhớ” → bỏ qua Câu 3-13, sang thẳng Decision Check (vẫn được tính trong Decision Check và Intention Check).
- Câu 4 và Câu 6 chỉ hiện các phương án đã chọn ở Câu 3 và Câu 5 (cộng “Không nhớ rõ” / “Không có nội dung nào đặc biệt ấn tượng”).
- Tự động lưu sau mỗi màn hình, đồng thời lưu trên trình duyệt nên tải lại trang không mất dữ liệu.
- Phản hồi được đánh dấu **Completed** khi bấm “XEM KẾT QUẢ” ở Intention Check (đã trả lời đủ câu bắt buộc). Góp ý ở màn hình Kết quả được lưu khi bấm HOÀN TẤT. Gửi lặp lại không tạo bản ghi trùng.
- Điểm Decision Check được máy chủ tự tính lại từ lựa chọn, không lấy từ trình duyệt.

## Định nghĩa chỉ số trên Dashboard

- **Phản hồi hợp lệ**: đạt cả 3 tiêu chí sàng lọc. **Không hợp lệ**: không đạt. **Hoàn thành**: hợp lệ và đã làm xong Intention Check. **Chưa hoàn thành**: còn đang làm hoặc bỏ dở.
- Chỉ số Campaign, Decision, Intention tính trên phản hồi **hợp lệ đã hoàn thành**. Các chỉ số đánh giá chiến dịch (Câu 3-13) tính trên nhóm đã tiếp cận.
- **Awareness Rate** = % chọn “Đã từng” ở Câu 2. **Message Recall** = % “Đã từng” ở Câu 11. **Message Understanding Rate** = % chọn B ở Câu 12.
- **INT Score** = trung bình INT1-INT3. **Positive Intention Rate** = % có INT Score ≥ 5 (có thể đổi `POSITIVE_INTENTION_MIN` trong file cấu hình).

## Xuất dữ liệu

Tab **Dữ liệu** (vai trò admin): lọc theo trạng thái, nhóm tuổi, khu vực, trải nghiệm BNPL, tiếp cận chiến dịch, khoảng ngày; xuất **.xlsx** (kèm sheet *Codebook* mô tả từng cột) hoặc **.csv** (UTF-8, mở được bằng Excel).

Mỗi câu hỏi là một cột. Câu nhiều lựa chọn có thêm cột 0/1 cho từng phương án (ví dụ `Campaign_Channels_TikTok`), thang đo lưu dạng số, câu bỏ qua để trống. Thời gian theo giờ Việt Nam (UTC+7). Dùng trực tiếp được trong Excel và SPSS.

## Đưa lên mạng

Chạy được trên mọi hosting hỗ trợ Node.js 22 và có ổ đĩa lưu trữ lâu dài (VPS, Render/Railway có persistent disk...). Lưu ý:
- Đặt `DATA_DIR` trỏ tới ổ đĩa lưu trữ lâu dài và sao lưu định kỳ file `survey.db`.
- Dùng HTTPS và đặt `TRUST_PROXY=1` khi chạy sau proxy.
