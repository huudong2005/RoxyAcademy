namespace RoxyAcademy.Api.Services;

/// <summary>
/// Danh mục nhãn khối (A–E) dùng cho khóa học và lớp học.
/// </summary>
public static class BlockCatalog
{
    public static readonly IReadOnlyList<(string Code, string Name)> All =
    [
        ("A", "Học tập"),
        ("B", "Kỹ năng nền tảng"),
        ("C", "Năng khiếu"),
        ("D", "Học thử"),
        ("E", "Kỹ năng sống và giáo dục đặc biệt")
    ];

    private static readonly Dictionary<string, string> NameMap =
        All.ToDictionary(x => x.Code, x => x.Name, StringComparer.OrdinalIgnoreCase);

    public static string? GetName(string? blockCode)
    {
        if (string.IsNullOrWhiteSpace(blockCode)) return null;
        return NameMap.TryGetValue(blockCode.Trim(), out var name) ? name : null;
    }

    public static string? NormalizeOrNull(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return null;
        var code = raw.Trim().ToUpperInvariant();
        return NameMap.ContainsKey(code) ? code : null;
    }

    public static bool TryNormalize(string? raw, out string? normalized, out string? error)
    {
        if (string.IsNullOrWhiteSpace(raw))
        {
            normalized = null;
            error = null;
            return true;
        }

        var code = raw.Trim().ToUpperInvariant();
        if (!NameMap.ContainsKey(code))
        {
            normalized = null;
            error = "Nhãn khối chỉ nhận giá trị A, B, C, D, E hoặc để trống.";
            return false;
        }

        normalized = code;
        error = null;
        return true;
    }

    public static bool TryParseFilter(
        string? raw,
        out string? filterCode,
        out bool isUnassigned,
        out string? error)
    {
        filterCode = null;
        isUnassigned = false;
        error = null;

        if (string.IsNullOrWhiteSpace(raw))
            return true;

        var trimmed = raw.Trim();
        if (trimmed.Equals("unassigned", StringComparison.OrdinalIgnoreCase) ||
            trimmed.Equals("none", StringComparison.OrdinalIgnoreCase) ||
            trimmed.Equals("null", StringComparison.OrdinalIgnoreCase))
        {
            isUnassigned = true;
            return true;
        }

        if (!TryNormalize(trimmed, out filterCode, out error))
            return false;

        return true;
    }
}
