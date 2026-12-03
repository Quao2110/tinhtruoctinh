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
  index.html, css/, js/      Khảo sát (js/app.js = luồng, js/art.js = nhân vật + hình sản phẩm)
  assets/characters/         Ảnh nhân vật chiến dịch (WebP)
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

**Link Fanpage:** điền vào `LINKS.fanpage` trong `public/shared/survey-config.js` (để trống thì nút “VỀ FANPAGE CHIẾN DỊCH” được ẩn).

**Nhân vật:** ảnh trong `public/assets/characters/` (đã cắt nền, chuyển WebP từ bộ Key Character). Lời thoại của nhân vật ở từng Round là trường `say` trong file cấu hình. Dàn nhân vật ở màn giới thiệu là `texts.cast`; nhân vật dẫn đường và lời thoại ở đầu các màn khác là `texts.guides`.

**Âm thanh:** tạo bằng Web Audio trong `public/js/sound.js` (không cần file âm thanh). Người dùng bật/tắt bằng nút loa trên thanh trên cùng.

**Hình sản phẩm:** đang là SVG trong `public/js/art.js`. Muốn dùng ảnh thật, đặt ảnh vào `public/assets/products/` và thêm `image: 'assets/products/ten-anh.webp'` vào `product` của Round tương ứng.

**Google Sheets:** website có thể tự đổ từng phản hồi về một Google Sheet qua Apps Script (bật bằng 2 secret `SHEETS_WEBHOOK_URL`, `SHEETS_TOKEN`). Cách cài: `scripts/google-sheets/HUONG-DAN.md`. Admin có nút **Đồng bộ Google Sheet** để gửi lại toàn bộ.

**Font chiến dịch:** SVN-Whimsy (tiêu đề lớn), Kien-Bestoom (nhãn, số, giá) và iCiel Stabile (lời thoại nhân vật) đã gắn sẵn ở `public/assets/fonts/` (woff2, chỉ giữ chữ Latin + tiếng Việt).

**Nguồn truy cập:** gắn `?utm_source=ten-kenh` (hoặc `?src=`) vào link chia sẻ, ví dụ `.../?utm_source=tiktok`. Nếu không có, hệ thống lấy tên miền trang giới thiệu hoặc ghi `direct`.

## Logic khảo sát

Introduction → Quyền riêng tư (phải đồng ý) → Screening → Campaign Evaluation (Câu 1-10) → Decision Check (Round 1-4 + Final Round) → Intention Check → Câu 11-13 (chỉ người đã tiếp cận) → Result & Website Feedback.

- Không đạt 1 trong 3 tiêu chí sàng lọc → cảm ơn, kết thúc, lưu là **Invalid**.
- Câu 2 chọn “Chưa từng” hoặc “Không chắc/Không nhớ” → bỏ qua Câu 3-13, sang thẳng Decision Check (vẫn làm Decision Check và Intention Check).
- Câu 11-13 (nhận diện và hiểu thông điệp) hỏi **sau** Intention Check để không gợi ý đáp án trước các tình huống.
- Câu 4 và Câu 6 chỉ hiện các phương án đã chọn ở Câu 3 và Câu 5.
- Decision Check: phương án được đảo thứ tự ngẫu nhiên cho từng người (“Tôi không chắc” luôn ở cuối), chấm theo mã phương án gốc. Bấm xác nhận là Round bị khóa (server giữ lựa chọn đầu tiên, không sửa được). Không hiện đáp án/điểm giữa các Round; kết quả chỉ hiện ở cuối.
- **Decision Score** = DC1 + DC2 + DC3 + DC4 (0-4). **Calculation Score** = DC2B + DC3B + DC4B (0-3). **Integrated Score** = tổng điểm các yếu tố chọn ở DC5C (0-4). Ba điểm lưu và phân tích riêng, không cộng chung. Điểm do server tự tính.
- Phản hồi được đánh dấu **Completed** khi xong câu bắt buộc cuối cùng (Intention Check, hoặc Câu 13 với người đã tiếp cận). WF1/WF2 lưu khi bấm KẾT THÚC. Gửi lặp lại không tạo bản ghi trùng.
- Tự động lưu sau mỗi màn hình/Round, đồng thời lưu trên trình duyệt nên tải lại trang không mất dữ liệu.

## Định nghĩa chỉ số trên Dashboard

Mỗi nhóm chỉ số chỉ dùng phản hồi **hợp lệ** đã hoàn thành module tương ứng (cỡ mẫu n hiển thị cạnh từng chỉ số). Câu bị bỏ qua theo logic không tính là 0. Bộ lọc áp dụng cho mọi tab.

- **Full 4-Factor Consideration Rate** = số người đạt 4/4 / số người hoàn thành 4 Round chính.
- **Overall Intention Mean** = tổng INT_Mean / số người hoàn thành Intention Check. INT_Mean = (INT1 + INT2 + INT3) / 3. **Positive** ≥ 5, **Strong** ≥ 6.
- **Unaided Awareness**: Câu 1 có nhắc đến chiến dịch (so khớp từ khóa `CAMPAIGN_KEYWORDS`, nên đọc lại câu trả lời mở để xác nhận). **Aided Awareness**: Câu 2 = “Đã từng”.
- **Message Recall**: Câu 10 nhắc lại được thông điệp (có cả “tính” và “ting”). **Message Recognition**: Câu 11 = “Đã từng”. **Message Understanding**: Câu 12 chọn B.
- KPI: **400 Tool Completions** (hoàn thành toàn bộ) và **200 Full Decision Check Participants** (hoàn thành cả 5 Round); đổi mục tiêu ở `KPI` trong file cấu hình.

## Xuất dữ liệu

Tab **Dữ liệu** (vai trò admin): lọc theo trạng thái, nhóm tuổi, khu vực, trải nghiệm BNPL, tiếp cận chiến dịch, khoảng ngày; xuất **.xlsx** (kèm sheet *Codebook* mô tả từng cột) hoặc **.csv** (UTF-8, mở được bằng Excel).

Mỗi Response ID là một dòng, mỗi câu hỏi và chỉ số là một cột. Câu nhiều lựa chọn có thêm cột 0/1 cho từng phương án (ví dụ `Campaign_Channels_TikTok`), thang đo lưu dạng số, câu bỏ qua để trống. Thời gian theo giờ Việt Nam (UTC+7). Dùng trực tiếp được trong Excel và SPSS.

## Sao lưu dữ liệu

```powershell
npx wrangler d1 export DB --remote --output backup.sql
```

## Giới hạn gói miễn phí Cloudflare (đủ cho một đợt khảo sát)

100.000 lượt gọi API/ngày, D1 5 GB lưu trữ, 100.000 lượt ghi/ngày.
