/* ============================================================================
   MIGRATION: Nâng cấp khoản thu (Tuitions) & Hạn đóng học phí theo cơ sở (Branches)
   - Bảng dbo.Tuitions:
       + FeeType: 'Tuition' | 'Material' | 'Uniform' | 'Other' (mặc định 'Tuition')
       + ActualSessions, StandardSessions, CalculationNote (tính tháng đầu theo buổi)
       + PrepaidGroupId, PrepaidMonths (đóng trước nhiều tháng)
       + Index hỗ trợ lọc FeeType & PrepaidGroupId
   - Bảng dbo.Branches:
       + TuitionDueDay: Ngày hạn đóng học phí hàng tháng (1..31, mặc định 10)
   - Idempotent, bọc SET XACT_ABORT ON + TRANSACTION.
   ============================================================================ */

SET XACT_ABORT ON;
GO

BEGIN TRANSACTION;

-- 1. Bảng dbo.Branches: thêm cột TuitionDueDay (mặc định ngày 10)
IF COL_LENGTH('dbo.Branches', 'TuitionDueDay') IS NULL
BEGIN
    EXEC sp_executesql N'
        ALTER TABLE dbo.Branches
        ADD TuitionDueDay INT NOT NULL
            CONSTRAINT DF_Branches_TuitionDueDay DEFAULT 10;
    ';
END

IF OBJECT_ID('dbo.CK_Branches_TuitionDueDay', 'C') IS NULL
BEGIN
    EXEC sp_executesql N'
        ALTER TABLE dbo.Branches
        ADD CONSTRAINT CK_Branches_TuitionDueDay CHECK (TuitionDueDay BETWEEN 1 AND 31);
    ';
END

-- 2. Bảng dbo.Tuitions: thêm cột FeeType (mặc định 'Tuition')
IF COL_LENGTH('dbo.Tuitions', 'FeeType') IS NULL
BEGIN
    EXEC sp_executesql N'
        ALTER TABLE dbo.Tuitions
        ADD FeeType NVARCHAR(30) NOT NULL
            CONSTRAINT DF_Tuitions_FeeType DEFAULT N''Tuition'';
    ';
END

IF OBJECT_ID('dbo.CK_Tuitions_FeeType', 'C') IS NULL
BEGIN
    EXEC sp_executesql N'
        ALTER TABLE dbo.Tuitions
        ADD CONSTRAINT CK_Tuitions_FeeType
            CHECK (FeeType IN (N''Tuition'', N''Material'', N''Uniform'', N''Other''));
    ';
END

-- 3. Bảng dbo.Tuitions: thêm các cột tính buổi tháng đầu & đóng trước nhiều tháng
IF COL_LENGTH('dbo.Tuitions', 'ActualSessions') IS NULL
BEGIN
    EXEC sp_executesql N'
        ALTER TABLE dbo.Tuitions
        ADD ActualSessions INT NULL;
    ';
END

IF COL_LENGTH('dbo.Tuitions', 'StandardSessions') IS NULL
BEGIN
    EXEC sp_executesql N'
        ALTER TABLE dbo.Tuitions
        ADD StandardSessions INT NULL;
    ';
END

IF COL_LENGTH('dbo.Tuitions', 'CalculationNote') IS NULL
BEGIN
    EXEC sp_executesql N'
        ALTER TABLE dbo.Tuitions
        ADD CalculationNote NVARCHAR(500) NULL;
    ';
END

IF COL_LENGTH('dbo.Tuitions', 'PrepaidGroupId') IS NULL
BEGIN
    EXEC sp_executesql N'
        ALTER TABLE dbo.Tuitions
        ADD PrepaidGroupId UNIQUEIDENTIFIER NULL;
    ';
END

IF COL_LENGTH('dbo.Tuitions', 'PrepaidMonths') IS NULL
BEGIN
    EXEC sp_executesql N'
        ALTER TABLE dbo.Tuitions
        ADD PrepaidMonths INT NULL;
    ';
END

IF OBJECT_ID('dbo.CK_Tuitions_Sessions', 'C') IS NULL
BEGIN
    EXEC sp_executesql N'
        ALTER TABLE dbo.Tuitions
        ADD CONSTRAINT CK_Tuitions_Sessions
            CHECK (
                (ActualSessions IS NULL OR ActualSessions >= 0)
                AND (StandardSessions IS NULL OR StandardSessions > 0)
            );
    ';
END

IF OBJECT_ID('dbo.CK_Tuitions_PrepaidMonths', 'C') IS NULL
BEGIN
    EXEC sp_executesql N'
        ALTER TABLE dbo.Tuitions
        ADD CONSTRAINT CK_Tuitions_PrepaidMonths
            CHECK (PrepaidMonths IS NULL OR PrepaidMonths >= 1);
    ';
END

-- 4. Index hỗ trợ lọc theo FeeType & PrepaidGroupId (không tạo UNIQUE chặn khoản thu phụ cùng tháng)
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = N'IX_Tuitions_Branch_FeeType_Due'
      AND object_id = OBJECT_ID(N'dbo.Tuitions')
)
BEGIN
    EXEC sp_executesql N'
        CREATE INDEX IX_Tuitions_Branch_FeeType_Due
        ON dbo.Tuitions (BranchId, FeeType, DueDate);
    ';
END

IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = N'IX_Tuitions_PrepaidGroupId'
      AND object_id = OBJECT_ID(N'dbo.Tuitions')
)
BEGIN
    EXEC sp_executesql N'
        CREATE INDEX IX_Tuitions_PrepaidGroupId
        ON dbo.Tuitions (PrepaidGroupId)
        WHERE PrepaidGroupId IS NOT NULL;
    ';
END

COMMIT TRANSACTION;
GO
