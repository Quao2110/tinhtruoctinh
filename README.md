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

**Google Sheets:** website có thể tự đổ từng phản hồi về một Google Sheet qua Apps Script (bật bằng 2 secret `SHEETS_WEBHOOK_URL`, `SHEETS_TOKEN`). Cách cài: `scripts/google-sheets/HUONG-DAN.md`. Admin có nút **Đồng bộ Google Sheet** để gửi lại toàn bộ. Trên Google Sheet, tiêu đề các cột câu hỏi là nguyên văn câu hỏi gốc; cột hệ thống và chỉ số tính toán giữ mã (xem sheet *Codebook*).

**Font chiến dịch:** SVN-Whimsy (tiêu đề lớn), Kien-Bestoom (nhãn, số, giá) và iCiel Stabile (lời thoại nhân vật) đã gắn sẵn ở `public/assets/fonts/` (woff2, chỉ giữ chữ Latin + tiếng Việt).

**Nguồn truy cập:** gắn `?utm_source=ten-kenh` (hoặc `?src=`) vào link chia sẻ, ví dụ `.../?utm_source=tiktok`. Nếu không có, hệ thống lấy tên miền trang giới thiệu hoặc ghi `direct`.

## Logic khảo sát

Introduction → Quyền riêng tư (phải đồng ý) → Giới thiệu → Xác nhận tham gia (nhập cụm từ “Tôi đồng ý tham gia khảo sát”) → Screening (email + 3 câu sàng lọc) → Campaign Evaluation (Câu 1-15) → Decision Check (Round 1-4 + Final Round) → Intention Check → Result & Website Feedback.

- Không đạt 1 trong 3 tiêu chí sàng lọc → cảm ơn, kết thúc, lưu là **Invalid**.
- Câu 2 chọn “Chưa từng” hoặc “Không chắc/Không nhớ” → khảo sát kết thúc ngay, sang màn Cảm ơn (phản hồi được ghi là Completed, không có dữ liệu Decision Check / Intention Check).
- Câu 3-15 chỉ hỏi người đã tiếp cận chiến dịch, toàn bộ hỏi trước Decision Check.
- Câu 4 và Câu 6 chỉ hiện các phương án đã chọn ở Câu 3 và Câu 5.
- Decision Check (bảng hỏi v3): Round 1-4 mỗi Round một câu DC1-DC4, phương án A-E cố định thứ tự (E = “Tôi không chắc chắn”); đáp án đúng DC1 B, DC2 C, DC3 C, DC4 A. Bấm xác nhận là Round bị khóa (server giữ lựa chọn đầu tiên). Không hiện đáp án/điểm giữa các Round; kết quả chỉ hiện ở cuối.
- Final Round: DC5.1 chọn nhiều, không giới hạn (F01-F09; F09 “Tôi chưa xác định được” loại trừ các phương án khác); yếu tố trọng tâm F01, F03, F05, F07 không được báo trước. DC5.2 là quyết định mua, không tính điểm.
- **Decision Check Score** = DC1 + DC2 + DC3 + DC4 (0-4). **Factor_Count** = số yếu tố trọng tâm được chọn ở DC5.1 (0-4); **Full_4_Factor_Selection** = 1 nếu chọn đủ 4; **Select_All** = 1 nếu chọn cả F01-F08. Điểm do server tự tính.
- Phản hồi được đánh dấu **Completed** khi xong câu bắt buộc cuối cùng (Intention Check, hoặc Câu 2 với người chưa tiếp cận). WF1/WF2 lưu khi bấm KẾT THÚC. Gửi lặp lại không tạo bản ghi trùng.
- Tự động lưu sau mỗi màn hình/Round, đồng thời lưu trên trình duyệt nên tải lại trang không mất dữ liệu.

## Định nghĩa chỉ số trên Dashboard

Chỉ tính phản hồi **hợp lệ**: đạt sàng lọc và không bị Admin đánh dấu *Không hợp lệ* / *Dữ liệu thử nghiệm* (mở chi tiết phản hồi để đổi trạng thái). Mặc định chỉ tính phiên bản khảo sát hiện tại (`SURVEY_VERSION`); dữ liệu cũ nằm ở phiên bản `v1`. Câu bị bỏ qua hoặc chưa trả lời không tính vào mẫu số. Không có dữ liệu hiển thị N/A; số liệu làm tròn 2 chữ số thập phân.

- **Full 4-Factor Selection Rate** = số người chọn đủ F01, F03, F05, F07 / số người hợp lệ đã trả lời DC5.1.
- **Overall Intention Mean** = trung bình INT_Mean (kèm SD) của người hợp lệ trả lời đủ INT1-INT3. INT_Mean = (INT1 + INT2 + INT3) / 3. Nhập kết quả Baseline ở tab Intention để so sánh.
- KPI: **Decision Check Participants ≥ 400** (người đủ điều kiện đã bắt đầu Round 1) và **Full Decision Check Participants ≥ 200** (hoàn thành DC1-DC4, DC5.1, DC5.2); đổi mục tiêu ở `KPI` trong file cấu hình.
- **Unaided Awareness** (Câu 1) và **Tagline Recall** (Câu 11) do Admin mã hóa thủ công (1/0) ngay trong tab Campaign; tỷ lệ chỉ tính trên câu đã mã hóa. Hệ thống gợi ý theo từ khóa `CAMPAIGN_KEYWORDS` / `MESSAGE_KEYWORDS`.
- Drop-off không tính người đang thực hiện (có hoạt động trong `ACTIVE_MINUTES` = 30 phút gần nhất).

## Xuất dữ liệu

Tab **Dữ liệu** (vai trò admin): lọc theo trạng thái, nhóm tuổi, khu vực, trải nghiệm BNPL, tiếp cận chiến dịch, khoảng ngày; xuất **.xlsx** (kèm sheet *Codebook* mô tả từng cột) hoặc **.csv** (UTF-8, mở được bằng Excel).

Mỗi Response ID là một dòng, mỗi câu hỏi và chỉ số là một cột. Câu nhiều lựa chọn có thêm cột 0/1 cho từng phương án (ví dụ `Campaign_Channels_TikTok`), thang đo lưu dạng số, câu bỏ qua để trống. Thời gian theo giờ Việt Nam (UTC+7). Dùng trực tiếp được trong Excel và SPSS.

## Sao lưu dữ liệu

```powershell
npx wrangler d1 export DB --remote --output backup.sql
```

## Giới hạn gói miễn phí Cloudflare (đủ cho một đợt khảo sát)

100.000 lượt gọi API/ngày, D1 5 GB lưu trữ, 100.000 lượt ghi/ngày.
