/* =====================================================================
   ROXY ACADEMY - Tạo bảng SessionEvaluations (Đánh giá sao từng buổi)
   Mục đích: Lưu đánh giá sao (1..5) và nhận xét từng buổi học cho học viên.
             Không thay đổi hay xóa bảng MonthlyEvaluations cũ.
   Lưu ý deploy: SAO LƯU DB TRƯỚC KHI CHẠY TRÊN PRODUCTION.
                 LÚC DEPLOY PRODUCTION BẮT BUỘC PHẢI CHẠY SCRIPT NÀY.
   Tính an toàn: Idempotent - Có thể chạy lại nhiều lần không gây lỗi.
   ===================================================================== */

IF OBJECT_ID(N'dbo.SessionEvaluations', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.SessionEvaluations (
        Id         INT IDENTITY(1,1) CONSTRAINT PK_SessionEvaluations PRIMARY KEY,
        ScheduleId INT            NOT NULL,
        StudentId  INT            NOT NULL,
        Stars      INT            NOT NULL,
        Comment    NVARCHAR(1000) NULL,
        TeacherId  INT            NOT NULL,
        CreatedAt  DATETIME2(0)   NOT NULL CONSTRAINT DF_SessionEvaluations_CreatedAt DEFAULT SYSUTCDATETIME(),
        UpdatedAt  DATETIME2(0)   NOT NULL CONSTRAINT DF_SessionEvaluations_UpdatedAt DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_SessionEvaluations_Schedules FOREIGN KEY (ScheduleId) REFERENCES dbo.Schedules(Id),
        CONSTRAINT FK_SessionEvaluations_Students  FOREIGN KEY (StudentId)  REFERENCES dbo.Students(Id),
        CONSTRAINT FK_SessionEvaluations_Teacher   FOREIGN KEY (TeacherId)  REFERENCES dbo.Users(Id),
        CONSTRAINT UQ_SessionEvaluations_Schedule_Student UNIQUE (ScheduleId, StudentId),
        CONSTRAINT CK_SessionEvaluations_Stars CHECK (Stars >= 1 AND Stars <= 5)
    );
    PRINT N'Đã tạo bảng dbo.SessionEvaluations.';
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = 'IX_SessionEvaluations_StudentId'
      AND object_id = OBJECT_ID(N'dbo.SessionEvaluations')
)
BEGIN
    CREATE INDEX IX_SessionEvaluations_StudentId
        ON dbo.SessionEvaluations(StudentId);
    PRINT N'Đã tạo index IX_SessionEvaluations_StudentId.';
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = 'IX_SessionEvaluations_ScheduleId'
      AND object_id = OBJECT_ID(N'dbo.SessionEvaluations')
)
BEGIN
    CREATE INDEX IX_SessionEvaluations_ScheduleId
        ON dbo.SessionEvaluations(ScheduleId);
    PRINT N'Đã tạo index IX_SessionEvaluations_ScheduleId.';
END
GO
