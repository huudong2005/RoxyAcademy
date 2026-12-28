/* =====================================================================
   ROXY ACADEMY - Chuyển đổi mã ca và giờ học theo lịch mới
   LƯU Ý QUAN TRỌNG: Chạy file SQL này TRƯỚC hoặc CÙNG LÚC khi deploy API mới.
   - Bỏ hoàn toàn mã ca cũ (Ca1..Ca4), chuyển sang mã ca mới:
     + Ngày thường (Thứ 2 - Thứ 6): T1 (17:30-19:00), T2 (19:00-20:30)
     + Cuối tuần (Thứ 7 - Chủ nhật): S1 (09:00-10:30), S2 (10:30-12:00),
       C1 (14:00-15:30), C2 (16:00-17:30), T1 (17:30-19:00), T2 (19:00-20:30)
   - Quy tắc chuyển đổi mã ca lớp học (dbo.Classes):
     + WeekendShift: Ca1 -> S1, Ca2 -> S2, Ca3 -> C1, Ca4 -> C2
     + Lớp chỉ học cuối tuần (chỉ có thứ 6/7, không có 1..5) nhưng bản cũ lưu ở ScheduleShift
       và WeekendShift IS NULL: chuyển sang WeekendShift (S1/S2/C1/C2), đặt ScheduleShift = NULL.
     + ScheduleShift (ngày thường): Ca1 -> T1, Ca2 -> T2
   - Quy tắc cập nhật buổi học (dbo.Schedules):
     + Buổi học đã qua (StudyDate < hôm nay theo giờ VN UTC+7): GIỮ NGUYÊN giờ lịch sử.
     + Buổi học từ hôm nay trở đi (StudyDate >= hôm nay VN) của lớp đang hoạt động
       (Status IN ('Upcoming', 'Ongoing')) và buổi học ở trạng thái 'Scheduled':
       cập nhật StartTime/EndTime tại chỗ theo ca mới, giữ nguyên Id, StudyDate,
       không làm mất dữ liệu điểm danh, bài tập, tiến độ bài giảng hay đơn xin nghỉ.
   - Toàn bộ script bọc transaction, an toàn khi chạy lại nhiều lần (idempotent).
   ===================================================================== */

