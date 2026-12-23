/* =====================================================================
   ROXY ACADEMY - Migration thủ công: Cho phép Classes.TeacherId NULL
   LƯU Ý QUAN TRỌNG: Chạy file SQL này TRƯỚC khi deploy API mới.
   - Đổi cột Classes.TeacherId từ INT NOT NULL sang INT NULL.
   - Giữ nguyên khóa ngoại FK_Classes_Teacher tới Users(Id, Role) và index IX_Classes_TeacherId.
   - Giữ nguyên dữ liệu cũ, không xóa hoặc sửa dữ liệu hiện có.
   ===================================================================== */

SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;

    IF EXISTS (
        SELECT 1
        FROM sys.indexes
        WHERE name = N'IX_Classes_TeacherId'
          AND object_id = OBJECT_ID(N'dbo.Classes')
    )
    BEGIN
        DROP INDEX IX_Classes_TeacherId ON dbo.Classes;
    END

    IF EXISTS (
        SELECT 1
        FROM sys.foreign_keys
        WHERE name = N'FK_Classes_Teacher'
          AND parent_object_id = OBJECT_ID(N'dbo.Classes')
    )
    BEGIN
        ALTER TABLE dbo.Classes DROP CONSTRAINT FK_Classes_Teacher;
    END

    ALTER TABLE dbo.Classes ALTER COLUMN TeacherId INT NULL;

    ALTER TABLE dbo.Classes
        ADD CONSTRAINT FK_Classes_Teacher
        FOREIGN KEY (TeacherId, TeacherRole) REFERENCES dbo.Users(Id, Role);

    CREATE INDEX IX_Classes_TeacherId ON dbo.Classes(TeacherId);

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0
        ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO
