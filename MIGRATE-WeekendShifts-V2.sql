/* =====================================================================
   ROXY ACADEMY - Cập nhật ca học cuối tuần V2 (MIGRATE-WeekendShifts-V2.sql)
   - Quy định ca học mới:
     + Ngày thường (Thứ 2 - Thứ 6): giữ nguyên T1 (17:30-19:00), T2 (19:00-20:30)
     + Cuối tuần (Thứ 7 - Chủ nhật): chỉ gồm:
       * C1: 14:30-16:00 (đổi từ 14:00-15:30)
       * C2: 16:00-17:30
       * T1: 17:30-19:00
     + Bỏ ca sáng cuối tuần (S1, S2) và T2 cuối tuần khỏi lựa chọn ca mới.
   - Quy tắc xử lý dữ liệu:
     + Buổi học đã qua (StudyDate < hôm nay theo giờ VN UTC+7): GIỮ NGUYÊN toàn bộ
       giờ học, điểm danh, bài tập và lịch sử.
     + Buổi học tương lai (StudyDate >= hôm nay VN, Status = 'Scheduled') của lớp
       đang hoạt động (Status IN ('Upcoming', 'Ongoing')) rơi vào Thứ 7 / Chủ nhật
       có ca C1, C2, T1: cập nhật StartTime/EndTime tại chỗ theo giờ mới, giữ nguyên
       Id, StudyDate, điểm danh, bài tập, tiến độ bài giảng, đơn xin nghỉ.
     + Lớp cũ đang gán S1, S2 hoặc T2 cuối tuần: KHÔNG tự ý đổi sang C1/C2/T1
       (tránh tự ý đổi giờ gây trùng lịch/sai giờ thỏa thuận với phụ huynh);
       script sẽ liệt kê danh sách lớp cần Admin chọn lại ca mới.
   - Toàn bộ phần cập nhật bọc trong TRANSACTION, idempotent (chạy lại nhiều lần an toàn).
   - Kèm query kiểm tra xung đột phòng học & giáo viên sau khi đổi giờ.
   ===================================================================== */

SET XACT_ABORT ON;
SET NOCOUNT ON;

DECLARE @NowUtc DATETIME2(0) = SYSUTCDATETIME();
DECLARE @TodayVN DATE = CAST(DATEADD(HOUR, 7, @NowUtc) AS DATE);

BEGIN TRY
    BEGIN TRANSACTION;

    IF OBJECT_ID(N'dbo.Classes', N'U') IS NULL OR OBJECT_ID(N'dbo.Schedules', N'U') IS NULL
    BEGIN
        THROW 50001, N'Không tìm thấy bảng dbo.Classes hoặc dbo.Schedules.', 1;
    END

    IF COL_LENGTH(N'dbo.Classes', N'ScheduleShift') IS NULL
       OR COL_LENGTH(N'dbo.Classes', N'WeekendShift') IS NULL
       OR COL_LENGTH(N'dbo.Classes', N'ScheduleDays') IS NULL
    BEGIN
        THROW 50002, N'Thiếu cột ScheduleDays / ScheduleShift / WeekendShift trong dbo.Classes.', 1;
    END

    -- 1. Cập nhật giờ các buổi học cuối tuần từ hôm nay trở đi (StudyDate >= @TodayVN)
    --    của lớp đang hoạt động (Upcoming/Ongoing) và buổi ở trạng thái 'Scheduled'
    --    thuộc các ca cuối tuần mới: C1 (14:30-16:00), C2 (16:00-17:30), T1 (17:30-19:00).
    ;WITH WeekendTargetSchedules AS (
        SELECT
            s.Id,
            CASE UPPER(LTRIM(RTRIM(COALESCE(NULLIF(LTRIM(RTRIM(c.WeekendShift)), N''), CAST(c.ScheduleShift AS NVARCHAR(10))))))
                WHEN N'C1' THEN CAST('14:30:00' AS TIME(0))
                WHEN N'C2' THEN CAST('16:00:00' AS TIME(0))
                WHEN N'T1' THEN CAST('17:30:00' AS TIME(0))
            END AS NewStartTime,
            CASE UPPER(LTRIM(RTRIM(COALESCE(NULLIF(LTRIM(RTRIM(c.WeekendShift)), N''), CAST(c.ScheduleShift AS NVARCHAR(10))))))
                WHEN N'C1' THEN CAST('16:00:00' AS TIME(0))
                WHEN N'C2' THEN CAST('17:30:00' AS TIME(0))
                WHEN N'T1' THEN CAST('19:00:00' AS TIME(0))
            END AS NewEndTime
        FROM dbo.Schedules AS s
        INNER JOIN dbo.Classes AS c ON s.ClassId = c.Id
        WHERE s.StudyDate >= @TodayVN
          AND s.Status = 'Scheduled'
          AND c.Status IN ('Upcoming', 'Ongoing')
          -- IsoDay: 6 = Thứ 7, 7 = Chủ nhật (1900-01-01 là Thứ 2, không phụ thuộc @@DATEFIRST)
          AND (((DATEDIFF(DAY, '19000101', s.StudyDate) % 7) + 7) % 7 + 1) IN (6, 7)
          AND UPPER(LTRIM(RTRIM(COALESCE(NULLIF(LTRIM(RTRIM(c.WeekendShift)), N''), CAST(c.ScheduleShift AS NVARCHAR(10)))))) IN (N'C1', N'C2', N'T1')
    )
    UPDATE s
    SET s.StartTime = t.NewStartTime,
        s.EndTime = t.NewEndTime
    FROM dbo.Schedules AS s
    INNER JOIN WeekendTargetSchedules AS t ON s.Id = t.Id
    WHERE t.NewStartTime IS NOT NULL
      AND t.NewEndTime IS NOT NULL
      AND (s.StartTime <> t.NewStartTime OR s.EndTime <> t.NewEndTime);

    DECLARE @UpdatedScheduleCount INT = @@ROWCOUNT;

    COMMIT TRANSACTION;

    PRINT CONCAT(N'Đã cập nhật ', @UpdatedScheduleCount, N' buổi học cuối tuần tương lai sang khung giờ mới.');
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0
        ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO

/* =====================================================================
   BƯỚC KIỂM TRA 1: Danh sách lớp đang hoạt động còn dùng ca cuối tuần cũ (S1, S2, T2)
   -> Cần Admin vào sửa lớp và chọn lại ca cuối tuần mới (C1, C2 hoặc T1).
   ===================================================================== */
DECLARE @TodayVN_Check1 DATE = CAST(DATEADD(HOUR, 7, SYSUTCDATETIME()) AS DATE);

SELECT
    c.Id AS ClassId,
    c.ClassName,
    b.BranchName,
    c.Status AS ClassStatus,
    c.ScheduleDays,
    c.ScheduleShift,
    c.WeekendShift,
    (
        SELECT COUNT(*)
        FROM dbo.Schedules s
        WHERE s.ClassId = c.Id
          AND s.StudyDate >= @TodayVN_Check1
          AND s.Status = 'Scheduled'
          AND (((DATEDIFF(DAY, '19000101', s.StudyDate) % 7) + 7) % 7 + 1) IN (6, 7)
    ) AS FutureWeekendScheduledCount
FROM dbo.Classes AS c
INNER JOIN dbo.Branches AS b ON c.BranchId = b.Id
WHERE c.Status IN ('Upcoming', 'Ongoing')
  AND (
      UPPER(LTRIM(RTRIM(ISNULL(c.WeekendShift, N'')))) IN (N'S1', N'S2', N'T2')
      OR (
          NULLIF(LTRIM(RTRIM(ISNULL(c.WeekendShift, N''))), N'') IS NULL
          AND UPPER(LTRIM(RTRIM(ISNULL(c.ScheduleShift, '')))) IN ('S1', 'S2', 'T2')
          AND (
              (',' + REPLACE(ISNULL(c.ScheduleDays, ''), ' ', '') + ',') LIKE '%,6,%'
              OR (',' + REPLACE(ISNULL(c.ScheduleDays, ''), ' ', '') + ',') LIKE '%,7,%'
          )
      )
  )
ORDER BY b.BranchName, c.ClassName;
GO

/* =====================================================================
   BƯỚC KIỂM TRA 2: Xung đột PHÒNG HỌC từ hôm nay trở đi sau khi đổi giờ
   ===================================================================== */
DECLARE @TodayVN_Check2 DATE = CAST(DATEADD(HOUR, 7, SYSUTCDATETIME()) AS DATE);

