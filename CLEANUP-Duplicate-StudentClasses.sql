/* =====================================================================
   ROXY ACADEMY - Dọn dữ liệu ghi danh trùng (StudentId, ClassId) trong dbo.StudentClasses
   - Không thay đổi schema bảng (không ALTER TABLE / không thêm constraint).
   - Giữ lại bản ghi sớm nhất (RegisteredAt ASC, Id ASC) cho mỗi cặp (StudentId, ClassId).
   - Nếu có bản ghi trùng đang 'Active' trong khi bản ghi giữ lại chưa 'Active',
     cập nhật bản ghi giữ lại sang 'Active' (giữ ApprovedBy/ApprovedAt sớm nhất nếu có).
   - Giữ nguyên lịch sử điểm danh, bài tập, điểm số, xin nghỉ, học phí
     (các bảng này tham chiếu (StudentId, ClassId) nên vẫn khớp bản ghi giữ lại).
   - Cập nhật tham chiếu MonthlyEvaluations.StudentClassId (và Attendances.StudentClassId nếu có)
     trước khi xóa bản ghi trùng.
   - Idempotent: an toàn khi chạy lại nhiều lần.
   ===================================================================== */

SET XACT_ABORT ON;
SET NOCOUNT ON;

BEGIN TRY
    BEGIN TRANSACTION;

    IF OBJECT_ID(N'dbo.StudentClasses', N'U') IS NULL
    BEGIN
        THROW 50001, N'Không tìm thấy bảng dbo.StudentClasses.', 1;
    END;

    IF OBJECT_ID(N'tempdb..#DupStudentClasses') IS NOT NULL
        DROP TABLE #DupStudentClasses;

    ;WITH Ranked AS (
        SELECT
            sc.Id,
            sc.StudentId,
            sc.ClassId,
            sc.Status,
            sc.RegisteredAt,
            sc.ApprovedBy,
            sc.ApprovedAt,
            FIRST_VALUE(sc.Id) OVER (
                PARTITION BY sc.StudentId, sc.ClassId
                ORDER BY sc.RegisteredAt ASC, sc.Id ASC
            ) AS KeepId,
            ROW_NUMBER() OVER (
                PARTITION BY sc.StudentId, sc.ClassId
                ORDER BY sc.RegisteredAt ASC, sc.Id ASC
            ) AS RowNum
        FROM dbo.StudentClasses sc
    )
    SELECT
        r.Id AS DuplicateId,
        r.KeepId,
        r.StudentId,
        r.ClassId,
        r.Status,
        r.ApprovedBy,
        r.ApprovedAt
    INTO #DupStudentClasses
    FROM Ranked r
    WHERE r.RowNum > 1;

    DECLARE @DuplicateRows INT = (SELECT COUNT(*) FROM #DupStudentClasses);
    DECLARE @DuplicateGroups INT = (
        SELECT COUNT(*)
        FROM (SELECT DISTINCT StudentId, ClassId FROM #DupStudentClasses) g
    );

    IF @DuplicateRows > 0
    BEGIN
        -- 1. Bảo toàn trạng thái Active nếu bản ghi trùng có Active mà bản ghi giữ lại chưa Active
        UPDATE keepRow
        SET
            keepRow.Status = 'Active',
            keepRow.ApprovedBy = COALESCE(keepRow.ApprovedBy, activeDup.ApprovedBy),
            keepRow.ApprovedAt = COALESCE(keepRow.ApprovedAt, activeDup.ApprovedAt)
        FROM dbo.StudentClasses keepRow
        CROSS APPLY (
            SELECT TOP (1) d.ApprovedBy, d.ApprovedAt
            FROM #DupStudentClasses d
            WHERE d.KeepId = keepRow.Id
              AND d.Status = 'Active'
            ORDER BY d.DuplicateId ASC
        ) activeDup
        WHERE keepRow.Status <> 'Active';

        -- 2. Chuyển tham chiếu MonthlyEvaluations.StudentClassId sang bản ghi giữ lại (nếu có)
        IF OBJECT_ID(N'dbo.MonthlyEvaluations', N'U') IS NOT NULL
        BEGIN
            -- Xóa đánh giá trùng (cùng Year, Month) đã có trên KeepId để tránh vi phạm UQ_MonthlyEvaluations_StudentClass_Year_Month
            DELETE meDup
            FROM dbo.MonthlyEvaluations meDup
            INNER JOIN #DupStudentClasses d ON meDup.StudentClassId = d.DuplicateId
            WHERE EXISTS (
                SELECT 1
                FROM dbo.MonthlyEvaluations meKeep
                WHERE meKeep.StudentClassId = d.KeepId
                  AND meKeep.[Year] = meDup.[Year]
                  AND meKeep.[Month] = meDup.[Month]
            );

            UPDATE me
            SET me.StudentClassId = d.KeepId
            FROM dbo.MonthlyEvaluations me
            INNER JOIN #DupStudentClasses d ON me.StudentClassId = d.DuplicateId;
        END;

        -- 3. Phòng ngừa: nếu DB tùy biến có cột Attendances.StudentClassId thì cập nhật trước khi xóa
        IF OBJECT_ID(N'dbo.Attendances', N'U') IS NOT NULL
           AND COL_LENGTH(N'dbo.Attendances', N'StudentClassId') IS NOT NULL
        BEGIN
            EXEC sp_executesql N'
                UPDATE a
                SET a.StudentClassId = d.KeepId
                FROM dbo.Attendances a
                INNER JOIN #DupStudentClasses d ON a.StudentClassId = d.DuplicateId;
            ';
        END;

        -- 4. Xóa các bản ghi StudentClasses trùng
        DELETE sc
        FROM dbo.StudentClasses sc
        INNER JOIN #DupStudentClasses d ON sc.Id = d.DuplicateId;
    END;

    COMMIT TRANSACTION;

    SELECT
        @DuplicateGroups AS DuplicateGroupsFound,
        @DuplicateRows AS DuplicateRowsRemoved;

    -- Chẩn đoán thêm (chỉ đọc): phát hiện học viên ghi danh nhiều ClassId khác nhau nhưng trùng tên lớp (ClassName)
    SELECT
        sc.StudentId,
        s.FullName AS StudentName,
        c.ClassName,
        COUNT(DISTINCT sc.ClassId) AS DistinctClassIdCount
    FROM dbo.StudentClasses sc
    INNER JOIN dbo.Students s ON s.Id = sc.StudentId
    INNER JOIN dbo.Classes c ON c.Id = sc.ClassId
    WHERE sc.Status = 'Active'
      AND c.Status NOT IN ('Completed', 'Cancelled', 'Finished')
    GROUP BY sc.StudentId, s.FullName, c.ClassName
    HAVING COUNT(DISTINCT sc.ClassId) > 1
    ORDER BY DistinctClassIdCount DESC, sc.StudentId ASC;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0
        ROLLBACK TRANSACTION;

    THROW;
END CATCH;
GO
