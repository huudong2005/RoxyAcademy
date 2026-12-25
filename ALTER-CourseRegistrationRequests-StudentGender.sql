/* =====================================================================
   ROXY ACADEMY - Migration thủ công: Thêm cột giới tính học viên vào bảng CourseRegistrationRequests
   LƯU Ý QUAN TRỌNG: Chạy file SQL này TRƯỚC khi deploy API mới.
   - Thêm cột nullable StudentGender (NVARCHAR(20) NULL) vào bảng dbo.CourseRegistrationRequests.
   - An toàn khi chạy lại (kiểm tra COL_LENGTH trước khi ALTER TABLE).
   - Giữ nguyên dữ liệu cũ, không xóa hoặc sửa dữ liệu hiện có.
   ===================================================================== */

SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;

    IF COL_LENGTH(N'dbo.CourseRegistrationRequests', N'StudentGender') IS NULL
    BEGIN
        ALTER TABLE dbo.CourseRegistrationRequests
            ADD StudentGender NVARCHAR(20) NULL;
    END

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0
        ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO
