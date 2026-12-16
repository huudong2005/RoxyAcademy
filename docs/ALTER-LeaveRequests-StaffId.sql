/* =====================================================================
   ROXY ACADEMY - Mở rộng bảng LeaveRequests hỗ trợ Nhân sự (StaffId)
   Mục đích:
   1. Thêm cột StaffId INT NULL + FK_LeaveRequests_Staff -> dbo.Users(Id).
   2. Cập nhật CK_Leave_OneRequester: đúng 1 trong 3 cột StudentId/TeacherId/StaffId có giá trị.
   3. Cập nhật cột tính toán RequesterType (PERSISTED) hỗ trợ 'Student', 'Teacher', 'Staff'.
   4. Thêm index IX_LeaveRequests_StaffId.
   Lưu ý deploy: SAO LƯU DB TRƯỚC KHI CHẠY TRÊN PRODUCTION.
                 LÚC DEPLOY PRODUCTION BẮT BUỘC PHẢI CHẠY SCRIPT NÀY.
   Tính an toàn: Idempotent - Có thể chạy lại nhiều lần không gây lỗi, giữ nguyên mọi đơn cũ.
   ===================================================================== */

-- 1. Thêm cột StaffId INT NULL nếu chưa tồn tại
IF COL_LENGTH(N'dbo.LeaveRequests', N'StaffId') IS NULL
BEGIN
    ALTER TABLE dbo.LeaveRequests
        ADD StaffId INT NULL;
    PRINT N'Đã thêm cột StaffId INT NULL vào bảng dbo.LeaveRequests.';
END
GO

-- 2. Thêm FK_LeaveRequests_Staff nếu chưa tồn tại
IF NOT EXISTS (
    SELECT 1 FROM sys.foreign_keys
    WHERE name = 'FK_LeaveRequests_Staff' AND parent_object_id = OBJECT_ID(N'dbo.LeaveRequests')
)
BEGIN
    ALTER TABLE dbo.LeaveRequests
        ADD CONSTRAINT FK_LeaveRequests_Staff FOREIGN KEY (StaffId) REFERENCES dbo.Users(Id);
    PRINT N'Đã thêm khóa ngoại FK_LeaveRequests_Staff trên bảng dbo.LeaveRequests.';
END
GO

-- 3. Drop & recreate CK_Leave_OneRequester (đúng 1 trong 3: StudentId / TeacherId / StaffId)
IF EXISTS (
    SELECT 1 FROM sys.check_constraints
    WHERE name = 'CK_Leave_OneRequester' AND parent_object_id = OBJECT_ID(N'dbo.LeaveRequests')
)
BEGIN
    ALTER TABLE dbo.LeaveRequests
        DROP CONSTRAINT CK_Leave_OneRequester;
    PRINT N'Đã xóa ràng buộc CK_Leave_OneRequester cũ.';
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.check_constraints
    WHERE name = 'CK_Leave_OneRequester' AND parent_object_id = OBJECT_ID(N'dbo.LeaveRequests')
)
BEGIN
    ALTER TABLE dbo.LeaveRequests
        ADD CONSTRAINT CK_Leave_OneRequester CHECK (
            (CASE WHEN StudentId IS NOT NULL THEN 1 ELSE 0 END
           + CASE WHEN TeacherId IS NOT NULL THEN 1 ELSE 0 END
           + CASE WHEN StaffId   IS NOT NULL THEN 1 ELSE 0 END) = 1
        );
    PRINT N'Đã thêm ràng buộc CK_Leave_OneRequester mới (StudentId / TeacherId / StaffId).';
END
GO

-- 4. Cập nhật cột tính toán RequesterType (PERSISTED) nếu chưa hỗ trợ 'Staff'
IF NOT EXISTS (
    SELECT 1 FROM sys.computed_columns
    WHERE object_id = OBJECT_ID(N'dbo.LeaveRequests')
      AND name = 'RequesterType'
      AND definition LIKE N'%Staff%'
)
BEGIN
    -- Gỡ mọi non-PK index đang phụ thuộc vào cột RequesterType (nếu có)
    DECLARE @dropIdxSql NVARCHAR(MAX) = N'';
    SELECT @dropIdxSql = @dropIdxSql + N'DROP INDEX ' + QUOTENAME(i.name) + N' ON dbo.LeaveRequests;' + CHAR(13)
    FROM sys.indexes i
    INNER JOIN sys.index_columns ic ON i.object_id = ic.object_id AND i.index_id = ic.index_id
    INNER JOIN sys.columns c ON ic.object_id = c.object_id AND ic.column_id = c.column_id
    WHERE i.object_id = OBJECT_ID(N'dbo.LeaveRequests')
      AND c.name = 'RequesterType'
      AND i.is_primary_key = 0
      AND i.is_unique_constraint = 0;

    IF LEN(@dropIdxSql) > 0
        EXEC sp_executesql @dropIdxSql;

    IF COL_LENGTH(N'dbo.LeaveRequests', N'RequesterType') IS NOT NULL
    BEGIN
        ALTER TABLE dbo.LeaveRequests
            DROP COLUMN RequesterType;
    END

    ALTER TABLE dbo.LeaveRequests
        ADD RequesterType AS (
            CASE
                WHEN StudentId IS NOT NULL THEN N'Student'
                WHEN TeacherId IS NOT NULL THEN N'Teacher'
                ELSE N'Staff'
            END
        ) PERSISTED;

    PRINT N'Đã cập nhật cột tính toán RequesterType hỗ trợ Student / Teacher / Staff.';
END
GO

-- 5. Thêm index IX_LeaveRequests_StaffId nếu chưa tồn tại
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = 'IX_LeaveRequests_StaffId'
      AND object_id = OBJECT_ID(N'dbo.LeaveRequests')
)
BEGIN
    CREATE INDEX IX_LeaveRequests_StaffId
        ON dbo.LeaveRequests(StaffId);
    PRINT N'Đã tạo index IX_LeaveRequests_StaffId.';
END
GO