SELECT
    s1.StudyDate,
    b.BranchName,
    LTRIM(RTRIM(s1.Room)) AS Room,
    c1.Id AS Class1Id,
    c1.ClassName AS Class1Name,
    c1.WeekendShift AS Class1WeekendShift,
    s1.StartTime AS Class1Start,
    s1.EndTime AS Class1End,
    c2.Id AS Class2Id,
    c2.ClassName AS Class2Name,
    c2.WeekendShift AS Class2WeekendShift,
    s2.StartTime AS Class2Start,
    s2.EndTime AS Class2End
FROM dbo.Schedules AS s1
INNER JOIN dbo.Classes AS c1 ON s1.ClassId = c1.Id
INNER JOIN dbo.Branches AS b ON c1.BranchId = b.Id
INNER JOIN dbo.Schedules AS s2 ON s1.StudyDate = s2.StudyDate AND s1.ClassId < s2.ClassId
INNER JOIN dbo.Classes AS c2 ON s2.ClassId = c2.Id
WHERE s1.StudyDate >= @TodayVN_Check2
  AND s1.Status <> 'Cancelled'
  AND s2.Status <> 'Cancelled'
  AND c1.BranchId = c2.BranchId
  AND NULLIF(LTRIM(RTRIM(ISNULL(s1.Room, N''))), N'') IS NOT NULL
  AND UPPER(LTRIM(RTRIM(s1.Room))) = UPPER(LTRIM(RTRIM(ISNULL(s2.Room, N''))))
  AND s1.StartTime < s2.EndTime
  AND s2.StartTime < s1.EndTime
ORDER BY s1.StudyDate, b.BranchName, Room, s1.StartTime;
GO

/* =====================================================================
   BƯỚC KIỂM TRA 3: Xung đột GIÁO VIÊN (chính, thay thế, phụ giảng) từ hôm nay trở đi
   ===================================================================== */
DECLARE @TodayVN_Check3 DATE = CAST(DATEADD(HOUR, 7, SYSUTCDATETIME()) AS DATE);

;WITH ScheduleTeachers AS (
    SELECT
        s.Id AS ScheduleId,
        s.ClassId,
        c.ClassName,
        b.BranchName,
        s.StudyDate,
        s.StartTime,
        s.EndTime,
        COALESCE(s.SubstituteTeacherId, c.TeacherId) AS TeacherId,
        CASE WHEN s.SubstituteTeacherId IS NOT NULL THEN N'Giáo viên dạy thay' ELSE N'Giáo viên chính' END AS RoleLabel
    FROM dbo.Schedules AS s
    INNER JOIN dbo.Classes AS c ON s.ClassId = c.Id
    INNER JOIN dbo.Branches AS b ON c.BranchId = b.Id
    WHERE s.StudyDate >= @TodayVN_Check3
      AND s.Status <> 'Cancelled'
      AND COALESCE(s.SubstituteTeacherId, c.TeacherId) IS NOT NULL

    UNION ALL

    SELECT
        s.Id AS ScheduleId,
        s.ClassId,
        c.ClassName,
        b.BranchName,
        s.StudyDate,
        s.StartTime,
        s.EndTime,
        c.AssistantTeacherId AS TeacherId,
        N'Phụ giảng' AS RoleLabel
    FROM dbo.Schedules AS s
    INNER JOIN dbo.Classes AS c ON s.ClassId = c.Id
    INNER JOIN dbo.Branches AS b ON c.BranchId = b.Id
    WHERE s.StudyDate >= @TodayVN_Check3
      AND s.Status <> 'Cancelled'
      AND c.AssistantTeacherId IS NOT NULL
)
SELECT
    t1.StudyDate,
    t1.TeacherId,
    u.FullName AS TeacherName,
    t1.ClassId AS Class1Id,
    t1.ClassName AS Class1Name,
    t1.RoleLabel AS Class1Role,
    t1.StartTime AS Class1Start,
    t1.EndTime AS Class1End,
    t2.ClassId AS Class2Id,
    t2.ClassName AS Class2Name,
    t2.RoleLabel AS Class2Role,
    t2.StartTime AS Class2Start,
    t2.EndTime AS Class2End
FROM ScheduleTeachers AS t1
INNER JOIN ScheduleTeachers AS t2
    ON t1.TeacherId = t2.TeacherId
   AND t1.StudyDate = t2.StudyDate
   AND t1.ClassId < t2.ClassId
   AND t1.StartTime < t2.EndTime
   AND t2.StartTime < t1.EndTime
INNER JOIN dbo.Users AS u ON t1.TeacherId = u.Id
ORDER BY t1.StudyDate, u.FullName, t1.StartTime;
GO
