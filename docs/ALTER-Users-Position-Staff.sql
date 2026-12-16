/* =====================================================================
   ROXY ACADEMY - Mở rộng bảng Users cho tính năng Nhân sự & Chức vụ
   Mục đích:
   1. Đảm bảo cột PasswordHash cho phép NULL (nhân sự không có tài khoản).
   2. Thêm cột Position NVARCHAR(30) NULL vào bảng dbo.Users.
   3. Bổ sung 'Staff' vào ràng buộc CK_Users_Role.
   4. Thêm ràng buộc CK_Users_Position cho 5 chức vụ nhân sự.
   5. Backfill Position cho Teacher và BranchManager hiện có (Parent/Student/SuperAdmin để NULL).
   Lưu ý deploy: SAO LƯU DB TRƯỚC KHI CHẠY TRÊN PRODUCTION.
                 LÚC DEPLOY PRODUCTION BẮT BUỘC PHẢI CHẠY SCRIPT NÀY.
   Tính an toàn: Idempotent - Có thể chạy lại nhiều lần không gây lỗi.
   ===================================================================== */

-- 1. Đảm bảo Users.PasswordHash cho phép NULL
IF COLUMNPROPERTY(OBJECT_ID(N'dbo.Users'), N'PasswordHash', N'AllowsNull') = 0
BEGIN
    ALTER TABLE dbo.Users
        ALTER COLUMN PasswordHash NVARCHAR(256) NULL;
    PRINT N'Đã cập nhật cột dbo.Users.PasswordHash cho phép NULL.';
END
GO

-- 2. Thêm cột Position NVARCHAR(30) NULL nếu chưa tồn tại
IF COL_LENGTH(N'dbo.Users', N'Position') IS NULL
BEGIN
    ALTER TABLE dbo.Users
        ADD Position NVARCHAR(30) NULL;
    PRINT N'Đã thêm cột Position NVARCHAR(30) NULL vào bảng dbo.Users.';
END
GO

-- 3. Drop & recreate CK_Users_Role (bổ sung 'Staff')
IF EXISTS (
    SELECT 1 FROM sys.check_constraints
    WHERE name = 'CK_Users_Role' AND parent_object_id = OBJECT_ID(N'dbo.Users')
)
BEGIN
    ALTER TABLE dbo.Users
        DROP CONSTRAINT CK_Users_Role;
    PRINT N'Đã xóa ràng buộc CK_Users_Role cũ trên bảng dbo.Users.';
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.check_constraints
    WHERE name = 'CK_Users_Role' AND parent_object_id = OBJECT_ID(N'dbo.Users')
)
BEGIN
    ALTER TABLE dbo.Users
        ADD CONSTRAINT CK_Users_Role CHECK (
            Role IN ('SuperAdmin','BranchManager','Teacher','Parent','Student','Staff')
        );
    PRINT N'Đã thêm ràng buộc CK_Users_Role mới (bao gồm ''Staff'') trên bảng dbo.Users.';
END
GO

-- 4. Drop & recreate CK_Users_Position
IF EXISTS (
    SELECT 1 FROM sys.check_constraints
    WHERE name = 'CK_Users_Position' AND parent_object_id = OBJECT_ID(N'dbo.Users')
)
BEGIN
    ALTER TABLE dbo.Users
        DROP CONSTRAINT CK_Users_Position;
    PRINT N'Đã xóa ràng buộc CK_Users_Position cũ trên bảng dbo.Users.';
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.check_constraints
    WHERE name = 'CK_Users_Position' AND parent_object_id = OBJECT_ID(N'dbo.Users')
)
BEGIN
    ALTER TABLE dbo.Users
        ADD CONSTRAINT CK_Users_Position CHECK (
            Position IS NULL OR Position IN ('Teacher','BranchManager','Staff','CivilServant','Accountant')
        );
    PRINT N'Đã thêm ràng buộc CK_Users_Position trên bảng dbo.Users.';
END
GO

-- 5. Backfill idempotent cho dữ liệu nhân sự hiện có (Parent / Student / SuperAdmin giữ NULL)
UPDATE dbo.Users
SET Position = N'Teacher'
WHERE Role = 'Teacher' AND Position IS NULL;

UPDATE dbo.Users
SET Position = N'BranchManager'
WHERE Role = 'BranchManager' AND Position IS NULL;

PRINT N'Đã backfill Position cho Teacher và BranchManager hiện có.';
GO
