/* =====================================================================
   ROXY ACADEMY - Tạo bảng danh mục khối (Blocks) & seed dữ liệu mặc định
   LƯU Ý QUAN TRỌNG: Chạy file SQL này TRƯỚC khi deploy API mới.
   - Tạo bảng dbo.Blocks (Code, Name, SortOrder, IsActive, CreatedAt, UpdatedAt)
     đồng bộ quy ước PascalCase/MSSQL của RoxyAppDB.sql.
   - Seed 5 khối mặc định (A..E) nếu chưa tồn tại; KHÔNG ghi đè tên/trạng thái
     nếu khối đã tồn tại trong DB.
   - Gỡ bỏ CHECK constraint cứng A..E cũ (CK_Courses_BlockCode, CK_Classes_BlockCode)
     nếu có để hỗ trợ thêm khối mới động từ bảng dbo.Blocks, giữ nguyên dữ liệu
     BlockCode đang gán trên Courses và Classes.
   - Toàn bộ script bọc transaction, idempotent (chạy lại nhiều lần an toàn).
   ===================================================================== */

SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;

    -- 1. Tạo bảng dbo.Blocks nếu chưa có
    IF OBJECT_ID(N'dbo.Blocks', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.Blocks (
            Id        INT IDENTITY(1,1) CONSTRAINT PK_Blocks PRIMARY KEY,
            Code      NVARCHAR(10)  NOT NULL,
            Name      NVARCHAR(100) NOT NULL,
            SortOrder INT           NOT NULL CONSTRAINT DF_Blocks_SortOrder DEFAULT 0,
            IsActive  BIT           NOT NULL CONSTRAINT DF_Blocks_IsActive DEFAULT 1,
            CreatedAt DATETIME2(0)  NOT NULL CONSTRAINT DF_Blocks_CreatedAt DEFAULT SYSUTCDATETIME(),
            UpdatedAt DATETIME2(0)  NULL
        );
    END

    -- Unique index cho Code nếu chưa có
    IF NOT EXISTS (
        SELECT 1
        FROM sys.indexes
        WHERE object_id = OBJECT_ID(N'dbo.Blocks')
          AND name = N'UX_Blocks_Code'
    )
    BEGIN
        CREATE UNIQUE INDEX UX_Blocks_Code ON dbo.Blocks(Code);
    END

    -- 2. Seed 5 khối mặc định (chỉ thêm nếu Code chưa tồn tại, không ghi đè dữ liệu đã sửa)
    INSERT INTO dbo.Blocks (Code, Name, SortOrder, IsActive)
    SELECT v.Code, v.Name, v.SortOrder, v.IsActive
    FROM (VALUES
        (N'A', N'Học tập',     1, CAST(1 AS BIT)),
        (N'B', N'Nền tảng',    2, CAST(1 AS BIT)),
        (N'C', N'Năng khiếu',  3, CAST(1 AS BIT)),
        (N'D', N'Học thử',     4, CAST(1 AS BIT)),
        (N'E', N'GD đặc biệt', 5, CAST(1 AS BIT))
    ) AS v(Code, Name, SortOrder, IsActive)
    WHERE NOT EXISTS (
        SELECT 1
        FROM dbo.Blocks AS b
        WHERE b.Code = v.Code
    );

    -- 3. Gỡ bỏ CHECK constraint cứng A..E cũ trên Courses & Classes nếu còn tồn tại
    --    để cho phép gán các mã khối mới tạo từ bảng dbo.Blocks
    IF EXISTS (
        SELECT 1
        FROM sys.check_constraints AS cc
        WHERE cc.parent_object_id = OBJECT_ID(N'dbo.Courses')
          AND cc.name = N'CK_Courses_BlockCode'
    )
    BEGIN
        ALTER TABLE dbo.Courses DROP CONSTRAINT CK_Courses_BlockCode;
    END

    IF EXISTS (
        SELECT 1
        FROM sys.check_constraints AS cc
        WHERE cc.parent_object_id = OBJECT_ID(N'dbo.Classes')
          AND cc.name = N'CK_Classes_BlockCode'
    )
    BEGIN
        ALTER TABLE dbo.Classes DROP CONSTRAINT CK_Classes_BlockCode;
    END

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0
        ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO
