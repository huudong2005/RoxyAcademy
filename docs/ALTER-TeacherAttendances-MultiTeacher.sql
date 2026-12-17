/* =====================================================================
   ROXY ACADEMY - Điểm danh giáo viên nhiều vai trò (Giáo viên chính + Phụ giảng + Dạy thay)
   Mục đích:
     1. Bổ sung cột AssistantTeacherId (nullable, FK -> Users) vào bảng Classes
        và kiểm tra AssistantTeacherId <> TeacherId.
     2. Chuyển bảng TeacherAttendances từ 1 dòng/buổi (UQ ScheduleId) sang
        nhiều dòng/buổi (UQ ScheduleId, TeacherId) và bổ sung cột RoleInSession
        ('Main', 'Assistant', 'Substitute').
     3. Bảo toàn dữ liệu cũ, backfill RoleInSession và tách dòng dạy thay
        từ các bản ghi cũ có Status = 'AbsentSubstitute' nếu chưa có dòng riêng.
   Lưu ý deploy:
     - SAO LƯU DB TRƯỚC KHI CHẠY TRÊN PRODUCTION.
     - LÚC DEPLOY PRODUCTION BẮT BUỘC PHẢI CHẠY SCRIPT NÀY.
   Tính an toàn: Idempotent - Có thể chạy lại nhiều lần không gây lỗi.
   ===================================================================== */

SET XACT_ABORT ON;
GO

/* =====================================================================
   PHẦN 1: BẢNG dbo.Classes — THÊM AssistantTeacherId
   ===================================================================== */
IF COL_LENGTH(N'dbo.Classes', N'AssistantTeacherId') IS NULL
BEGIN
    ALTER TABLE dbo.Classes
        ADD AssistantTeacherId INT NULL;
    PRINT N'Đã thêm cột AssistantTeacherId INT NULL vào bảng dbo.Classes.';
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.foreign_keys
    WHERE name = N'FK_Classes_AssistantTeacher'
      AND parent_object_id = OBJECT_ID(N'dbo.Classes')
)
BEGIN
    ALTER TABLE dbo.Classes
        ADD CONSTRAINT FK_Classes_AssistantTeacher
        FOREIGN KEY (AssistantTeacherId) REFERENCES dbo.Users(Id);
    PRINT N'Đã thêm khóa ngoại FK_Classes_AssistantTeacher.';
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.check_constraints
    WHERE name = N'CK_Classes_AssistantDiffTeacher'
      AND parent_object_id = OBJECT_ID(N'dbo.Classes')
)
BEGIN
    ALTER TABLE dbo.Classes
        ADD CONSTRAINT CK_Classes_AssistantDiffTeacher
        CHECK (AssistantTeacherId IS NULL OR AssistantTeacherId <> TeacherId);
    PRINT N'Đã thêm ràng buộc CK_Classes_AssistantDiffTeacher.';
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = N'IX_Classes_AssistantTeacherId'
      AND object_id = OBJECT_ID(N'dbo.Classes')
)
BEGIN
    CREATE INDEX IX_Classes_AssistantTeacherId
        ON dbo.Classes(AssistantTeacherId)
        WHERE AssistantTeacherId IS NOT NULL;
    PRINT N'Đã tạo index IX_Classes_AssistantTeacherId.';
END
GO

/* =====================================================================
   PHẦN 2: BẢNG dbo.TeacherAttendances — ĐỔI UNIQUE & THÊM RoleInSession
   ===================================================================== */

-- 2.1. Gỡ unique constraint cũ UQ_TeacherAttendances_ScheduleId (1 dòng / buổi)
IF EXISTS (
    SELECT 1 FROM sys.key_constraints
    WHERE name = N'UQ_TeacherAttendances_ScheduleId'
      AND parent_object_id = OBJECT_ID(N'dbo.TeacherAttendances')
)
BEGIN
    ALTER TABLE dbo.TeacherAttendances
        DROP CONSTRAINT UQ_TeacherAttendances_ScheduleId;
    PRINT N'Đã gỡ unique constraint UQ_TeacherAttendances_ScheduleId.';
END
GO

-- Phòng trường hợp môi trường cũ tạo unique index thay vì unique constraint
IF EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = N'UQ_TeacherAttendances_ScheduleId'
      AND object_id = OBJECT_ID(N'dbo.TeacherAttendances')
      AND is_unique_constraint = 0
)
BEGIN
    DROP INDEX UQ_TeacherAttendances_ScheduleId ON dbo.TeacherAttendances;
    PRINT N'Đã gỡ unique index UQ_TeacherAttendances_ScheduleId.';
END
GO

