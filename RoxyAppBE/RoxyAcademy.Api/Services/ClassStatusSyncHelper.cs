using Microsoft.EntityFrameworkCore;
using RoxyAcademy.Api.Data;

namespace RoxyAcademy.Api.Services;

/// <summary>
/// Đồng bộ trạng thái lớp học theo ngày Việt Nam (UTC+7):
/// Upcoming -> Ongoing (khi today >= StartDate) và Ongoing -> Finished (khi today > EndDate).
/// </summary>
public static class ClassStatusSyncHelper
{
    public static async Task<int> SyncClassStatusesAsync(
        RoxyDbContext db,
        CancellationToken cancellationToken = default)
    {
        var today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));

        var candidates = await db.Classes
            .Where(c =>
                (c.Status == "Upcoming" && c.StartDate != null && c.StartDate <= today) ||
                (c.Status == "Ongoing" && c.EndDate != null && c.EndDate < today))
            .ToListAsync(cancellationToken);

        if (candidates.Count == 0)
        {
            return 0;
        }

        var nowUtc = DateTime.UtcNow;
        var updatedCount = 0;

        foreach (var cls in candidates)
        {
            var oldStatus = cls.Status;

            if (cls.Status == "Upcoming" && cls.StartDate.HasValue && today >= cls.StartDate.Value)
            {
                cls.Status = "Ongoing";
            }

            if (cls.Status == "Ongoing" && cls.EndDate.HasValue && today > cls.EndDate.Value)
            {
                cls.Status = "Finished";
            }

            if (cls.Status != oldStatus)
            {
                cls.UpdatedAt = nowUtc;
                updatedCount++;
            }
        }

        if (updatedCount > 0)
        {
            await db.SaveChangesAsync(cancellationToken);
        }

        return updatedCount;
    }
}
