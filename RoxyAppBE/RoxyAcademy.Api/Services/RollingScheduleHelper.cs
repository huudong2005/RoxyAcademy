using System.Data;
using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using RoxyAcademy.Api.Data;
using RoxyAcademy.Api.Models;

namespace RoxyAcademy.Api.Services;

/// <summary>
/// Tự nối lịch học cuốn chiếu 3 tháng cho các lớp có mẫu lịch tự động và EndDate == null.
/// </summary>
public static class RollingScheduleHelper
{
    private const string RollingLockResource = "RoxyAcademy_RollingSchedule";
    private const int RollingLockTimeoutMs = 5000;

    private sealed record RoomSlotEntry(int ClassId, string ClassName, TimeOnly StartTime, TimeOnly EndTime);

    private static void AddParameter(DbCommand cmd, string name, object value, DbType dbType)
    {
        var param = cmd.CreateParameter();
        param.ParameterName = name;
        param.Value = value;
        param.DbType = dbType;
        cmd.Parameters.Add(param);
    }

    private static async Task<int> AcquireRollingLockAsync(
        RoxyDbContext db,
        IDbContextTransaction tx,
        CancellationToken cancellationToken)
    {
        await using var cmd = db.Database.GetDbConnection().CreateCommand();
        cmd.CommandText = "sp_getapplock";
        cmd.CommandType = CommandType.StoredProcedure;
        cmd.Transaction = tx.GetDbTransaction();

        var returnParam = cmd.CreateParameter();
        returnParam.Direction = ParameterDirection.ReturnValue;
        returnParam.DbType = DbType.Int32;
        cmd.Parameters.Add(returnParam);

        AddParameter(cmd, "@Resource", RollingLockResource, DbType.String);
        AddParameter(cmd, "@LockMode", "Exclusive", DbType.String);
        AddParameter(cmd, "@LockOwner", "Transaction", DbType.String);
        AddParameter(cmd, "@LockTimeout", RollingLockTimeoutMs, DbType.Int32);

        await cmd.ExecuteNonQueryAsync(cancellationToken);
        return returnParam.Value is int result ? result : Convert.ToInt32(returnParam.Value);
    }

    private static async Task SafeRollbackAsync(IDbContextTransaction tx)
    {
        try
        {
            await tx.RollbackAsync();
        }
        catch
        {
            // Ignore rollback errors when connection/transaction is already closed or faulted.
        }
    }

    public static async Task<HashSet<DateOnly>> GetHolidayDatesAsync(
        RoxyDbContext db,
        DateOnly start,
        DateOnly end,
        CancellationToken cancellationToken = default)
    {
        var holidays = await db.Holidays
            .AsNoTracking()
            .Where(h => h.StartDate <= end && h.EndDate >= start)
            .Select(h => new { h.StartDate, h.EndDate })
            .ToListAsync(cancellationToken);

        var dates = new HashSet<DateOnly>();
        foreach (var h in holidays)
        {
            var from = h.StartDate > start ? h.StartDate : start;
            var to = h.EndDate < end ? h.EndDate : end;
            for (var d = from; d <= to; d = d.AddDays(1))
            {
                dates.Add(d);
            }
        }

        return dates;
    }

    public static async Task<int> EnsureRollingSchedulesAsync(
        RoxyDbContext db,
        ILogger logger,
        CancellationToken cancellationToken = default)
    {
        var strategy = db.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            await using var tx = await db.Database.BeginTransactionAsync(cancellationToken);
            try
            {
                var lockResult = await AcquireRollingLockAsync(db, tx, cancellationToken);
                if (lockResult < 0)
                {
                    await SafeRollbackAsync(tx);
                    logger.LogInformation(
                        "Rolling schedule skipped: could not acquire lock {Resource} within {TimeoutMs}ms (result={LockResult}).",
                        RollingLockResource,
                        RollingLockTimeoutMs,
                        lockResult);
                    return 0;
                }

                // Clear tracked entities from any prior queries on this DbContext so all reads after lock acquisition come fresh from DB.
                db.ChangeTracker.Clear();

                var insertedCount = await EnsureRollingSchedulesCoreAsync(db, logger, cancellationToken);
                await tx.CommitAsync(cancellationToken);
                return insertedCount;
            }
            catch (OperationCanceledException)
            {
                await SafeRollbackAsync(tx);
                throw;
            }
            catch (Exception ex)
            {
                await SafeRollbackAsync(tx);
                logger.LogWarning(ex, "Rolling schedule failed while acquiring lock or extending schedules; skipping.");
                return 0;
            }
        });
    }

    private static async Task<int> EnsureRollingSchedulesCoreAsync(
        RoxyDbContext db,
        ILogger logger,
        CancellationToken cancellationToken)
    {
        await ClassStatusSyncHelper.SyncClassStatusesAsync(db, cancellationToken);

        var today = ScheduleShifts.GetVietnamToday();
        var targetEndDate = today.AddMonths(3);

        var eligibleClasses = await db.Classes
            .AsNoTracking()
            .Where(c =>
                (c.Status == "Upcoming" || c.Status == "Ongoing") &&
                c.EndDate == null &&
                c.StartDate != null &&
                c.StartDate <= targetEndDate &&
                c.ScheduleDays != null &&
                c.ScheduleDays != "")
            .ToListAsync(cancellationToken);

        if (eligibleClasses.Count == 0)
            return 0;

        var parsedClasses = new List<(Class Class, List<int> Days, DateOnly GenStart, string? TrimmedRoom)>();
        foreach (var cls in eligibleClasses)
        {
            if (!ScheduleShifts.TryParseDays(cls.ScheduleDays, out var days, out _, out _) || days.Count == 0)
                continue;

            var genStart = cls.StartDate!.Value > today ? cls.StartDate.Value : today;
            if (genStart > targetEndDate)
                continue;

            var trimmedRoom = string.IsNullOrWhiteSpace(cls.Room) ? null : cls.Room.Trim();
            parsedClasses.Add((cls, days, genStart, trimmedRoom));
        }

        if (parsedClasses.Count == 0)
            return 0;

        var minGenStart = parsedClasses.Min(x => x.GenStart);
        var holidayDates = await GetHolidayDatesAsync(db, minGenStart, targetEndDate, cancellationToken);

        var classIds = parsedClasses.Select(x => x.Class.Id).ToList();
        var existingRows = await db.Schedules
            .AsNoTracking()
            .Where(s => classIds.Contains(s.ClassId) && s.StudyDate >= minGenStart && s.StudyDate <= targetEndDate)
            .Select(s => new { s.ClassId, s.StudyDate })
            .ToListAsync(cancellationToken);

        var existingByClass = existingRows
            .GroupBy(r => r.ClassId)
            .ToDictionary(g => g.Key, g => g.Select(x => x.StudyDate).ToHashSet());

        var candidatesByClass = new List<(Class Class, string? TrimmedRoom, List<Schedule> Candidates)>();
        foreach (var item in parsedClasses)
        {
            var skipDates = new HashSet<DateOnly>(holidayDates);
            if (existingByClass.TryGetValue(item.Class.Id, out var classDates))
                skipDates.UnionWith(classDates);

            var candidates = ScheduleShifts.BuildTemplateSchedules(
                item.Class.Id,
                item.GenStart,
                targetEndDate,
                item.Days,
                item.Class.ScheduleShift,
                item.Class.WeekendShift,
                item.TrimmedRoom,
                skipDates);

            if (candidates.Count > 0)
                candidatesByClass.Add((item.Class, item.TrimmedRoom, candidates));
        }

        if (candidatesByClass.Count == 0)
            return 0;

        var roomCandidates = candidatesByClass
            .Where(x => !string.IsNullOrWhiteSpace(x.TrimmedRoom))
            .ToList();

        var roomLookup = new Dictionary<(int BranchId, string NormalizedRoom, DateOnly StudyDate), List<RoomSlotEntry>>();
        if (roomCandidates.Count > 0)
        {
            var branchIds = roomCandidates.Select(x => x.Class.BranchId).Distinct().ToList();
            var minCandidateDate = roomCandidates.Min(x => x.Candidates.Min(s => s.StudyDate));
            var maxCandidateDate = roomCandidates.Max(x => x.Candidates.Max(s => s.StudyDate));

            var existingRoomSchedules = await db.Schedules
                .AsNoTracking()
                .Include(s => s.Class)
                .Where(s =>
                    branchIds.Contains(s.Class.BranchId) &&
                    s.Status != "Cancelled" &&
                    s.Room != null &&
                    s.Room != "" &&
                    s.StudyDate >= minCandidateDate &&
                    s.StudyDate <= maxCandidateDate)
                .Select(s => new
                {
                    s.Class.BranchId,
                    s.ClassId,
                    s.Class.ClassName,
                    s.StudyDate,
                    s.StartTime,
                    s.EndTime,
                    s.Room
                })
                .ToListAsync(cancellationToken);

            foreach (var s in existingRoomSchedules)
            {
                var key = (s.BranchId, s.Room!.Trim().ToLowerInvariant(), s.StudyDate);
                if (!roomLookup.TryGetValue(key, out var list))
                {
                    list = [];
                    roomLookup[key] = list;
                }
                list.Add(new RoomSlotEntry(s.ClassId, s.ClassName, s.StartTime, s.EndTime));
            }
        }

        var toInsert = new List<Schedule>();
        foreach (var (cls, trimmedRoom, candidates) in candidatesByClass)
        {
            if (string.IsNullOrWhiteSpace(trimmedRoom))
            {
                toInsert.AddRange(candidates);
                continue;
            }

            var normalizedRoom = trimmedRoom.ToLowerInvariant();
            foreach (var candidate in candidates)
            {
                var key = (cls.BranchId, normalizedRoom, candidate.StudyDate);
                if (roomLookup.TryGetValue(key, out var sameDay))
                {
                    var conflict = sameDay.FirstOrDefault(other =>
                        other.ClassId != cls.Id &&
                        candidate.StartTime < other.EndTime &&
                        other.StartTime < candidate.EndTime);

                    if (conflict != null)
                    {
                        logger.LogWarning(
                            "Rolling schedule skipped session for class {ClassId} ({ClassName}) on {StudyDate} ({StartTime}-{EndTime}) due to room conflict in {Room} with class {ConflictClassName}.",
                            cls.Id,
                            cls.ClassName,
                            candidate.StudyDate,
                            candidate.StartTime,
                            candidate.EndTime,
                            trimmedRoom,
                            conflict.ClassName);
                        continue;
                    }
                }
                else
                {
                    sameDay = [];
                    roomLookup[key] = sameDay;
                }

                sameDay.Add(new RoomSlotEntry(cls.Id, cls.ClassName, candidate.StartTime, candidate.EndTime));
                toInsert.Add(candidate);
            }
        }

        if (toInsert.Count > 0)
        {
            db.Schedules.AddRange(toInsert);
            await db.SaveChangesAsync(cancellationToken);
        }

        return toInsert.Count;
    }
}
