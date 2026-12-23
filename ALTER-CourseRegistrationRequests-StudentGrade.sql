/* =====================================================================
   ROXY ACADEMY - Migration thủ công: Thêm cột khối lớp vào bảng CourseRegistrationRequests
   LƯU Ý QUAN TRỌNG: Chạy file SQL này TRƯỚC khi deploy API mới.
   - Thêm cột nullable StudentGrade (NVARCHAR(50) NULL) vào bảng dbo.CourseRegistrationRequests.
   - An toàn khi chạy lại (kiểm tra COL_LENGTH trước khi ALTER TABLE).
   - Giữ nguyên dữ liệu cũ, không xóa hoặc sửa dữ liệu hiện có.
   ===================================================================== */

SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;

    IF COL_LENGTH(N'dbo.CourseRegistrationRequests', N'StudentGrade') IS NULL
    BEGIN
        ALTER TABLE dbo.CourseRegistrationRequests
            ADD StudentGrade NVARCHAR(50) NULL;
    END

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0
        ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO
