-- Migration: Thêm trạng thái học thử (Trial), bảo lưu (Reserved), không đăng ký (NotEnrolled)
-- và 4 cột mốc ngày cho bảng Students.
-- Idempotent: an toàn khi chạy lại nhiều lần.

SET XACT_ABORT ON;
BEGIN TRANSACTION;

-- 1. Thêm 4 cột mốc ngày (nullable DATE) nếu chưa tồn tại
IF COL_LENGTH('dbo.Students', 'TrialStartDate') IS NULL
BEGIN
    ALTER TABLE dbo.Students ADD TrialStartDate DATE NULL;
END;

IF COL_LENGTH('dbo.Students', 'OfficialStartDate') IS NULL
BEGIN
    ALTER TABLE dbo.Students ADD OfficialStartDate DATE NULL;
END;

IF COL_LENGTH('dbo.Students', 'ReservedDate') IS NULL
BEGIN
    ALTER TABLE dbo.Students ADD ReservedDate DATE NULL;
END;

IF COL_LENGTH('dbo.Students', 'DroppedDate') IS NULL
BEGIN
    ALTER TABLE dbo.Students ADD DroppedDate DATE NULL;
END;

-- 2. Cập nhật CHECK constraint CK_Students_Status
-- Hỗ trợ 5 trạng thái chính: Active, Trial, Reserved, Dropped, NotEnrolled
-- (giữ Paused, Graduated để tương thích dữ liệu cũ nếu có)
IF EXISTS (
    SELECT 1
    FROM sys.check_constraints
    WHERE name = 'CK_Students_Status'
      AND parent_object_id = OBJECT_ID('dbo.Students')
)
BEGIN
    ALTER TABLE dbo.Students DROP CONSTRAINT CK_Students_Status;
END;

ALTER TABLE dbo.Students
    ADD CONSTRAINT CK_Students_Status
    CHECK (Status IN ('Active', 'Trial', 'Reserved', 'Dropped', 'NotEnrolled', 'Paused', 'Graduated'));

COMMIT TRANSACTION;
GO
