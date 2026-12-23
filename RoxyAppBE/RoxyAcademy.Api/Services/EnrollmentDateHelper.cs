namespace RoxyAcademy.Api.Services;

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
}
