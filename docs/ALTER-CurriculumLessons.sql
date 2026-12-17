/* =====================================================================
   ROXY ACADEMY - Tạo bảng CurriculumLessons & cập nhật bảng Homeworks
   Mục đích: Lưu giáo trình bài học và bài tập mẫu theo khóa học;
             bổ sung liên kết CurriculumLessonId & ReferenceLink trên Homeworks.
   Lưu ý deploy: SAO LƯU DB TRƯỚC KHI CHẠY TRÊN PRODUCTION.
                 LÚC DEPLOY PRODUCTION BẮT BUỘC PHẢI CHẠY SCRIPT NÀY.
   Tính an toàn: Idempotent - Có thể chạy lại nhiều lần không gây lỗi.
   ===================================================================== */

IF OBJECT_ID(N'dbo.CurriculumLessons', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.CurriculumLessons (
        Id                  INT IDENTITY(1,1) CONSTRAINT PK_CurriculumLessons PRIMARY KEY,
        CourseId            INT            NOT NULL,
        LessonNumber        INT            NOT NULL,
        Title               NVARCHAR(200)  NOT NULL,
        Content             NVARCHAR(MAX)  NULL,
        HomeworkTitle       NVARCHAR(200)  NULL,
        HomeworkDescription NVARCHAR(MAX)  NULL,
        HomeworkFileUrl     NVARCHAR(500)  NULL,
        HomeworkLink        NVARCHAR(500)  NULL,
        IsActive            BIT            NOT NULL CONSTRAINT DF_CurriculumLessons_IsActive DEFAULT 1,
        CreatedAt           DATETIME2      NOT NULL CONSTRAINT DF_CurriculumLessons_CreatedAt DEFAULT GETUTCDATE(),
        UpdatedAt           DATETIME2      NOT NULL CONSTRAINT DF_CurriculumLessons_UpdatedAt DEFAULT GETUTCDATE(),
        CONSTRAINT FK_CurriculumLessons_Courses FOREIGN KEY (CourseId) REFERENCES dbo.Courses(Id),
        CONSTRAINT CK_CurriculumLessons_LessonNumber CHECK (LessonNumber > 0)
    );
    PRINT N'Đã tạo bảng dbo.CurriculumLessons.';
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = 'UX_CurriculumLessons_CourseId_LessonNumber'
      AND object_id = OBJECT_ID(N'dbo.CurriculumLessons')
)
BEGIN
    CREATE UNIQUE INDEX UX_CurriculumLessons_CourseId_LessonNumber
        ON dbo.CurriculumLessons(CourseId, LessonNumber)
        WHERE IsActive = 1;
    PRINT N'Đã tạo filtered unique index UX_CurriculumLessons_CourseId_LessonNumber.';
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = 'IX_CurriculumLessons_CourseId'
      AND object_id = OBJECT_ID(N'dbo.CurriculumLessons')
)
BEGIN
    CREATE INDEX IX_CurriculumLessons_CourseId
        ON dbo.CurriculumLessons(CourseId);
    PRINT N'Đã tạo index IX_CurriculumLessons_CourseId.';
END
GO

IF COL_LENGTH(N'dbo.Homeworks', N'CurriculumLessonId') IS NULL
BEGIN
    ALTER TABLE dbo.Homeworks
        ADD CurriculumLessonId INT NULL;
    PRINT N'Đã thêm cột CurriculumLessonId vào dbo.Homeworks.';
END
GO

IF COL_LENGTH(N'dbo.Homeworks', N'ReferenceLink') IS NULL
BEGIN
    ALTER TABLE dbo.Homeworks
        ADD ReferenceLink NVARCHAR(500) NULL;
    PRINT N'Đã thêm cột ReferenceLink vào dbo.Homeworks.';
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.foreign_keys
    WHERE name = 'FK_Homeworks_CurriculumLessons'
      AND parent_object_id = OBJECT_ID(N'dbo.Homeworks')
)
BEGIN
    ALTER TABLE dbo.Homeworks
        ADD CONSTRAINT FK_Homeworks_CurriculumLessons
            FOREIGN KEY (CurriculumLessonId) REFERENCES dbo.CurriculumLessons(Id);
    PRINT N'Đã tạo khóa ngoại FK_Homeworks_CurriculumLessons.';
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = 'IX_Homeworks_CurriculumLessonId'
      AND object_id = OBJECT_ID(N'dbo.Homeworks')
)
BEGIN
    CREATE INDEX IX_Homeworks_CurriculumLessonId
        ON dbo.Homeworks(CurriculumLessonId)
        WHERE CurriculumLessonId IS NOT NULL;
    PRINT N'Đã tạo index IX_Homeworks_CurriculumLessonId.';
END
GO
