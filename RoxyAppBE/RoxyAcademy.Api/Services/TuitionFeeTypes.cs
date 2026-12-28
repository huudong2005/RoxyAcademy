namespace RoxyAcademy.Api.Services;

public static class TuitionFeeTypes
{
    public const string Tuition = "Tuition";
    public const string Material = "Material";
    public const string Uniform = "Uniform";
    public const string Other = "Other";

    public static readonly string[] All = [Tuition, Material, Uniform, Other];

    public static bool TryNormalize(string? value, out string normalized)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            normalized = Tuition;
            return true;
        }

        var trimmed = value.Trim();
        foreach (var item in All)
        {
            if (string.Equals(item, trimmed, StringComparison.OrdinalIgnoreCase))
            {
                normalized = item;
                return true;
            }
        }

        normalized = string.Empty;
        return false;
    }

    public static string GetDisplayName(string? feeType) => feeType switch
    {
        Tuition => "Học phí",
        Material => "Tài liệu",
        Uniform => "Trang phục",
        Other => "Khác",
        _ => "Học phí"
    };

    public static DateOnly ComputeDueDate(int year, int month, int tuitionDueDay)
    {
        var clampedDay = Math.Clamp(tuitionDueDay, 1, DateTime.DaysInMonth(year, month));
        return new DateOnly(year, month, clampedDay);
    }
}
