-- Bảng hỏi phiên bản 2 (brief cập nhật): phiên bản khảo sát, trạng thái dữ liệu, mã hóa thủ công, mốc thời gian
ALTER TABLE responses ADD COLUMN survey_version TEXT;
ALTER TABLE responses ADD COLUMN validity TEXT;            -- NULL = tự động theo sàng lọc; valid | review | invalid | test do Admin đặt
ALTER TABLE responses ADD COLUMN coding TEXT NOT NULL DEFAULT '{}';  -- mã hóa thủ công Câu 1 / Câu 10: {"q1":1,"q10":0}
ALTER TABLE responses ADD COLUMN events TEXT NOT NULL DEFAULT '{}';  -- mốc thời gian: dc_start, r1..r4, final, share, fanpage
-- Dữ liệu thu trước bản cập nhật thuộc phiên bản 1 (câu hỏi Decision Check khác)
UPDATE responses SET survey_version = 'v1' WHERE survey_version IS NULL;