-- 2.2. Thêm cột RoleInSession (tạm NULL để backfill dữ liệu cũ)
IF COL_LENGTH(N'dbo.TeacherAttendances', N'RoleInSession') IS NULL
BEGIN
    ALTER TABLE dbo.TeacherAttendances
        ADD RoleInSession NVARCHAR(20) NULL;
    PRINT N'Đã thêm cột RoleInSession NVARCHAR(20) NULL vào bảng dbo.TeacherAttendances.';
END
GO

-- 2.3. Backfill RoleInSession cho toàn bộ dữ liệu cũ chưa có giá trị
UPDATE ta
SET ta.RoleInSession = CASE
    WHEN ta.TeacherId = c.TeacherId THEN N'Main'
    WHEN c.AssistantTeacherId IS NOT NULL AND ta.TeacherId = c.AssistantTeacherId THEN N'Assistant'
    ELSE N'Substitute'
END
FROM dbo.TeacherAttendances ta
INNER JOIN dbo.Schedules s ON s.Id = ta.ScheduleId
INNER JOIN dbo.Classes c ON c.Id = s.ClassId
WHERE ta.RoleInSession IS NULL;
GO

-- 2.4. Bảo toàn công dạy thay cho dữ liệu cũ có Status = 'AbsentSubstitute' và SubstituteTeacherId IS NOT NULL
--      Tạo thêm dòng riêng cho giáo viên dạy thay (Status = 'Present', RoleInSession = 'Substitute')
--      nếu chưa tồn tại cặp (ScheduleId, SubstituteTeacherId).
INSERT INTO dbo.TeacherAttendances (
    ScheduleId,
    TeacherId,
    SubstituteTeacherId,
    Status,
    RoleInSession,
    MarkedBy,
    MarkedAt,
    Note
)
SELECT
    ta.ScheduleId,
    ta.SubstituteTeacherId,
    NULL,
    N'Present',
    N'Substitute',
    ta.MarkedBy,
    ta.MarkedAt,
    ta.Note
FROM dbo.TeacherAttendances ta
WHERE ta.Status = N'AbsentSubstitute'
  AND ta.SubstituteTeacherId IS NOT NULL
  AND ta.SubstituteTeacherId <> ta.TeacherId
  AND NOT EXISTS (
      SELECT 1
      FROM dbo.TeacherAttendances existing
      WHERE existing.ScheduleId = ta.ScheduleId
        AND existing.TeacherId = ta.SubstituteTeacherId
  );
GO

-- 2.5. Đặt RoleInSession NOT NULL + Default 'Main' + Check Constraint
IF EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID(N'dbo.TeacherAttendances')
      AND name = N'RoleInSession'
      AND is_nullable = 1
)
BEGIN
    UPDATE dbo.TeacherAttendances
    SET RoleInSession = N'Main'
    WHERE RoleInSession IS NULL;

    ALTER TABLE dbo.TeacherAttendances
        ALTER COLUMN RoleInSession NVARCHAR(20) NOT NULL;
    PRINT N'Đã chuyển cột RoleInSession sang NOT NULL.';
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.default_constraints dc
    INNER JOIN sys.columns c
        ON dc.parent_object_id = c.object_id AND dc.parent_column_id = c.column_id
    WHERE dc.parent_object_id = OBJECT_ID(N'dbo.TeacherAttendances')
      AND c.name = N'RoleInSession'
)
BEGIN
    ALTER TABLE dbo.TeacherAttendances
        ADD CONSTRAINT DF_TeacherAttendances_RoleInSession DEFAULT (N'Main') FOR RoleInSession;
    PRINT N'Đã thêm default DF_TeacherAttendances_RoleInSession.';
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.check_constraints
    WHERE name = N'CK_TeacherAttendances_RoleInSession'
      AND parent_object_id = OBJECT_ID(N'dbo.TeacherAttendances')
)
BEGIN
    ALTER TABLE dbo.TeacherAttendances
        ADD CONSTRAINT CK_TeacherAttendances_RoleInSession
        CHECK (RoleInSession IN (N'Main', N'Assistant', N'Substitute'));
    PRINT N'Đã thêm ràng buộc CK_TeacherAttendances_RoleInSession.';
END
GO

-- 2.6. Thêm unique constraint mới theo (ScheduleId, TeacherId)
IF NOT EXISTS (
    SELECT 1 FROM sys.key_constraints
    WHERE name = N'UQ_TeacherAttendances_ScheduleId_TeacherId'
      AND parent_object_id = OBJECT_ID(N'dbo.TeacherAttendances')
)
BEGIN
    ALTER TABLE dbo.TeacherAttendances
        ADD CONSTRAINT UQ_TeacherAttendances_ScheduleId_TeacherId
        UNIQUE (ScheduleId, TeacherId);
    PRINT N'Đã thêm unique constraint UQ_TeacherAttendances_ScheduleId_TeacherId.';
END
GO
