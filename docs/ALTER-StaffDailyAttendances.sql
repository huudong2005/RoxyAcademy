/* =====================================================================
   ROXY ACADEMY - Tạo bảng StaffDailyAttendances (Chấm ngày công nhân sự)
   Mục đích: Lưu chấm ngày công (Đi làm / Nghỉ có phép / Nghỉ không phép)
             cho nhân sự không giảng dạy (Staff, CivilServant, Accountant)
             và Admin chi nhánh (BranchManager). Không ảnh hưởng bảng
             TeacherAttendances của giáo viên.
   Lưu ý deploy: SAO LƯU DB TRƯỚC KHI CHẠY TRÊN PRODUCTION.
                 LÚC DEPLOY PRODUCTION BẮT BUỘC PHẢI CHẠY SCRIPT NÀY.
   Tính an toàn: Idempotent - Có thể chạy lại nhiều lần không gây lỗi.
   ===================================================================== */

IF OBJECT_ID(N'dbo.StaffDailyAttendances', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.StaffDailyAttendances (
        Id        INT IDENTITY(1,1) CONSTRAINT PK_StaffDailyAttendances PRIMARY KEY,
        UserId    INT            NOT NULL,
        WorkDate  DATE           NOT NULL,
        Status    NVARCHAR(30)   NOT NULL,
        Note      NVARCHAR(500)  NULL,
        MarkedBy  INT            NOT NULL,
        CreatedAt DATETIME2(0)   NOT NULL CONSTRAINT DF_StaffDailyAttendances_CreatedAt DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2(0)   NOT NULL CONSTRAINT DF_StaffDailyAttendances_UpdatedAt DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_StaffDailyAttendances_User     FOREIGN KEY (UserId)   REFERENCES dbo.Users(Id),
        CONSTRAINT FK_StaffDailyAttendances_MarkedBy FOREIGN KEY (MarkedBy) REFERENCES dbo.Users(Id),
        CONSTRAINT UQ_StaffDailyAttendances_User_Date UNIQUE (UserId, WorkDate),
        CONSTRAINT CK_StaffDailyAttendances_Status   CHECK (Status IN ('Present','ExcusedAbsent','UnexcusedAbsent'))
    );
    PRINT N'Đã tạo bảng dbo.StaffDailyAttendances.';
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = 'IX_StaffDailyAttendances_WorkDate_UserId'
      AND object_id = OBJECT_ID(N'dbo.StaffDailyAttendances')
)
BEGIN
    CREATE INDEX IX_StaffDailyAttendances_WorkDate_UserId
        ON dbo.StaffDailyAttendances(WorkDate, UserId);
    PRINT N'Đã tạo index IX_StaffDailyAttendances_WorkDate_UserId.';
END
GO
