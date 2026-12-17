/* =====================================================================
   ROXY ACADEMY - Bổ sung cột ImageUrl, Introduction, Content cho bảng Courses
   Mục đích: Cho phép khóa học có ảnh đại diện, giới thiệu ngắn và nội dung
             chi tiết để hiển thị trên Web Admin và Zalo Mini App (Phụ huynh).
             Tất cả 3 cột đều cho phép NULL, không ảnh hưởng dữ liệu cũ.
   Lưu ý deploy: LÚC DEPLOY PRODUCTION BẮT BUỘC PHẢI CHẠY SCRIPT NÀY.
   Tính an toàn: Idempotent - Có thể chạy lại nhiều lần không gây lỗi.
   ===================================================================== */

IF COL_LENGTH(N'dbo.Courses', N'ImageUrl') IS NULL
BEGIN
    ALTER TABLE dbo.Courses
        ADD ImageUrl NVARCHAR(500) NULL;
    PRINT N'Đã thêm cột ImageUrl NVARCHAR(500) NULL vào bảng dbo.Courses.';
END
GO

IF COL_LENGTH(N'dbo.Courses', N'Introduction') IS NULL
BEGIN
    ALTER TABLE dbo.Courses
        ADD Introduction NVARCHAR(1000) NULL;
    PRINT N'Đã thêm cột Introduction NVARCHAR(1000) NULL vào bảng dbo.Courses.';
END
GO

IF COL_LENGTH(N'dbo.Courses', N'Content') IS NULL
BEGIN
    ALTER TABLE dbo.Courses
        ADD Content NVARCHAR(MAX) NULL;
    PRINT N'Đã thêm cột Content NVARCHAR(MAX) NULL vào bảng dbo.Courses.';
END
GO
