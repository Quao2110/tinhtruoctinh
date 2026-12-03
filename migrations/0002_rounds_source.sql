-- Bổ sung: nguồn truy cập và danh sách Round Decision Check đã xác nhận (khóa, không cho sửa)
ALTER TABLE responses ADD COLUMN source TEXT;
ALTER TABLE responses ADD COLUMN rounds_done TEXT NOT NULL DEFAULT '[]';
