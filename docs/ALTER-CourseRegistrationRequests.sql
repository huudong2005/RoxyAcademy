/* =====================================================================
   ROXY ACADEMY - Tính năng Đăng ký khóa học (CourseRegistrationRequests)
   Mục đích:
   1. Tạo bảng CourseRegistrationRequests để lưu yêu cầu đăng ký khóa học
      do phụ huynh gửi từ app/web.
   2. Bổ sung giá trị 'CourseRegistration' vào ràng buộc CK_Notif_Type
      trên bảng Notifications (giữ nguyên đủ 11 loại hiện có).
   Lưu ý deploy: LÚC DEPLOY PRODUCTION BẮT BUỘC PHẢI CHẠY SCRIPT NÀY.
   Tính an toàn: Idempotent - Có thể chạy lại nhiều lần không gây lỗi.
   ===================================================================== */

-- 1. Tạo bảng CourseRegistrationRequests nếu chưa tồn tại
IF OBJECT_ID(N'dbo.CourseRegistrationRequests', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.CourseRegistrationRequests (
        Id           INT IDENTITY(1,1) CONSTRAINT PK_CourseRegistrationRequests PRIMARY KEY,
        ParentUserId INT            NOT NULL,
        ParentName   NVARCHAR(150)  NOT NULL,
        ParentPhone  NVARCHAR(20)   NOT NULL,
        StudentName  NVARCHAR(150)  NOT NULL,
        StudentDob   DATE           NULL,
        CourseId     INT            NOT NULL,
        BranchId     INT            NOT NULL,
        Note         NVARCHAR(1000) NULL,
        Status       NVARCHAR(20)   NOT NULL CONSTRAINT DF_CourseRegistrationRequests_Status DEFAULT 'New',
        CreatedAt    DATETIME2(0)   NOT NULL CONSTRAINT DF_CourseRegistrationRequests_CreatedAt DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_CourseRegistrationRequests_ParentUser FOREIGN KEY (ParentUserId) REFERENCES dbo.Users(Id),
        CONSTRAINT FK_CourseRegistrationRequests_Courses    FOREIGN KEY (CourseId)     REFERENCES dbo.Courses(Id),
        CONSTRAINT FK_CourseRegistrationRequests_Branches   FOREIGN KEY (BranchId)     REFERENCES dbo.Branches(Id),
        CONSTRAINT CK_CourseRegistrationRequests_Status     CHECK (Status IN ('New','Contacted','Registered'))
    );
    PRINT N'Đã tạo bảng CourseRegistrationRequests.';
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = 'IX_CourseRegistrationRequests_Branch_Created'
      AND object_id = OBJECT_ID(N'dbo.CourseRegistrationRequests')
)
BEGIN
    CREATE INDEX IX_CourseRegistrationRequests_Branch_Created
        ON dbo.CourseRegistrationRequests(BranchId, CreatedAt DESC);
    PRINT N'Đã tạo index IX_CourseRegistrationRequests_Branch_Created.';
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = 'IX_CourseRegistrationRequests_ParentUserId'
      AND object_id = OBJECT_ID(N'dbo.CourseRegistrationRequests')
)
BEGIN
    CREATE INDEX IX_CourseRegistrationRequests_ParentUserId
        ON dbo.CourseRegistrationRequests(ParentUserId);
    PRINT N'Đã tạo index IX_CourseRegistrationRequests_ParentUserId.';
END
GO

-- 2. Xóa ràng buộc CK_Notif_Type cũ trên bảng Notifications nếu tồn tại
IF EXISTS (
    SELECT 1 FROM sys.check_constraints
    WHERE name = 'CK_Notif_Type' AND parent_object_id = OBJECT_ID(N'dbo.Notifications')
)
BEGIN
    ALTER TABLE dbo.Notifications
        DROP CONSTRAINT CK_Notif_Type;
    PRINT N'Đã xóa ràng buộc CK_Notif_Type cũ trên bảng Notifications.';
END
GO

-- 3. Tạo lại ràng buộc CK_Notif_Type với đủ 12 loại (giữ nguyên 11 loại cũ + bổ sung 'CourseRegistration')
IF NOT EXISTS (
    SELECT 1 FROM sys.check_constraints
    WHERE name = 'CK_Notif_Type' AND parent_object_id = OBJECT_ID(N'dbo.Notifications')
)
BEGIN
    ALTER TABLE dbo.Notifications
        ADD CONSTRAINT CK_Notif_Type CHECK (
            Type IN ('Newsfeed','Attendance','Tuition','Payment','Leave','Grade','Homework','Message','Schedule','Evaluation','System','CourseRegistration')
        );
    PRINT N'Đã thêm ràng buộc CK_Notif_Type mới (bao gồm ''CourseRegistration'') trên bảng Notifications.';
END
GO