SET XACT_ABORT ON;
SET NOCOUNT ON;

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

    DECLARE @NowUtc DATETIME2(0) = SYSUTCDATETIME();
    DECLARE @TodayVN DATE = CAST(DATEADD(HOUR, 7, @NowUtc) AS DATE);

    -- 1. Chuyển WeekendShift từ Ca1..Ca4 -> S1, S2, C1, C2
    UPDATE dbo.Classes
    SET WeekendShift = CASE UPPER(LTRIM(RTRIM(WeekendShift)))
                           WHEN N'CA1' THEN N'S1'
                           WHEN N'CA2' THEN N'S2'
                           WHEN N'CA3' THEN N'C1'
                           WHEN N'CA4' THEN N'C2'
                           ELSE WeekendShift
                       END,
        UpdatedAt = @NowUtc
    WHERE WeekendShift IS NOT NULL
      AND UPPER(LTRIM(RTRIM(WeekendShift))) IN (N'CA1', N'CA2', N'CA3', N'CA4');

    -- 2. Lớp cũ chỉ học cuối tuần (chỉ có ngày 6 hoặc 7, không có 1..5) nhưng lưu ở ScheduleShift và WeekendShift IS NULL
    UPDATE dbo.Classes
    SET WeekendShift = CASE UPPER(LTRIM(RTRIM(ScheduleShift)))
                           WHEN 'CA1' THEN N'S1'
                           WHEN 'CA2' THEN N'S2'
                           WHEN 'CA3' THEN N'C1'
                           WHEN 'CA4' THEN N'C2'
                       END,
        ScheduleShift = NULL,
        UpdatedAt = @NowUtc
    WHERE WeekendShift IS NULL
      AND ScheduleShift IS NOT NULL
      AND UPPER(LTRIM(RTRIM(ScheduleShift))) IN ('CA1', 'CA2', 'CA3', 'CA4')
      AND ScheduleDays IS NOT NULL
      AND LTRIM(RTRIM(ScheduleDays)) <> ''
      AND (',' + REPLACE(ScheduleDays, ' ', '') + ',') NOT LIKE '%,1,%'
      AND (',' + REPLACE(ScheduleDays, ' ', '') + ',') NOT LIKE '%,2,%'
      AND (',' + REPLACE(ScheduleDays, ' ', '') + ',') NOT LIKE '%,3,%'
      AND (',' + REPLACE(ScheduleDays, ' ', '') + ',') NOT LIKE '%,4,%'
      AND (',' + REPLACE(ScheduleDays, ' ', '') + ',') NOT LIKE '%,5,%'
      AND (
          (',' + REPLACE(ScheduleDays, ' ', '') + ',') LIKE '%,6,%'
          OR (',' + REPLACE(ScheduleDays, ' ', '') + ',') LIKE '%,7,%'
      );

    -- 3. Chuyển ScheduleShift (ngày thường) từ Ca1..Ca2 -> T1, T2
    UPDATE dbo.Classes
    SET ScheduleShift = CASE UPPER(LTRIM(RTRIM(ScheduleShift)))
                            WHEN 'CA1' THEN 'T1'
                            WHEN 'CA2' THEN 'T2'
                            ELSE ScheduleShift
                        END,
        UpdatedAt = @NowUtc
    WHERE ScheduleShift IS NOT NULL
      AND UPPER(LTRIM(RTRIM(ScheduleShift))) IN ('CA1', 'CA2');

    -- 4. Cập nhật giờ các buổi học từ hôm nay trở đi của lớp đang hoạt động (giữ nguyên Id, StudyDate, điểm danh, bài tập)
    ;WITH TargetSchedules AS (
        SELECT
            s.Id,
            s.StartTime AS CurrentStartTime,
            s.EndTime AS CurrentEndTime,
            CASE
                -- 1900-01-01 là Thứ 2 => IsoDay: 1=T2 .. 5=T6, 6=T7, 7=CN (không phụ thuộc @@DATEFIRST)
                WHEN ((DATEDIFF(DAY, '19000101', s.StudyDate) % 7) + 7) % 7 + 1 BETWEEN 1 AND 5 THEN
                    CASE UPPER(LTRIM(RTRIM(c.ScheduleShift)))
                        WHEN 'T1' THEN CAST('17:30:00' AS TIME(0))
                        WHEN 'T2' THEN CAST('19:00:00' AS TIME(0))
                    END
                ELSE
                    CASE UPPER(LTRIM(RTRIM(COALESCE(NULLIF(LTRIM(RTRIM(c.WeekendShift)), N''), CAST(c.ScheduleShift AS NVARCHAR(10))))))
                        WHEN N'S1' THEN CAST('09:00:00' AS TIME(0))
                        WHEN N'S2' THEN CAST('10:30:00' AS TIME(0))
                        WHEN N'C1' THEN CAST('14:00:00' AS TIME(0))
                        WHEN N'C2' THEN CAST('16:00:00' AS TIME(0))
                        WHEN N'T1' THEN CAST('17:30:00' AS TIME(0))
                        WHEN N'T2' THEN CAST('19:00:00' AS TIME(0))
                    END
            END AS NewStartTime,
            CASE
                WHEN ((DATEDIFF(DAY, '19000101', s.StudyDate) % 7) + 7) % 7 + 1 BETWEEN 1 AND 5 THEN
                    CASE UPPER(LTRIM(RTRIM(c.ScheduleShift)))
                        WHEN 'T1' THEN CAST('19:00:00' AS TIME(0))
                        WHEN 'T2' THEN CAST('20:30:00' AS TIME(0))
                    END
                ELSE
                    CASE UPPER(LTRIM(RTRIM(COALESCE(NULLIF(LTRIM(RTRIM(c.WeekendShift)), N''), CAST(c.ScheduleShift AS NVARCHAR(10))))))
                        WHEN N'S1' THEN CAST('10:30:00' AS TIME(0))
                        WHEN N'S2' THEN CAST('12:00:00' AS TIME(0))
                        WHEN N'C1' THEN CAST('15:30:00' AS TIME(0))
                        WHEN N'C2' THEN CAST('17:30:00' AS TIME(0))
                        WHEN N'T1' THEN CAST('19:00:00' AS TIME(0))
                        WHEN N'T2' THEN CAST('20:30:00' AS TIME(0))
                    END
            END AS NewEndTime
        FROM dbo.Schedules AS s
        INNER JOIN dbo.Classes AS c ON s.ClassId = c.Id
        WHERE s.StudyDate >= @TodayVN
          AND s.Status = 'Scheduled'
          AND c.Status IN ('Upcoming', 'Ongoing')
    )
    UPDATE s
    SET s.StartTime = t.NewStartTime,
        s.EndTime = t.NewEndTime
    FROM dbo.Schedules AS s
    INNER JOIN TargetSchedules AS t ON s.Id = t.Id
    WHERE t.NewStartTime IS NOT NULL
      AND t.NewEndTime IS NOT NULL
      AND (s.StartTime <> t.NewStartTime OR s.EndTime <> t.NewEndTime);

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0
        ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO
