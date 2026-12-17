/* =====================================================================
   ROXY ACADEMY - Bổ sung cột ContentFileUrl, ContentLink cho bảng CurriculumLessons
   Mục đích: Cho phép bài học giáo trình đính kèm tệp nội dung (ảnh/tài liệu)
             hoặc liên kết ngoài (URL http/https) song song với nội dung văn bản.
             Cả 2 cột đều cho phép NULL, không ảnh hưởng dữ liệu cũ.
   Lưu ý deploy: SAO LƯU DB TRƯỚC KHI CHẠY TRÊN PRODUCTION.
                 LÚC DEPLOY PRODUCTION BẮT BUỘC PHẢI CHẠY SCRIPT NÀY.
   Tính an toàn: Idempotent - Có thể chạy lại nhiều lần không gây lỗi.
   ===================================================================== */

IF COL_LENGTH(N'dbo.CurriculumLessons', N'ContentFileUrl') IS NULL
BEGIN
    ALTER TABLE dbo.CurriculumLessons
        ADD ContentFileUrl NVARCHAR(500) NULL;
    PRINT N'Đã thêm cột ContentFileUrl NVARCHAR(500) NULL vào bảng dbo.CurriculumLessons.';
END
GO

IF COL_LENGTH(N'dbo.CurriculumLessons', N'ContentLink') IS NULL
BEGIN
    ALTER TABLE dbo.CurriculumLessons
        ADD ContentLink NVARCHAR(500) NULL;
    PRINT N'Đã thêm cột ContentLink NVARCHAR(500) NULL vào bảng dbo.CurriculumLessons.';
END
GO
