/* =====================================================================
   ROXY ACADEMY - Quản lý học tập (Zalo Mini App + Web Admin)
   SQL Server 2019+  |  Script tạo schema v1
   Quy ước:
   - PK: INT IDENTITY (BIGINT cho bảng phát sinh nhiều: Attendances, Notifications, Messages)
   - Chuỗi tiếng Việt: NVARCHAR. Tiền VND: DECIMAL(18,0)
   - Enum lưu dạng chuỗi tiếng Anh + CHECK (EF Core: HasConversion<string>())
   - v2: FK ép đúng vai trò (Users.Role) và đúng lớp (StudentClasses) bằng FK tổng hợp; trạng thái thu tiền lấy từ view
   - Mọi FK dùng NO ACTION (xóa mềm bằng IsActive/Status), trừ 2 chỗ CASCADE ghi chú bên dưới
   - Thời gian lưu UTC (SYSUTCDATETIME)
   ===================================================================== */

-- CREATE DATABASE RoxyAcademy COLLATE Vietnamese_100_CI_AS;
-- GO
-- USE RoxyAcademy;
-- GO

/* =====================================================================
   NHÓM 1: QUẢN TRỊ & NGƯỜI DÙNG
   ===================================================================== */

CREATE TABLE Branches (
    Id          INT IDENTITY(1,1) CONSTRAINT PK_Branches PRIMARY KEY,
    BranchName  NVARCHAR(150) NOT NULL,
    Address     NVARCHAR(300) NOT NULL,
    Phone       VARCHAR(20)   NULL,
    IsActive    BIT           NOT NULL CONSTRAINT DF_Branches_IsActive DEFAULT 1,
    CreatedAt   DATETIME2(0)  NOT NULL CONSTRAINT DF_Branches_CreatedAt DEFAULT SYSUTCDATETIME()
);
GO

CREATE TABLE Users (
    Id                 INT IDENTITY(1,1) CONSTRAINT PK_Users PRIMARY KEY,
    PhoneNumber        VARCHAR(15)   NOT NULL,
    PasswordHash       NVARCHAR(256) NULL,            -- Parent/Student đăng nhập qua Zalo thì có thể NULL
    FullName           NVARCHAR(150) NOT NULL,
    Email              VARCHAR(150)  NULL,
    AvatarUrl          NVARCHAR(500) NULL,
    Role               VARCHAR(20)   NOT NULL,
    Position           NVARCHAR(30)  NULL,            -- Chức vụ nhân sự: Teacher, BranchManager, Staff, CivilServant, Accountant (Parent/Student/SuperAdmin = NULL)
    BranchId           INT           NULL,            -- SuperAdmin/Parent = NULL
    ZaloId             VARCHAR(64)   NULL,            -- Zalo User ID (map tài khoản Mini App)
    PreferredLanguage  VARCHAR(5)    NOT NULL CONSTRAINT DF_Users_Lang DEFAULT 'vi',
    IsActive           BIT           NOT NULL CONSTRAINT DF_Users_IsActive DEFAULT 1,
    LastLoginAt        DATETIME2(0)  NULL,
    CreatedAt          DATETIME2(0)  NOT NULL CONSTRAINT DF_Users_CreatedAt DEFAULT SYSUTCDATETIME(),
    UpdatedAt          DATETIME2(0)  NULL,
    CONSTRAINT FK_Users_Branches FOREIGN KEY (BranchId) REFERENCES Branches(Id),
    CONSTRAINT CK_Users_Role CHECK (Role IN ('SuperAdmin','BranchManager','Teacher','Parent','Student','Staff')),
    CONSTRAINT CK_Users_Position CHECK (Position IS NULL OR Position IN ('Teacher','BranchManager','Staff','CivilServant','Accountant')),
    CONSTRAINT CK_Users_Lang CHECK (PreferredLanguage IN ('vi','en')),
    CONSTRAINT CK_Users_ManagerBranch CHECK (Role <> 'BranchManager' OR BranchId IS NOT NULL),
    CONSTRAINT UQ_Users_Id_Role UNIQUE (Id, Role)      -- đích của các FK "đúng vai trò" bên dưới
);
CREATE UNIQUE INDEX UX_Users_PhoneNumber ON Users(PhoneNumber);
CREATE UNIQUE INDEX UX_Users_ZaloId ON Users(ZaloId) WHERE ZaloId IS NOT NULL;
CREATE INDEX IX_Users_BranchId_Role ON Users(BranchId, Role);
GO

CREATE TABLE Students (
    Id         INT IDENTITY(1,1) CONSTRAINT PK_Students PRIMARY KEY,
    FullName   NVARCHAR(150) NOT NULL,
    DOB        DATE          NULL,
    Gender     VARCHAR(10)   NULL,
    ParentId   INT           NOT NULL,                -- Users (Role=Parent)
    UserId     INT           NULL,                    -- Users (Role=Student), cho học viên lớp 6+ tự đăng nhập
    BranchId   INT           NOT NULL,
    School     NVARCHAR(200) NULL,
    Grade      NVARCHAR(50)  NULL,                    -- Lớp/Khối đang học ở trường
    Note       NVARCHAR(1000) NULL,                   -- Ghi chú nội bộ (nhu cầu đặc biệt...). Dữ liệu nhạy cảm, hạn chế quyền xem
    AvatarUrl  NVARCHAR(500) NULL,
    Status     VARCHAR(20)   NOT NULL CONSTRAINT DF_Students_Status DEFAULT 'Active',
    CreatedAt  DATETIME2(0)  NOT NULL CONSTRAINT DF_Students_CreatedAt DEFAULT SYSUTCDATETIME(),
    UpdatedAt  DATETIME2(0)  NULL,
    ParentRole AS CAST('Parent'  AS VARCHAR(20)) PERSISTED,   -- hằng số, chỉ để FK ép đúng vai trò
    UserRole   AS CAST('Student' AS VARCHAR(20)) PERSISTED,
    CONSTRAINT FK_Students_Parent   FOREIGN KEY (ParentId, ParentRole) REFERENCES Users(Id, Role),
    CONSTRAINT FK_Students_User     FOREIGN KEY (UserId, UserRole)     REFERENCES Users(Id, Role),
    CONSTRAINT FK_Students_Branches FOREIGN KEY (BranchId) REFERENCES Branches(Id),
    CONSTRAINT CK_Students_Gender CHECK (Gender IS NULL OR Gender IN ('Male','Female','Other')),
    CONSTRAINT CK_Students_Status CHECK (Status IN ('Active','Paused','Graduated','Dropped'))
);
CREATE INDEX IX_Students_ParentId ON Students(ParentId);
CREATE INDEX IX_Students_BranchId ON Students(BranchId);
CREATE UNIQUE INDEX UX_Students_UserId ON Students(UserId) WHERE UserId IS NOT NULL;
GO

