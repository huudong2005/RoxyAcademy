/* =====================================================================
   ROXY ACADEMY - Migration thủ công: Linh hoạt học phí khóa học, đơn vị thời lượng và hình thức lớp
   LƯU Ý QUAN TRỌNG: Chạy file SQL này TRƯỚC khi deploy API mới.
   - Bỏ ràng buộc CHECK kiểm tra hình thức lớp cũ trên dbo.Classes (CK_Classes_Type hoặc CHECK trên ClassType)
     và đảm bảo cột Classes.ClassType có kiểu NVARCHAR(100) NOT NULL.
   - Thêm cột Courses.DurationUnit NVARCHAR(50) NULL (kiểm tra COL_LENGTH trước khi thêm).
   - Cho phép cột Courses.DefaultFee nhận NULL nếu đang NOT NULL, bỏ CHECK cũ nếu chặn NULL,
     và áp dụng CHECK (DefaultFee IS NULL OR DefaultFee > 0) với WITH NOCHECK.
   - Toàn bộ script bọc transaction, an toàn khi chạy lại (idempotent), giữ nguyên dữ liệu cũ.
   ===================================================================== */

SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;

    -- 1. Bỏ CHECK constraint cũ trên Classes.ClassType (tra cứu động + theo tên chuẩn CK_Classes_Type)
    DECLARE @dropClassCheckSql NVARCHAR(MAX) = N'';

    SELECT @dropClassCheckSql = @dropClassCheckSql
        + N'ALTER TABLE dbo.Classes DROP CONSTRAINT ' + QUOTENAME(cc.name) + N';' + CHAR(13) + CHAR(10)
    FROM sys.check_constraints AS cc
    WHERE cc.parent_object_id = OBJECT_ID(N'dbo.Classes')
      AND (
          cc.name = N'CK_Classes_Type'
          OR cc.definition LIKE N'%ClassType%'
      );

    IF LEN(@dropClassCheckSql) > 0
    BEGIN
        EXEC sp_executesql @dropClassCheckSql;
    END

    -- Đảm bảo Classes.ClassType cho phép tối đa 100 ký tự Unicode (NVARCHAR(100) NOT NULL)
    IF EXISTS (
        SELECT 1
        FROM sys.columns AS c
        INNER JOIN sys.types AS t ON c.user_type_id = t.user_type_id
        WHERE c.object_id = OBJECT_ID(N'dbo.Classes')
          AND c.name = N'ClassType'
          AND (t.name <> N'nvarchar' OR c.max_length < 200 OR c.is_nullable = 1)
    )
    BEGIN
        ALTER TABLE dbo.Classes
            ALTER COLUMN ClassType NVARCHAR(100) NOT NULL;
    END

    -- 2. Thêm cột DurationUnit NVARCHAR(50) NULL vào bảng Courses nếu chưa có
    IF COL_LENGTH(N'dbo.Courses', N'DurationUnit') IS NULL
    BEGIN
        ALTER TABLE dbo.Courses
            ADD DurationUnit NVARCHAR(50) NULL;
    END

    -- 3. Bỏ CHECK constraint cũ trên Courses.DefaultFee (nếu có), cho phép NULL, và thêm CHECK > 0 khi khác NULL
    DECLARE @dropCourseCheckSql NVARCHAR(MAX) = N'';

    SELECT @dropCourseCheckSql = @dropCourseCheckSql
        + N'ALTER TABLE dbo.Courses DROP CONSTRAINT ' + QUOTENAME(cc.name) + N';' + CHAR(13) + CHAR(10)
    FROM sys.check_constraints AS cc
    WHERE cc.parent_object_id = OBJECT_ID(N'dbo.Courses')
      AND (
          cc.name = N'CK_Courses_DefaultFee'
          OR cc.definition LIKE N'%DefaultFee%'
      );

    IF LEN(@dropCourseCheckSql) > 0
    BEGIN
        EXEC sp_executesql @dropCourseCheckSql;
    END

    IF EXISTS (
        SELECT 1
        FROM sys.columns AS c
        WHERE c.object_id = OBJECT_ID(N'dbo.Courses')
          AND c.name = N'DefaultFee'
          AND c.is_nullable = 0
    )
    BEGIN
        ALTER TABLE dbo.Courses
            ALTER COLUMN DefaultFee DECIMAL(18,0) NULL;
    END

    ALTER TABLE dbo.Courses WITH NOCHECK
        ADD CONSTRAINT CK_Courses_DefaultFee
        CHECK (DefaultFee IS NULL OR DefaultFee > 0);

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0
        ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO
