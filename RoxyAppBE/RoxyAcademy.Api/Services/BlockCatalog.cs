using Microsoft.EntityFrameworkCore;
using RoxyAcademy.Api.Data;

namespace RoxyAcademy.Api.Services;

/// <summary>
/// Danh mục và helper xử lý mã khối (Blocks) dùng cho khóa học, lớp học và thống kê.
/// </summary>
public static class BlockCatalog
{
    public static readonly IReadOnlyList<(string Code, string Name)> All =
    [
        ("A", "Học tập"),
        ("B", "Nền tảng"),
        ("C", "Năng khiếu"),
        ("D", "Học thử"),
        ("E", "GD đặc biệt")
    ];

    private static readonly Dictionary<string, string> FallbackNameMap =
        All.ToDictionary(x => x.Code, x => x.Name, StringComparer.OrdinalIgnoreCase);

    public static string? GetName(string? blockCode, IReadOnlyDictionary<string, string>? dbNameMap = null)
    {
        if (string.IsNullOrWhiteSpace(blockCode)) return null;
        var code = blockCode.Trim();
        if (dbNameMap != null && dbNameMap.TryGetValue(code, out var dbName))
            return dbName;
        return FallbackNameMap.TryGetValue(code, out var fallbackName) ? fallbackName : null;
    }

    public static string? NormalizeOrNull(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return null;
        var code = raw.Trim().ToUpperInvariant();
        return code.Length <= 10 ? code : null;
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

        var code = trimmed.ToUpperInvariant();
        if (code.Length > 10 || code.Any(char.IsWhiteSpace))
        {
            error = "Mã khối lọc không hợp lệ (tối đa 10 ký tự, không chứa khoảng trắng).";
            return false;
        }

        filterCode = code;
        return true;
    }

    public static async Task<Dictionary<string, string>> GetNameMapAsync(
        RoxyDbContext db,
        CancellationToken ct = default)
    {
        var blocks = await db.Blocks
            .AsNoTracking()
            .Select(b => new { b.Code, b.Name })
            .ToListAsync(ct);

        var map = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var b in blocks)
        {
            map[b.Code.Trim()] = b.Name;
        }
        return map;
    }

    public static async Task<(bool IsValid, string? NormalizedCode, string? Error)> ValidateForWriteAsync(
        RoxyDbContext db,
        string? rawBlockCode,
        string? currentAssignedCode = null,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(rawBlockCode))
            return (true, null, null);

        var code = rawBlockCode.Trim().ToUpperInvariant();
        if (code.Length > 10 || code.Any(char.IsWhiteSpace))
            return (false, null, "Mã khối tối đa 10 ký tự và không chứa khoảng trắng.");

        var block = await db.Blocks
            .AsNoTracking()
            .FirstOrDefaultAsync(b => b.Code == code, ct);

        if (block == null)
            return (false, null, $"Mã khối '{code}' không tồn tại trong danh mục khối.");

        var isSameAsCurrent = !string.IsNullOrWhiteSpace(currentAssignedCode) &&
                              string.Equals(code, currentAssignedCode.Trim(), StringComparison.OrdinalIgnoreCase);

        if (!block.IsActive && !isSameAsCurrent)
            return (false, null, $"Khối '{code}' ({block.Name}) đang bị ẩn, không thể gán mới.");

        return (true, block.Code, null);
    }

    public static async Task<List<(string Code, string Name)>> GetOrderedBlocksForStatsAsync(
        RoxyDbContext db,
        IEnumerable<string?> usedCodesInRows,
        CancellationToken ct = default)
    {
        var usedSet = usedCodesInRows
            .Where(c => !string.IsNullOrWhiteSpace(c))
            .Select(c => c!.Trim())
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        var blocks = await db.Blocks
            .AsNoTracking()
            .OrderBy(b => b.SortOrder)
            .ThenBy(b => b.Code)
            .Select(b => new { b.Code, b.Name, b.IsActive })
            .ToListAsync(ct);

        return blocks
            .Where(b => b.IsActive || usedSet.Contains(b.Code))
            .Select(b => (b.Code, b.Name))
            .ToList();
    }
}