/* =====================================================================
   NHÓM 2: QUẢN LÝ HỌC TẬP
   ===================================================================== */

CREATE TABLE Courses (
    Id            INT IDENTITY(1,1) CONSTRAINT PK_Courses PRIMARY KEY,
    CourseCode    VARCHAR(30)    NULL,
    CourseName    NVARCHAR(200)  NOT NULL,
    CourseNameEn  NVARCHAR(200)  NULL,
    Description   NVARCHAR(MAX)  NULL,
    DescriptionEn NVARCHAR(MAX)  NULL,
    ImageUrl      NVARCHAR(500)  NULL,
    Introduction  NVARCHAR(1000) NULL,
    Content       NVARCHAR(MAX)  NULL,
    TotalSessions INT            NULL,                -- VD: Giáo dục giới tính = 3 buổi, Luyện chữ đẹp = 12 tuần
    DefaultFee    DECIMAL(18,0)  NULL,                -- Học phí gợi ý, lớp có thể ghi đè
    IsActive      BIT            NOT NULL CONSTRAINT DF_Courses_IsActive DEFAULT 1,
    CreatedAt     DATETIME2(0)   NOT NULL CONSTRAINT DF_Courses_CreatedAt DEFAULT SYSUTCDATETIME()
);
CREATE UNIQUE INDEX UX_Courses_CourseCode ON Courses(CourseCode) WHERE CourseCode IS NOT NULL;
GO

-- Giáo trình bài học & bài tập mẫu theo khóa học
CREATE TABLE CurriculumLessons (
    Id                  INT IDENTITY(1,1) CONSTRAINT PK_CurriculumLessons PRIMARY KEY,
    CourseId            INT            NOT NULL,
    LessonNumber        INT            NOT NULL,
    Title               NVARCHAR(200)  NOT NULL,
    Content             NVARCHAR(MAX)  NULL,
    ContentFileUrl      NVARCHAR(500)  NULL,
    ContentLink         NVARCHAR(500)  NULL,
    HomeworkTitle       NVARCHAR(200)  NULL,
    HomeworkDescription NVARCHAR(MAX)  NULL,
    HomeworkFileUrl     NVARCHAR(500)  NULL,
    HomeworkLink        NVARCHAR(500)  NULL,
    IsActive            BIT            NOT NULL CONSTRAINT DF_CurriculumLessons_IsActive DEFAULT 1,
    CreatedAt           DATETIME2      NOT NULL CONSTRAINT DF_CurriculumLessons_CreatedAt DEFAULT GETUTCDATE(),
    UpdatedAt           DATETIME2      NOT NULL CONSTRAINT DF_CurriculumLessons_UpdatedAt DEFAULT GETUTCDATE(),
    CONSTRAINT FK_CurriculumLessons_Courses FOREIGN KEY (CourseId) REFERENCES Courses(Id),
    CONSTRAINT CK_CurriculumLessons_LessonNumber CHECK (LessonNumber > 0)
);
CREATE UNIQUE INDEX UX_CurriculumLessons_CourseId_LessonNumber ON CurriculumLessons(CourseId, LessonNumber) WHERE IsActive = 1;
CREATE INDEX IX_CurriculumLessons_CourseId ON CurriculumLessons(CourseId);
GO

CREATE TABLE Classes (
    Id                     INT IDENTITY(1,1) CONSTRAINT PK_Classes PRIMARY KEY,
    ClassName              NVARCHAR(200) NOT NULL,
    CourseId               INT           NOT NULL,
    TeacherId              INT           NOT NULL,    -- Users (Role=Teacher): giáo viên phụ trách chính
    AssistantTeacherId     INT           NULL,        -- Users (Role=Teacher): phụ giảng (tùy chọn)
    BranchId               INT           NOT NULL,
    ClassType              VARCHAR(10)   NOT NULL CONSTRAINT DF_Classes_Type DEFAULT 'Group',
    MaxStudents            INT           NULL,
    StartDate              DATE          NULL,
    EndDate                DATE          NULL,
    TuitionFee             DECIMAL(18,0) NULL,        -- NULL = dùng Courses.DefaultFee
    IsOpenForRegistration  BIT           NOT NULL CONSTRAINT DF_Classes_OpenReg DEFAULT 0,
    Status                 VARCHAR(20)   NOT NULL CONSTRAINT DF_Classes_Status DEFAULT 'Upcoming',
    ScheduleDays           VARCHAR(20)   NULL,
    ScheduleShift          VARCHAR(10)   NULL,
    WeekendShift           NVARCHAR(10)  NULL,
    Room                   NVARCHAR(50)  NULL,
    Note                   NVARCHAR(500) NULL,
    CreatedAt              DATETIME2(0)  NOT NULL CONSTRAINT DF_Classes_CreatedAt DEFAULT SYSUTCDATETIME(),
    UpdatedAt              DATETIME2(0)  NULL,
    TeacherRole AS CAST('Teacher' AS VARCHAR(20)) PERSISTED,
    CONSTRAINT FK_Classes_Courses  FOREIGN KEY (CourseId)  REFERENCES Courses(Id),
    CONSTRAINT FK_Classes_Teacher  FOREIGN KEY (TeacherId, TeacherRole) REFERENCES Users(Id, Role),
    CONSTRAINT FK_Classes_AssistantTeacher FOREIGN KEY (AssistantTeacherId) REFERENCES Users(Id),
    CONSTRAINT FK_Classes_Branches FOREIGN KEY (BranchId)  REFERENCES Branches(Id),
    CONSTRAINT CK_Classes_AssistantDiffTeacher CHECK (AssistantTeacherId IS NULL OR AssistantTeacherId <> TeacherId),
    CONSTRAINT CK_Classes_Type   CHECK (ClassType IN ('Group','OneToOne')),
    CONSTRAINT CK_Classes_Status CHECK (Status IN ('Upcoming','Ongoing','Finished')),
    CONSTRAINT CK_Classes_Dates  CHECK (EndDate IS NULL OR StartDate IS NULL OR EndDate >= StartDate)
);
CREATE INDEX IX_Classes_BranchId_Status ON Classes(BranchId, Status);
CREATE INDEX IX_Classes_TeacherId ON Classes(TeacherId);
CREATE INDEX IX_Classes_AssistantTeacherId ON Classes(AssistantTeacherId) WHERE AssistantTeacherId IS NOT NULL;
CREATE INDEX IX_Classes_CourseId ON Classes(CourseId);
GO

-- Học viên - Lớp học (đồng thời là "đăng ký lớp": Pending -> trung tâm duyệt -> Active)
CREATE TABLE StudentClasses (
    Id           INT IDENTITY(1,1) CONSTRAINT PK_StudentClasses PRIMARY KEY,
    StudentId    INT           NOT NULL,
    ClassId      INT           NOT NULL,
    Status       VARCHAR(20)   NOT NULL CONSTRAINT DF_StudentClasses_Status DEFAULT 'Pending',
    RegisteredAt DATETIME2(0)  NOT NULL CONSTRAINT DF_StudentClasses_RegAt DEFAULT SYSUTCDATETIME(),
    ApprovedBy   INT           NULL,
    ApprovedAt   DATETIME2(0)  NULL,
    Note         NVARCHAR(500) NULL,
    CONSTRAINT FK_StudentClasses_Students FOREIGN KEY (StudentId)  REFERENCES Students(Id),
    CONSTRAINT FK_StudentClasses_Classes  FOREIGN KEY (ClassId)    REFERENCES Classes(Id),
    CONSTRAINT FK_StudentClasses_Approver FOREIGN KEY (ApprovedBy) REFERENCES Users(Id),
    CONSTRAINT UQ_StudentClasses UNIQUE (StudentId, ClassId),
    CONSTRAINT CK_StudentClasses_Status CHECK (Status IN ('Pending','Active','Rejected','Dropped','Completed'))
);
CREATE INDEX IX_StudentClasses_ClassId ON StudentClasses(ClassId, Status);
GO

CREATE TABLE Schedules (
    Id                  INT IDENTITY(1,1) CONSTRAINT PK_Schedules PRIMARY KEY,
    ClassId             INT           NOT NULL,
    StudyDate           DATE          NOT NULL,
    StartTime           TIME(0)       NOT NULL,
    EndTime             TIME(0)       NOT NULL,
    Room                NVARCHAR(50)  NULL,
    SubstituteTeacherId INT           NULL,           -- Dạy thay (NULL = giáo viên chính)
    Status              VARCHAR(20)   NOT NULL CONSTRAINT DF_Schedules_Status DEFAULT 'Scheduled',
    Note                NVARCHAR(500) NULL,
    CreatedAt           DATETIME2(0)  NOT NULL CONSTRAINT DF_Schedules_CreatedAt DEFAULT SYSUTCDATETIME(),
    SubstituteRole AS CAST('Teacher' AS VARCHAR(20)) PERSISTED,
    CONSTRAINT FK_Schedules_Classes    FOREIGN KEY (ClassId) REFERENCES Classes(Id),
    CONSTRAINT FK_Schedules_Substitute FOREIGN KEY (SubstituteTeacherId, SubstituteRole) REFERENCES Users(Id, Role),
    CONSTRAINT UQ_Schedules_Id_Class UNIQUE (Id, ClassId),     -- đích FK "buổi học thuộc đúng lớp"
    CONSTRAINT CK_Schedules_Time   CHECK (EndTime > StartTime),
    CONSTRAINT CK_Schedules_Status CHECK (Status IN ('Scheduled','Completed','Cancelled'))
);
CREATE INDEX IX_Schedules_ClassId_Date ON Schedules(ClassId, StudyDate);
CREATE INDEX IX_Schedules_Date ON Schedules(StudyDate);
GO

/* =====================================================================
   NHÓM 3: NGHIỆP VỤ HÀNG NGÀY
   ===================================================================== */

CREATE TABLE Attendances (
    Id          BIGINT IDENTITY(1,1) CONSTRAINT PK_Attendances PRIMARY KEY,
    ScheduleId  INT           NOT NULL,
    ClassId     INT           NOT NULL,               -- phải khớp lớp của buổi học VÀ lớp học viên đang học
    StudentId   INT           NOT NULL,
    Status      VARCHAR(20)   NOT NULL,
    Note        NVARCHAR(300) NULL,
    MarkedBy    INT           NULL,
    MarkedAt    DATETIME2(0)  NOT NULL CONSTRAINT DF_Attendances_MarkedAt DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_Attendances_Schedules FOREIGN KEY (ScheduleId, ClassId) REFERENCES Schedules(Id, ClassId),
    CONSTRAINT FK_Attendances_Enrolled  FOREIGN KEY (StudentId, ClassId)  REFERENCES StudentClasses(StudentId, ClassId),
    CONSTRAINT FK_Attendances_MarkedBy  FOREIGN KEY (MarkedBy)   REFERENCES Users(Id),
    CONSTRAINT UQ_Attendances UNIQUE (ScheduleId, StudentId),
    CONSTRAINT CK_Attendances_Status CHECK (Status IN ('Present','Late','ExcusedAbsent','UnexcusedAbsent'))
);
CREATE INDEX IX_Attendances_StudentId ON Attendances(StudentId);
GO

-- "Hôm nay / Tuần này" KHÔNG lưu cứng: truy vấn theo LessonDate (hôm nay / trong tuần)
CREATE TABLE LessonProgress (
    Id          INT IDENTITY(1,1) CONSTRAINT PK_LessonProgress PRIMARY KEY,
    ClassId     INT            NOT NULL,
    ScheduleId  INT            NULL,                  -- Gắn với buổi học cụ thể (nếu có)
    LessonDate  DATE           NOT NULL,
    Title       NVARCHAR(200)  NULL,
    Content     NVARCHAR(MAX)  NOT NULL,
    CreatedBy   INT            NOT NULL,
    CreatedAt   DATETIME2(0)   NOT NULL CONSTRAINT DF_LessonProgress_CreatedAt DEFAULT SYSUTCDATETIME(),
    UpdatedAt   DATETIME2(0)   NULL,
    CONSTRAINT FK_LessonProgress_Classes   FOREIGN KEY (ClassId)    REFERENCES Classes(Id),
    CONSTRAINT FK_LessonProgress_Schedules FOREIGN KEY (ScheduleId, ClassId) REFERENCES Schedules(Id, ClassId),
    CONSTRAINT FK_LessonProgress_Creator   FOREIGN KEY (CreatedBy)  REFERENCES Users(Id)
);
CREATE INDEX IX_LessonProgress_Class_Date ON LessonProgress(ClassId, LessonDate);
GO

-- Bài tập về nhà (tách riêng để theo dõi từng học viên làm/chưa làm)
CREATE TABLE Homeworks (
    Id                 INT IDENTITY(1,1) CONSTRAINT PK_Homeworks PRIMARY KEY,
    ClassId            INT            NOT NULL,
    ScheduleId         INT            NULL,
    CurriculumLessonId INT            NULL,
    Title              NVARCHAR(200)  NOT NULL,
    Description        NVARCHAR(MAX)  NULL,
    AttachmentUrl      NVARCHAR(500)  NULL,
    ReferenceLink      NVARCHAR(500)  NULL,
    DueDate            DATETIME2(0)   NULL,
    CreatedBy          INT            NOT NULL,
    CreatedAt          DATETIME2(0)   NOT NULL CONSTRAINT DF_Homeworks_CreatedAt DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_Homeworks_Classes           FOREIGN KEY (ClassId)    REFERENCES Classes(Id),
    CONSTRAINT FK_Homeworks_Schedules         FOREIGN KEY (ScheduleId, ClassId) REFERENCES Schedules(Id, ClassId),
    CONSTRAINT FK_Homeworks_CurriculumLessons FOREIGN KEY (CurriculumLessonId) REFERENCES CurriculumLessons(Id),
    CONSTRAINT FK_Homeworks_Creator           FOREIGN KEY (CreatedBy)  REFERENCES Users(Id),
    CONSTRAINT UQ_Homeworks_Id_Class UNIQUE (Id, ClassId)
);
CREATE INDEX IX_Homeworks_Class_Due ON Homeworks(ClassId, DueDate);
CREATE INDEX IX_Homeworks_CurriculumLessonId ON Homeworks(CurriculumLessonId) WHERE CurriculumLessonId IS NOT NULL;
GO

CREATE TABLE HomeworkSubmissions (
    Id              INT IDENTITY(1,1) CONSTRAINT PK_HomeworkSubmissions PRIMARY KEY,
    HomeworkId      INT           NOT NULL,
    ClassId         INT           NOT NULL,
    StudentId       INT           NOT NULL,
    Status          VARCHAR(20)   NOT NULL CONSTRAINT DF_HwSub_Status DEFAULT 'Pending',
    SubmissionUrl   NVARCHAR(500) NULL,
    StudentNote     NVARCHAR(500) NULL,
    SubmittedAt     DATETIME2(0)  NULL,
    TeacherFeedback NVARCHAR(1000) NULL,
    ReviewedAt      DATETIME2(0)  NULL,
    Score           DECIMAL(5,2)  NULL,
    CONSTRAINT FK_HwSub_Homeworks FOREIGN KEY (HomeworkId, ClassId) REFERENCES Homeworks(Id, ClassId) ON DELETE CASCADE,  -- CASCADE #1
    CONSTRAINT FK_HwSub_Enrolled  FOREIGN KEY (StudentId, ClassId)  REFERENCES StudentClasses(StudentId, ClassId),
    CONSTRAINT UQ_HwSub UNIQUE (HomeworkId, StudentId),
    CONSTRAINT CK_HwSub_Status CHECK (Status IN ('Pending','Submitted','Reviewed')),
    CONSTRAINT CK_HwSub_Score CHECK (Score IS NULL OR (Score >= 0 AND Score <= 10))
);
CREATE INDEX IX_HwSub_StudentId ON HomeworkSubmissions(StudentId);
GO

CREATE TABLE Grades (
    Id             INT IDENTITY(1,1) CONSTRAINT PK_Grades PRIMARY KEY,
    StudentId      INT            NOT NULL,
    ClassId        INT            NOT NULL,
    ExamName       NVARCHAR(150)  NOT NULL,
    ExamType       VARCHAR(20)    NOT NULL CONSTRAINT DF_Grades_Type DEFAULT 'Other',
    ExamDate       DATE           NULL,
    Score          DECIMAL(5,2)   NULL,               -- NULL = chỉ nhận xét, không chấm điểm (VD: chương trình hỗ trợ trẻ)
    MaxScore       DECIMAL(5,2)   NOT NULL CONSTRAINT DF_Grades_Max DEFAULT 10,
    TeacherComment NVARCHAR(1000) NULL,
    GradedBy       INT            NULL,
    CreatedAt      DATETIME2(0)   NOT NULL CONSTRAINT DF_Grades_CreatedAt DEFAULT SYSUTCDATETIME(),
    UpdatedAt      DATETIME2(0)   NULL,
    CONSTRAINT FK_Grades_Enrolled FOREIGN KEY (StudentId, ClassId) REFERENCES StudentClasses(StudentId, ClassId),
    CONSTRAINT FK_Grades_GradedBy FOREIGN KEY (GradedBy)  REFERENCES Users(Id),
    CONSTRAINT CK_Grades_Type  CHECK (ExamType IN ('Quiz','Midterm','Final','Daily','Other')),
    CONSTRAINT CK_Grades_MaxScore CHECK (MaxScore > 0),
    CONSTRAINT CK_Grades_Score CHECK (Score IS NULL OR (Score >= 0 AND Score <= MaxScore)),
    CONSTRAINT CK_Grades_HasContent CHECK (Score IS NOT NULL OR NULLIF(LTRIM(RTRIM(TeacherComment)), '') IS NOT NULL)  -- phải có điểm hoặc nhận xét
);
CREATE INDEX IX_Grades_Student_Class ON Grades(StudentId, ClassId);
GO

-- Tách StudentId / TeacherId thay cho RequesterType + RequesterId (để có FK thật)
CREATE TABLE LeaveRequests (
    Id            INT IDENTITY(1,1) CONSTRAINT PK_LeaveRequests PRIMARY KEY,
    StudentId     INT            NULL,
    TeacherId     INT            NULL,
    StaffId       INT            NULL,
    RequestedBy   INT            NOT NULL,            -- Người tạo đơn (phụ huynh, giáo viên, hoặc quản lý tạo hộ nhân sự)
    ClassId       INT            NULL,
    ScheduleId    INT            NULL,                -- Nghỉ đúng buổi nào (nếu chọn)
    LeaveDate     DATE           NOT NULL,
    Reason        NVARCHAR(500)  NOT NULL,
    Status        VARCHAR(20)    NOT NULL CONSTRAINT DF_Leave_Status DEFAULT 'Pending',
    ReviewedBy    INT            NULL,
    ReviewedAt    DATETIME2(0)   NULL,
    ReviewNote    NVARCHAR(500)  NULL,
    CreatedAt     DATETIME2(0)   NOT NULL CONSTRAINT DF_Leave_CreatedAt DEFAULT SYSUTCDATETIME(),
    RequesterType AS (CASE WHEN StudentId IS NOT NULL THEN N'Student' WHEN TeacherId IS NOT NULL THEN N'Teacher' ELSE N'Staff' END) PERSISTED,
    TeacherRole   AS CAST('Teacher' AS VARCHAR(20)) PERSISTED,
    CONSTRAINT FK_Leave_Students  FOREIGN KEY (StudentId)   REFERENCES Students(Id),
    CONSTRAINT FK_Leave_Teacher   FOREIGN KEY (TeacherId, TeacherRole) REFERENCES Users(Id, Role),
    CONSTRAINT FK_LeaveRequests_Staff FOREIGN KEY (StaffId) REFERENCES Users(Id),
    CONSTRAINT FK_Leave_Enrolled  FOREIGN KEY (StudentId, ClassId) REFERENCES StudentClasses(StudentId, ClassId),  -- bỏ qua khi ClassId NULL
    CONSTRAINT FK_Leave_Requester FOREIGN KEY (RequestedBy) REFERENCES Users(Id),
    CONSTRAINT FK_Leave_Classes   FOREIGN KEY (ClassId)     REFERENCES Classes(Id),
    CONSTRAINT FK_Leave_Schedules FOREIGN KEY (ScheduleId, ClassId) REFERENCES Schedules(Id, ClassId),
    CONSTRAINT FK_Leave_Reviewer  FOREIGN KEY (ReviewedBy)  REFERENCES Users(Id),
    CONSTRAINT CK_Leave_OneRequester CHECK ((CASE WHEN StudentId IS NOT NULL THEN 1 ELSE 0 END + CASE WHEN TeacherId IS NOT NULL THEN 1 ELSE 0 END + CASE WHEN StaffId IS NOT NULL THEN 1 ELSE 0 END) = 1),
    CONSTRAINT CK_Leave_ScheduleNeedsClass CHECK (ScheduleId IS NULL OR ClassId IS NOT NULL),
    CONSTRAINT CK_Leave_Status CHECK (Status IN ('Pending','Approved','Rejected','Cancelled'))
);
CREATE INDEX IX_Leave_Status ON LeaveRequests(Status, LeaveDate);
CREATE INDEX IX_Leave_StudentId ON LeaveRequests(StudentId);
CREATE INDEX IX_Leave_TeacherId ON LeaveRequests(TeacherId);
CREATE INDEX IX_LeaveRequests_StaffId ON LeaveRequests(StaffId);
GO

/* =====================================================================
   NHÓM 4: TÀI CHÍNH & TƯƠNG TÁC
   ===================================================================== */

-- Tuitions = khoản phải thu (hóa đơn). Payments = các lần thanh toán.
CREATE TABLE Tuitions (
    Id          INT IDENTITY(1,1) CONSTRAINT PK_Tuitions PRIMARY KEY,
    StudentId   INT            NOT NULL,
    ClassId     INT            NULL,
    BranchId    INT            NOT NULL,
    Title       NVARCHAR(200)  NOT NULL,              -- VD: Học phí tháng 10/2026
    Amount      DECIMAL(18,0)  NOT NULL,
    Discount    DECIMAL(18,0)  NOT NULL CONSTRAINT DF_Tuitions_Discount DEFAULT 0,
    DueDate     DATE           NOT NULL,
    IsCancelled BIT            NOT NULL CONSTRAINT DF_Tuitions_Cancelled DEFAULT 0,   -- Trạng thái thu tiền KHÔNG lưu: lấy từ view vw_TuitionSummary
    Note        NVARCHAR(500)  NULL,
    CreatedAt   DATETIME2(0)   NOT NULL CONSTRAINT DF_Tuitions_CreatedAt DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_Tuitions_Students FOREIGN KEY (StudentId) REFERENCES Students(Id),
    CONSTRAINT FK_Tuitions_Enrolled FOREIGN KEY (StudentId, ClassId) REFERENCES StudentClasses(StudentId, ClassId),  -- bỏ qua khi ClassId NULL
    CONSTRAINT FK_Tuitions_Branches FOREIGN KEY (BranchId)  REFERENCES Branches(Id),
    CONSTRAINT CK_Tuitions_Amount CHECK (Amount >= 0 AND Discount >= 0 AND Discount <= Amount)
);
CREATE INDEX IX_Tuitions_Student ON Tuitions(StudentId);
CREATE INDEX IX_Tuitions_Branch_Due ON Tuitions(BranchId, DueDate);
GO

CREATE TABLE Payments (
    Id              INT IDENTITY(1,1) CONSTRAINT PK_Payments PRIMARY KEY,
    TuitionId       INT            NOT NULL,
    Amount          DECIMAL(18,0)  NOT NULL,
    PaymentMethod   VARCHAR(20)    NOT NULL,
    Status          VARCHAR(20)    NOT NULL CONSTRAINT DF_Payments_Status DEFAULT 'PendingConfirm',
    TransactionCode NVARCHAR(100)  NULL,              -- Mã giao dịch ngân hàng / ZaloPay (đối soát)
    ProofImageUrl   NVARCHAR(500)  NULL,              -- Ảnh chuyển khoản phụ huynh gửi
    PaidAt          DATETIME2(0)   NULL,
    ConfirmedBy     INT            NULL,
    ConfirmedAt     DATETIME2(0)   NULL,
    Note            NVARCHAR(500)  NULL,
    CreatedAt       DATETIME2(0)   NOT NULL CONSTRAINT DF_Payments_CreatedAt DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_Payments_Tuitions  FOREIGN KEY (TuitionId)   REFERENCES Tuitions(Id),
    CONSTRAINT FK_Payments_Confirmer FOREIGN KEY (ConfirmedBy) REFERENCES Users(Id),
    CONSTRAINT CK_Payments_Amount CHECK (Amount > 0),
    CONSTRAINT CK_Payments_Method CHECK (PaymentMethod IN ('BankTransfer','Cash','ZaloPay','Other')),
    CONSTRAINT CK_Payments_Status CHECK (Status IN ('PendingConfirm','Confirmed','Rejected')),
    CONSTRAINT CK_Payments_Reviewed CHECK (Status = 'PendingConfirm' OR (ConfirmedBy IS NOT NULL AND ConfirmedAt IS NOT NULL))
);
CREATE INDEX IX_Payments_TuitionId ON Payments(TuitionId);
CREATE INDEX IX_Payments_TransactionCode ON Payments(TransactionCode) WHERE TransactionCode IS NOT NULL;
GO

-- Chặn tổng tiền ĐÃ XÁC NHẬN vượt số phải thu. Lưu ý EF Core: bảng có trigger cần
-- entity.ToTable(t => t.UseSqlOutputClause(false)) (EF Core 8+), nếu không SaveChanges sẽ lỗi.
CREATE TRIGGER TR_Payments_NoOverpay ON Payments AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
        FROM Tuitions t
        JOIN (SELECT TuitionId, SUM(Amount) AS Paid
              FROM Payments
              WHERE Status = 'Confirmed' AND TuitionId IN (SELECT TuitionId FROM inserted)
              GROUP BY TuitionId) p ON p.TuitionId = t.Id
        WHERE p.Paid > t.Amount - t.Discount)
    BEGIN
        ROLLBACK TRANSACTION;
        THROW 50001, N'Tổng tiền đã xác nhận vượt số tiền phải thu của khoản học phí.', 1;
    END
END;
GO

-- Nguồn sự thật cho trạng thái học phí: Cancelled / Paid / PartiallyPaid / Unpaid (+ IsOverdue theo giờ VN)
CREATE VIEW vw_TuitionSummary AS
SELECT t.Id AS TuitionId, t.StudentId, t.ClassId, t.BranchId, t.Title, t.DueDate,
       t.Amount - t.Discount                                  AS NetAmount,
       ISNULL(p.PaidAmount, 0)                                AS PaidAmount,
       ISNULL(p.PendingAmount, 0)                             AS PendingAmount,
       t.Amount - t.Discount - ISNULL(p.PaidAmount, 0)        AS RemainingAmount,
       CASE WHEN t.IsCancelled = 1 THEN 'Cancelled'
            WHEN ISNULL(p.PaidAmount, 0) >= t.Amount - t.Discount THEN 'Paid'
            WHEN ISNULL(p.PaidAmount, 0) > 0 THEN 'PartiallyPaid'
            ELSE 'Unpaid' END                                 AS PaymentStatus,
       CASE WHEN t.IsCancelled = 0
             AND ISNULL(p.PaidAmount, 0) < t.Amount - t.Discount
             AND t.DueDate < CAST(DATEADD(HOUR, 7, SYSUTCDATETIME()) AS DATE)
            THEN 1 ELSE 0 END                                 AS IsOverdue
FROM Tuitions t
OUTER APPLY (SELECT SUM(CASE WHEN Status = 'Confirmed'      THEN Amount END) AS PaidAmount,
                    SUM(CASE WHEN Status = 'PendingConfirm' THEN Amount END) AS PendingAmount
             FROM Payments WHERE TuitionId = t.Id) p;
GO

CREATE TABLE Newsfeed (
    Id             INT IDENTITY(1,1) CONSTRAINT PK_Newsfeed PRIMARY KEY,
    Title          NVARCHAR(300)  NOT NULL,
    Content        NVARCHAR(MAX)  NOT NULL,
    TitleEn        NVARCHAR(300)  NULL,               -- Đa ngôn ngữ VN/EN
    ContentEn      NVARCHAR(MAX)  NULL,
    ImageUrl       NVARCHAR(500)  NULL,
    TargetAudience VARCHAR(20)    NOT NULL CONSTRAINT DF_Newsfeed_Target DEFAULT 'All',
    BranchId       INT            NULL,               -- NULL = toàn hệ thống
    IsPinned       BIT            NOT NULL CONSTRAINT DF_Newsfeed_Pinned DEFAULT 0,
    IsPublished    BIT            NOT NULL CONSTRAINT DF_Newsfeed_Published DEFAULT 1,
    CreatedBy      INT            NOT NULL,
    CreatedAt      DATETIME2(0)   NOT NULL CONSTRAINT DF_Newsfeed_CreatedAt DEFAULT SYSUTCDATETIME(),
    UpdatedAt      DATETIME2(0)   NULL,
    CONSTRAINT FK_Newsfeed_Branches FOREIGN KEY (BranchId)  REFERENCES Branches(Id),
    CONSTRAINT FK_Newsfeed_Creator  FOREIGN KEY (CreatedBy) REFERENCES Users(Id),
    CONSTRAINT CK_Newsfeed_Target CHECK (TargetAudience IN ('All','Parents','Teachers'))
);
CREATE INDEX IX_Newsfeed_Branch_Created ON Newsfeed(BranchId, CreatedAt DESC);
GO

-- Thông báo cá nhân (chuông thông báo trong app + log đã đẩy qua Zalo OA/ZNS)
CREATE TABLE Notifications (
    Id         BIGINT IDENTITY(1,1) CONSTRAINT PK_Notifications PRIMARY KEY,
    UserId     INT            NOT NULL,
    Title      NVARCHAR(200)  NOT NULL,
    Body       NVARCHAR(1000) NULL,
    Type       VARCHAR(30)    NOT NULL,
    RefId      INT            NULL,                   -- Id bản ghi liên quan (Tuition, Leave, Newsfeed...)
    IsRead     BIT            NOT NULL CONSTRAINT DF_Notif_IsRead DEFAULT 0,
    ReadAt     DATETIME2(0)   NULL,
    CreatedAt  DATETIME2(0)   NOT NULL CONSTRAINT DF_Notif_CreatedAt DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_Notif_Users FOREIGN KEY (UserId) REFERENCES Users(Id) ON DELETE CASCADE,  -- CASCADE #2
    CONSTRAINT CK_Notif_Type CHECK (Type IN ('Newsfeed','Attendance','Tuition','Payment','Leave','Grade','Homework','Message','Schedule','Evaluation','System','CourseRegistration'))
);
CREATE INDEX IX_Notif_User_Read ON Notifications(UserId, IsRead, CreatedAt DESC);
GO

-- Lời nhắn giáo viên -> phụ huynh/học sinh, và hỗ trợ trực tiếp.
-- Gửi 1 người: ReceiverId. Gửi cả lớp: ClassId (ReceiverId NULL). Không được có cả hai.
-- IsRead chỉ có nghĩa với tin gửi 1 người; tin cả lớp thì tạo Notifications cho từng người nhận.
CREATE TABLE Messages (
    Id          BIGINT IDENTITY(1,1) CONSTRAINT PK_Messages PRIMARY KEY,
    SenderId    INT            NOT NULL,
    ReceiverId  INT            NULL,
    ClassId     INT            NULL,
    StudentId   INT            NULL,                  -- Lời nhắn nói về học viên nào
    Content     NVARCHAR(2000) NOT NULL,
    IsRead      BIT            NOT NULL CONSTRAINT DF_Messages_IsRead DEFAULT 0,
    ReadAt      DATETIME2(0)   NULL,
    CreatedAt   DATETIME2(0)   NOT NULL CONSTRAINT DF_Messages_CreatedAt DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_Messages_Sender   FOREIGN KEY (SenderId)   REFERENCES Users(Id),
    CONSTRAINT FK_Messages_Receiver FOREIGN KEY (ReceiverId) REFERENCES Users(Id),
    CONSTRAINT FK_Messages_Classes  FOREIGN KEY (ClassId)    REFERENCES Classes(Id),
    CONSTRAINT FK_Messages_Students FOREIGN KEY (StudentId)  REFERENCES Students(Id),
    CONSTRAINT CK_Messages_Target CHECK ((ReceiverId IS NOT NULL AND ClassId IS NULL) OR (ReceiverId IS NULL AND ClassId IS NOT NULL))  -- đúng 1 trong 2
);
CREATE INDEX IX_Messages_Receiver ON Messages(ReceiverId, IsRead, CreatedAt DESC);
CREATE INDEX IX_Messages_Class ON Messages(ClassId, CreatedAt DESC);
GO

-- Đánh giá tình hình học tập hàng tháng cho từng học viên theo lớp
CREATE TABLE MonthlyEvaluations (
    Id              INT IDENTITY(1,1) CONSTRAINT PK_MonthlyEvaluations PRIMARY KEY,
    StudentClassId  INT            NOT NULL,
    TeacherId       INT            NOT NULL,
    Year            INT            NOT NULL,
    Month           INT            NOT NULL,
    Achievements    NVARCHAR(2000) NULL,
    Improvements    NVARCHAR(2000) NULL,
    Status          VARCHAR(20)    NOT NULL CONSTRAINT DF_MonthlyEvaluations_Status DEFAULT 'Draft',
    CreatedAt       DATETIME2      NOT NULL CONSTRAINT DF_MonthlyEvaluations_CreatedAt DEFAULT SYSUTCDATETIME(),
    UpdatedAt       DATETIME2      NOT NULL CONSTRAINT DF_MonthlyEvaluations_UpdatedAt DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_MonthlyEvaluations_StudentClasses FOREIGN KEY (StudentClassId) REFERENCES StudentClasses(Id),
    CONSTRAINT FK_MonthlyEvaluations_Teachers       FOREIGN KEY (TeacherId)      REFERENCES Users(Id),
    CONSTRAINT UQ_MonthlyEvaluations_StudentClass_Year_Month UNIQUE (StudentClassId, Year, Month),
    CONSTRAINT CK_MonthlyEvaluations_Month  CHECK (Month BETWEEN 1 AND 12),
    CONSTRAINT CK_MonthlyEvaluations_Status CHECK (Status IN ('Draft','Submitted'))
);
CREATE INDEX IX_MonthlyEvaluations_TeacherId ON MonthlyEvaluations(TeacherId);
GO

-- Chấm công giáo viên theo từng buổi học
CREATE TABLE TeacherAttendances (
    Id                  INT IDENTITY(1,1) CONSTRAINT PK_TeacherAttendances PRIMARY KEY,
    ScheduleId          INT            NOT NULL,
    TeacherId           INT            NOT NULL,
    SubstituteTeacherId INT            NULL,
    Status              NVARCHAR(30)   NOT NULL,
    RoleInSession       NVARCHAR(20)   NOT NULL CONSTRAINT DF_TeacherAttendances_RoleInSession DEFAULT N'Main',
    MarkedBy            INT            NOT NULL,
    MarkedAt            DATETIME2      NOT NULL CONSTRAINT DF_TeacherAttendances_MarkedAt DEFAULT SYSUTCDATETIME(),
    Note                NVARCHAR(500)  NULL,
    CONSTRAINT FK_TeacherAttendances_Schedules         FOREIGN KEY (ScheduleId)          REFERENCES Schedules(Id),
    CONSTRAINT FK_TeacherAttendances_Teacher           FOREIGN KEY (TeacherId)           REFERENCES Users(Id),
    CONSTRAINT FK_TeacherAttendances_SubstituteTeacher FOREIGN KEY (SubstituteTeacherId) REFERENCES Users(Id),
    CONSTRAINT FK_TeacherAttendances_MarkedBy          FOREIGN KEY (MarkedBy)            REFERENCES Users(Id),
    CONSTRAINT UQ_TeacherAttendances_ScheduleId_TeacherId UNIQUE (ScheduleId, TeacherId),
    CONSTRAINT CK_TeacherAttendances_Status            CHECK (Status IN ('Present','AbsentSubstitute','Absent')),
    CONSTRAINT CK_TeacherAttendances_RoleInSession     CHECK (RoleInSession IN (N'Main', N'Assistant', N'Substitute'))
);
CREATE INDEX IX_TeacherAttendances_TeacherId ON TeacherAttendances(TeacherId);
GO

-- Lịch nghỉ lễ chung toàn trung tâm (tạo lớp tự né ngày nghỉ; thêm/sửa kỳ nghỉ tự hủy buổi tương lai)
CREATE TABLE Holidays (
    Id          INT IDENTITY(1,1) CONSTRAINT PK_Holidays PRIMARY KEY,
    Name        NVARCHAR(200)  NOT NULL,
    StartDate   DATE           NOT NULL,
    EndDate     DATE           NOT NULL,
    Note        NVARCHAR(500)  NULL,
    CreatedBy   INT            NOT NULL,
    CreatedAt   DATETIME2      NOT NULL CONSTRAINT DF_Holidays_CreatedAt DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_Holidays_CreatedBy FOREIGN KEY (CreatedBy) REFERENCES Users(Id),
    CONSTRAINT CK_Holidays_Dates     CHECK (EndDate >= StartDate)
);
CREATE INDEX IX_Holidays_Dates ON Holidays(StartDate, EndDate);
GO

-- Yêu cầu đăng ký khóa học từ phụ huynh
CREATE TABLE CourseRegistrationRequests (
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
    CONSTRAINT FK_CourseRegistrationRequests_ParentUser FOREIGN KEY (ParentUserId) REFERENCES Users(Id),
    CONSTRAINT FK_CourseRegistrationRequests_Courses    FOREIGN KEY (CourseId)     REFERENCES Courses(Id),
    CONSTRAINT FK_CourseRegistrationRequests_Branches   FOREIGN KEY (BranchId)     REFERENCES Branches(Id),
    CONSTRAINT CK_CourseRegistrationRequests_Status     CHECK (Status IN ('New','Contacted','Registered'))
);
CREATE INDEX IX_CourseRegistrationRequests_Branch_Created ON CourseRegistrationRequests(BranchId, CreatedAt DESC);
CREATE INDEX IX_CourseRegistrationRequests_ParentUserId ON CourseRegistrationRequests(ParentUserId);
GO

-- Chấm ngày công cho nhân sự không giảng dạy (Staff, CivilServant, Accountant) và Admin chi nhánh (BranchManager)
CREATE TABLE StaffDailyAttendances (
    Id        INT IDENTITY(1,1) CONSTRAINT PK_StaffDailyAttendances PRIMARY KEY,
    UserId    INT            NOT NULL,
    WorkDate  DATE           NOT NULL,
    Status    NVARCHAR(30)   NOT NULL,
    Note      NVARCHAR(500)  NULL,
    MarkedBy  INT            NOT NULL,
    CreatedAt DATETIME2(0)   NOT NULL CONSTRAINT DF_StaffDailyAttendances_CreatedAt DEFAULT SYSUTCDATETIME(),
    UpdatedAt DATETIME2(0)   NOT NULL CONSTRAINT DF_StaffDailyAttendances_UpdatedAt DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_StaffDailyAttendances_User      FOREIGN KEY (UserId)   REFERENCES Users(Id),
    CONSTRAINT FK_StaffDailyAttendances_MarkedBy  FOREIGN KEY (MarkedBy) REFERENCES Users(Id),
    CONSTRAINT UQ_StaffDailyAttendances_User_Date UNIQUE (UserId, WorkDate),
    CONSTRAINT CK_StaffDailyAttendances_Status    CHECK (Status IN ('Present','ExcusedAbsent','UnexcusedAbsent'))
);
CREATE INDEX IX_StaffDailyAttendances_WorkDate_UserId ON StaffDailyAttendances(WorkDate, UserId);
GO

-- Đánh giá sao từng buổi học (1..5 sao + nhận xét)
CREATE TABLE SessionEvaluations (
    Id         INT IDENTITY(1,1) CONSTRAINT PK_SessionEvaluations PRIMARY KEY,
    ScheduleId INT            NOT NULL,
    StudentId  INT            NOT NULL,
    Stars      INT            NOT NULL,
    Comment    NVARCHAR(1000) NULL,
    TeacherId  INT            NOT NULL,
    CreatedAt  DATETIME2(0)   NOT NULL CONSTRAINT DF_SessionEvaluations_CreatedAt DEFAULT SYSUTCDATETIME(),
    UpdatedAt  DATETIME2(0)   NOT NULL CONSTRAINT DF_SessionEvaluations_UpdatedAt DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_SessionEvaluations_Schedules FOREIGN KEY (ScheduleId) REFERENCES Schedules(Id),
    CONSTRAINT FK_SessionEvaluations_Students  FOREIGN KEY (StudentId)  REFERENCES Students(Id),
    CONSTRAINT FK_SessionEvaluations_Teacher   FOREIGN KEY (TeacherId)  REFERENCES Users(Id),
    CONSTRAINT UQ_SessionEvaluations_Schedule_Student UNIQUE (ScheduleId, StudentId),
    CONSTRAINT CK_SessionEvaluations_Stars CHECK (Stars >= 1 AND Stars <= 5)
);
CREATE INDEX IX_SessionEvaluations_StudentId ON SessionEvaluations(StudentId);
CREATE INDEX IX_SessionEvaluations_ScheduleId ON SessionEvaluations(ScheduleId);
GO
