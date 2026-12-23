/* =====================================================================
   ROXY ACADEMY - Migration thủ công: Thêm mốc nhắc học phí vào bảng Tuitions
   LƯU Ý QUAN TRỌNG: Chạy file SQL này TRƯỚC khi deploy API mới.
   - Thêm 2 cột nullable DueSoonReminderSentAt và OverdueReminderSentAt (DATETIME2 NULL).
   - An toàn khi chạy lại (kiểm tra COL_LENGTH trước khi ALTER TABLE).
   - Giữ nguyên dữ liệu cũ, không xóa hoặc sửa dữ liệu hiện có.
   ===================================================================== */

SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;

    IF COL_LENGTH(N'dbo.Tuitions', N'DueSoonReminderSentAt') IS NULL
    BEGIN
        ALTER TABLE dbo.Tuitions
            ADD DueSoonReminderSentAt DATETIME2 NULL;
    END

    IF COL_LENGTH(N'dbo.Tuitions', N'OverdueReminderSentAt') IS NULL
    BEGIN
        ALTER TABLE dbo.Tuitions
            ADD OverdueReminderSentAt DATETIME2 NULL;
    END

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0
        ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO
