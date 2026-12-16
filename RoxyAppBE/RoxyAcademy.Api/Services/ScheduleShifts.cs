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

    /// <summary>
    /// Lấy khung giờ theo thứ (ISO 1..7) với ca ngày thường và ca cuối tuần tách riêng.
    /// Tương thích ngược: nếu là T7/CN mà weekendShift rỗng/null, fallback về weekdayShift của lớp cũ.
    /// </summary>
    public static ShiftSlot? GetSlotForDay(string? weekdayShift, string? weekendShift, int isoDayOfWeek)
    {
        if (isoDayOfWeek is >= 1 and <= 5)
            return GetSlot(weekdayShift, isoDayOfWeek);

        if (isoDayOfWeek is 6 or 7)
        {
            var effectiveWeekendShift = !string.IsNullOrWhiteSpace(weekendShift) ? weekendShift : weekdayShift;
            return GetSlot(effectiveWeekendShift, isoDayOfWeek);
        }

        return null;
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
        string? weekendShift,
        DateOnly? startDate,
        DateOnly? endDate,
        out List<int> days,
        out string? normalizedDays,
        out string? normalizedWeekdayShift,
        out string? normalizedWeekendShift,
        out string? error)
    {
        normalizedWeekdayShift = null;
        normalizedWeekendShift = null;
        if (!TryParseDays(scheduleDays, out days, out normalizedDays, out error))
            return false;

        if (days.Count == 0)
        {
            // No template provided
            return true;
        }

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

        var hasWeekday = days.Any(d => d is >= 1 and <= 5);
        var hasWeekend = days.Any(d => d is 6 or 7);

        if (hasWeekday)
        {
            if (string.IsNullOrWhiteSpace(scheduleShift))
            {
                error = "Vui lòng chọn ca học ngày thường (Ca1 hoặc Ca2) khi lớp có lịch từ Thứ 2 đến Thứ 6.";
                return false;
            }

            var weekdaySlot = Weekday.FirstOrDefault(s =>
                string.Equals(s.Code, scheduleShift.Trim(), StringComparison.OrdinalIgnoreCase));
            if (weekdaySlot == null)
            {
                error = "Ca học ngày thường không hợp lệ (Thứ 2 - Thứ 6 chỉ áp dụng Ca1 hoặc Ca2).";
                return false;
            }

            normalizedWeekdayShift = weekdaySlot.Code;
        }

        if (hasWeekend)
        {
            if (string.IsNullOrWhiteSpace(weekendShift))
            {
                error = "Vui lòng chọn ca học cuối tuần (Ca1, Ca2, Ca3 hoặc Ca4) khi lớp có lịch Thứ 7 hoặc Chủ nhật.";
                return false;
            }

            var weekendSlot = Weekend.FirstOrDefault(s =>
                string.Equals(s.Code, weekendShift.Trim(), StringComparison.OrdinalIgnoreCase));
            if (weekendSlot == null)
            {
                error = "Ca học cuối tuần không hợp lệ (Thứ 7 - Chủ nhật chỉ áp dụng Ca1, Ca2, Ca3 hoặc Ca4).";
                return false;
            }

            normalizedWeekendShift = weekendSlot.Code;
        }

        return true;
    }
}
