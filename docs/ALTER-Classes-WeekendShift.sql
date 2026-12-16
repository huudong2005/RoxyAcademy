/* =====================================================================
   ROXY ACADEMY - Bổ sung cột WeekendShift cho bảng Classes
   Mục đích: Tách riêng ca học ngày thường (ScheduleShift: T2-T6) và
             ca học cuối tuần (WeekendShift: T7-CN) cho các lớp học lẫn
             ngày thường và cuối tuần. Không thay đổi dữ liệu các lớp cũ.
   Lưu ý deploy: LÚC DEPLOY PRODUCTION BẮT BUỘC PHẢI CHẠY SCRIPT NÀY.
   Tính an toàn: Idempotent - Có thể chạy lại nhiều lần không gây lỗi.
   ===================================================================== */

IF COL_LENGTH(N'dbo.Classes', N'WeekendShift') IS NULL
BEGIN
    ALTER TABLE dbo.Classes
        ADD WeekendShift NVARCHAR(10) NULL;
    PRINT N'Đã thêm cột WeekendShift NVARCHAR(10) NULL vào bảng dbo.Classes.';
END
GO
