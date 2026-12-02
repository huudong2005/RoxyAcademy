namespace RoxyAcademy.Api.Services;

public sealed record ShiftSlot(string Code, TimeOnly Start, TimeOnly End);

/// <summary>
/// Single source of truth for class schedule shifts (weekday vs weekend).
/// </summary>
public static class ScheduleShifts
{
    public static readonly IReadOnlyList<ShiftSlot> Weekday =
    [
        new("Ca1", new TimeOnly(17, 0), new TimeOnly(18, 30)),
        new("Ca2", new TimeOnly(18, 30), new TimeOnly(20, 0)),
    ];

    public static readonly IReadOnlyList<ShiftSlot> Weekend =
    [
        new("Ca1", new TimeOnly(9, 0), new TimeOnly(10, 30)),
        new("Ca2", new TimeOnly(10, 30), new TimeOnly(12, 0)),
        new("Ca3", new TimeOnly(14, 0), new TimeOnly(15, 30)),
        new("Ca4", new TimeOnly(15, 30), new TimeOnly(17, 0)),
    ];

    private static readonly string[] ValidShiftCodes = ["Ca1", "Ca2", "Ca3", "Ca4"];

    public static int ToIsoDayOfWeek(DayOfWeek day) =>
        day == DayOfWeek.Sunday ? 7 : (int)day;

    public static ShiftSlot? GetSlot(string? shiftCode, int isoDayOfWeek)
    {
        if (string.IsNullOrWhiteSpace(shiftCode)) return null;
        var list = isoDayOfWeek is >= 1 and <= 5 ? Weekday
            : isoDayOfWeek is 6 or 7 ? Weekend
            : null;
        return list?.FirstOrDefault(s => string.Equals(s.Code, shiftCode.Trim(), StringComparison.OrdinalIgnoreCase));
    }

    public static bool TryParseDays(string? scheduleDays, out List<int> days, out string? normalizedDays, out string? error)
    {
        days = [];
        normalizedDays = null;
        error = null;

        if (string.IsNullOrWhiteSpace(scheduleDays))
            return true;

        var parts = scheduleDays.Split(',', StringSplitOptions.TrimEntries);
        var set = new SortedSet<int>();
        foreach (var part in parts)
        {
            if (!int.TryParse(part, out var d) || d < 1 || d > 7)
            {
                error = "Ngày học mẫu không hợp lệ (chỉ nhận các thứ theo chuẩn ISO 1..7 cách nhau bởi dấu phẩy).";
                return false;
            }
            set.Add(d);
        }

        if (set.Count == 0)
        {
            error = "Vui lòng chọn ít nhất một ngày học trong tuần.";
            return false;
        }

        days = [.. set];
        normalizedDays = string.Join(",", days);
        return true;
    }

    public static bool TryNormalizeShift(string? shiftCode, out string? normalizedShift, out string? error)
    {
        normalizedShift = null;
        error = null;

        if (string.IsNullOrWhiteSpace(shiftCode))
        {
            error = "Vui lòng chọn ca học khi đã chọn ngày học mẫu.";
            return false;
        }

        var match = ValidShiftCodes.FirstOrDefault(c =>
            string.Equals(c, shiftCode.Trim(), StringComparison.OrdinalIgnoreCase));

        if (match == null)
        {
            error = "Ca học không hợp lệ (chỉ nhận Ca1, Ca2, Ca3, Ca4).";
            return false;
        }

        normalizedShift = match;
        return true;
    }

    public static bool TryValidateTemplate(
        string? scheduleDays,
        string? scheduleShift,
        DateOnly? startDate,
        DateOnly? endDate,
        out List<int> days,
        out string? normalizedDays,
        out string? normalizedShift,
        out string? error)
    {
        normalizedShift = null;
        if (!TryParseDays(scheduleDays, out days, out normalizedDays, out error))
            return false;

        if (days.Count == 0)
        {
            // No template provided
            return true;
        }

        if (!TryNormalizeShift(scheduleShift, out normalizedShift, out error))
            return false;

        if (!startDate.HasValue || !endDate.HasValue)
        {
            error = "Ngày bắt đầu và ngày kết thúc là bắt buộc khi xếp lịch học tự động.";
            return false;
        }

        if (endDate.Value < startDate.Value)
        {
            error = "Ngày kết thúc không được trước ngày bắt đầu.";
            return false;
        }

        foreach (var day in days)
        {
            if (GetSlot(normalizedShift, day) == null)
            {
                var dayLabel = day == 7 ? "CN" : $"T{day + 1}";
                error = $"Ca {normalizedShift} không áp dụng cho {dayLabel} (T2-T6 chỉ có Ca1, Ca2; T7-CN có Ca1-Ca4).";
                return false;
            }
        }

        return true;
    }
}
