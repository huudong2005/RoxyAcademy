using Microsoft.EntityFrameworkCore;
using RoxyAcademy.Api.Data;

namespace RoxyAcademy.Api.Services;

public sealed record EnrollmentWindow(
    int StudentId,
    int ClassId,
    string Status,
    DateOnly StartDate,
    DateOnly? EndDate)
{
    public bool ContainsDate(DateOnly date)
    {
        if (date < StartDate) return false;
        if (Status == "Active" && !EndDate.HasValue) return true;
        return EndDate.HasValue && date <= EndDate.Value;
    }
}

/// <summary>
/// Quy đổi ngày ghi danh UTC (StudentClasses.RegisteredAt) sang ngày Việt Nam (UTC+7)
/// để so sánh với Schedules.StudyDate (DateOnly).
/// </summary>
public static class EnrollmentDateHelper
{
    private const int VietnamUtcOffsetHours = 7;

    /// <summary>
    /// Mốc UTC (exclusive) ứng với 00:00:00 ngày kế tiếp theo giờ Việt Nam.
    /// Bản ghi danh có RegisteredAt &lt; mốc này tương ứng ngày ghi danh VN &lt;= studyDate.
    /// </summary>
    public static DateTime GetEnrollmentCutoffUtc(DateOnly studyDate)
        => studyDate.AddDays(1).ToDateTime(TimeOnly.MinValue).AddHours(-VietnamUtcOffsetHours);

    public static DateOnly GetVnDate(DateTime utcDateTime)
        => DateOnly.FromDateTime(DateTime.SpecifyKind(utcDateTime, DateTimeKind.Utc).AddHours(VietnamUtcOffsetHours));

    public static DateTime GetVnDateStartUtc(DateOnly vnDate)
        => vnDate.ToDateTime(TimeOnly.MinValue).AddHours(-VietnamUtcOffsetHours);

    public static async Task<List<EnrollmentWindow>> GetEnrollmentWindowsForUserAsync(
        RoxyDbContext db,
        string role,
        int userId,
        int? classId = null)
    {
        var q = db.StudentClasses
            .AsNoTracking()
            .Where(sc => sc.Status == "Active" || sc.Status == "Dropped" || sc.Status == "Completed");

        if (role == "Parent")
            q = q.Where(sc => sc.Student.ParentId == userId);
        else if (role == "Student")
            q = q.Where(sc => sc.Student.UserId == userId);
        else
            return [];

        if (classId.HasValue)
            q = q.Where(sc => sc.ClassId == classId.Value);

        var rows = await q
            .Select(sc => new { sc.StudentId, sc.ClassId, sc.Status, sc.RegisteredAt, StudentStatus = sc.Student.Status, sc.Student.ReservedDate })
            .ToListAsync();

        return await BuildWindowsAsync(db, rows.Select(r => (r.StudentId, r.ClassId, r.Status, r.RegisteredAt, r.StudentStatus, r.ReservedDate)).ToList());
    }

    public static async Task<List<EnrollmentWindow>> GetEnrollmentWindowsForStudentsAsync(
        RoxyDbContext db,
        IReadOnlyCollection<int> studentIds,
        int? classId = null)
    {
        if (studentIds.Count == 0) return [];

        var q = db.StudentClasses
            .AsNoTracking()
            .Where(sc => studentIds.Contains(sc.StudentId)
                && (sc.Status == "Active" || sc.Status == "Dropped" || sc.Status == "Completed"));

        if (classId.HasValue)
            q = q.Where(sc => sc.ClassId == classId.Value);

        var rows = await q
            .Select(sc => new { sc.StudentId, sc.ClassId, sc.Status, sc.RegisteredAt, StudentStatus = sc.Student.Status, sc.Student.ReservedDate })
            .ToListAsync();

        return await BuildWindowsAsync(db, rows.Select(r => (r.StudentId, r.ClassId, r.Status, r.RegisteredAt, r.StudentStatus, r.ReservedDate)).ToList());
    }

    private static async Task<List<EnrollmentWindow>> BuildWindowsAsync(
        RoxyDbContext db,
        List<(int StudentId, int ClassId, string Status, DateTime RegisteredAt, string StudentStatus, DateOnly? ReservedDate)> rows)
    {
        if (rows.Count == 0) return [];

        var endedRows = rows.Where(r => r.Status != "Active").ToList();
        var maxDateByPair = new Dictionary<(int StudentId, int ClassId), DateOnly>();

        if (endedRows.Count > 0)
        {
            var studentIds = endedRows.Select(r => r.StudentId).Distinct().ToList();
            var classIds = endedRows.Select(r => r.ClassId).Distinct().ToList();

            var attMax = await db.Attendances
                .AsNoTracking()
                .Where(a => studentIds.Contains(a.StudentId) && classIds.Contains(a.ClassId))
                .GroupBy(a => new { a.StudentId, a.ClassId })
                .Select(g => new { g.Key.StudentId, g.Key.ClassId, MaxDate = g.Max(x => x.Schedule.StudyDate) })
                .ToListAsync();

            foreach (var item in attMax)
                UpdateMax(maxDateByPair, (item.StudentId, item.ClassId), item.MaxDate);

            var evalMax = await db.SessionEvaluations
                .AsNoTracking()
                .Where(e => studentIds.Contains(e.StudentId) && classIds.Contains(e.Schedule.ClassId))
                .GroupBy(e => new { e.StudentId, e.Schedule.ClassId })
                .Select(g => new { g.Key.StudentId, g.Key.ClassId, MaxDate = g.Max(x => x.Schedule.StudyDate) })
                .ToListAsync();

            foreach (var item in evalMax)
                UpdateMax(maxDateByPair, (item.StudentId, item.ClassId), item.MaxDate);

            var leaveMax = await db.LeaveRequests
                .AsNoTracking()
                .Where(lr => lr.StudentId != null && lr.ClassId != null
                    && studentIds.Contains(lr.StudentId.Value) && classIds.Contains(lr.ClassId.Value))
                .GroupBy(lr => new { StudentId = lr.StudentId!.Value, ClassId = lr.ClassId!.Value })
                .Select(g => new { g.Key.StudentId, g.Key.ClassId, MaxDate = g.Max(x => x.LeaveDate) })
                .ToListAsync();

            foreach (var item in leaveMax)
                UpdateMax(maxDateByPair, (item.StudentId, item.ClassId), item.MaxDate);

            var hwCreatedDates = await db.HomeworkSubmissions
                .AsNoTracking()
                .Where(hs => studentIds.Contains(hs.StudentId) && classIds.Contains(hs.ClassId))
                .Select(hs => new { hs.StudentId, hs.ClassId, hs.Homework.CreatedAt })
                .ToListAsync();

            foreach (var item in hwCreatedDates)
                UpdateMax(maxDateByPair, (item.StudentId, item.ClassId), GetVnDate(item.CreatedAt));
        }

        return rows.Select(r =>
        {
            var startDate = GetVnDate(r.RegisteredAt);
            DateOnly? endDate = null;
            if (r.Status != "Active")
            {
                endDate = maxDateByPair.TryGetValue((r.StudentId, r.ClassId), out var maxDate) && maxDate >= startDate
                    ? maxDate
                    : startDate;
            }
            else if (r.StudentStatus == "Reserved")
            {
                var pauseDate = r.ReservedDate ?? GetVnDate(DateTime.UtcNow);
                endDate = pauseDate.AddDays(-1);
            }
            return new EnrollmentWindow(r.StudentId, r.ClassId, r.Status, startDate, endDate);
        }).ToList();
    }

    private static void UpdateMax(
        Dictionary<(int StudentId, int ClassId), DateOnly> map,
        (int StudentId, int ClassId) key,
        DateOnly candidate)
    {
        if (!map.TryGetValue(key, out var existing) || candidate > existing)
        {
            map[key] = candidate;
        }
    }
}
