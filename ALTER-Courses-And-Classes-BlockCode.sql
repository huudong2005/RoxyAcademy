/* =====================================================================
   ROXY ACADEMY - Migration thủ công: Thêm nhãn khối (BlockCode) A-E cho Courses và Classes
   LƯU Ý QUAN TRỌNG: Chạy file SQL này TRƯỚC khi deploy API mới.
   - Thêm cột BlockCode NVARCHAR(10) NULL vào bảng dbo.Courses và dbo.Classes.
   - Thêm CHECK constraint chỉ cho phép NULL hoặc giá trị trong ('A','B','C','D','E')
     (A: Học tập, B: Kỹ năng nền tảng, C: Năng khiếu, D: Học thử,
      E: Kỹ năng sống và giáo dục đặc biệt).
   - Toàn bộ script bọc transaction, an toàn khi chạy lại (idempotent),
     giữ nguyên dữ liệu cũ (WITH NOCHECK).
   ===================================================================== */

SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;

    -- 1. Bảng dbo.Courses: thêm cột BlockCode nếu chưa có
    IF COL_LENGTH(N'dbo.Courses', N'BlockCode') IS NULL
    BEGIN
        ALTER TABLE dbo.Courses
            ADD BlockCode NVARCHAR(10) NULL;
    END

    -- Thêm CHECK constraint cho dbo.Courses.BlockCode nếu chưa có
    IF NOT EXISTS (
        SELECT 1
        FROM sys.check_constraints AS cc
        WHERE cc.parent_object_id = OBJECT_ID(N'dbo.Courses')
          AND cc.name = N'CK_Courses_BlockCode'
    )
    BEGIN
        EXEC sys.sp_executesql N'
            ALTER TABLE dbo.Courses WITH NOCHECK
                ADD CONSTRAINT CK_Courses_BlockCode
                CHECK (BlockCode IS NULL OR BlockCode IN (N''A'', N''B'', N''C'', N''D'', N''E''));';
    END

    -- 2. Bảng dbo.Classes: thêm cột BlockCode nếu chưa có
    IF COL_LENGTH(N'dbo.Classes', N'BlockCode') IS NULL
    BEGIN
        ALTER TABLE dbo.Classes
            ADD BlockCode NVARCHAR(10) NULL;
    END

    -- Thêm CHECK constraint cho dbo.Classes.BlockCode nếu chưa có
    IF NOT EXISTS (
        SELECT 1
        FROM sys.check_constraints AS cc
        WHERE cc.parent_object_id = OBJECT_ID(N'dbo.Classes')
          AND cc.name = N'CK_Classes_BlockCode'
    )
    BEGIN
        EXEC sys.sp_executesql N'
            ALTER TABLE dbo.Classes WITH NOCHECK
                ADD CONSTRAINT CK_Classes_BlockCode
                CHECK (BlockCode IS NULL OR BlockCode IN (N''A'', N''B'', N''C'', N''D'', N''E''));';
    END

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0
        ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO
