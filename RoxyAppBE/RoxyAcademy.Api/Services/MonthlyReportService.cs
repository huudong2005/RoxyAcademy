using Microsoft.EntityFrameworkCore;
using RoxyAcademy.Api.Data;
using RoxyAcademy.Api.Dtos;

namespace RoxyAcademy.Api.Services;

public interface IMonthlyReportService
{
    Task<(MonthlyReportDto? Report, string? ErrorMessage, int? ErrorStatusCode)> BuildMonthlyReportAsync(
        DateOnly monthStart,
        int? effectiveBranchId);
}

public class MonthlyReportService(RoxyDbContext db) : IMonthlyReportService
{
    private sealed record ShiftDefinition(string Code, string Name, string TimeRange);

    private static readonly IReadOnlyList<ShiftDefinition> StandardShifts =
    [
        CreateShiftDef("T1", "Ca tối 1", ScheduleShifts.GetSlot("T1", 1)!),
        CreateShiftDef("T2", "Ca tối 2", ScheduleShifts.GetSlot("T2", 1)!),
        CreateShiftDef("C1", "Ca chiều 1", ScheduleShifts.GetSlot("C1", 6)!),
        CreateShiftDef("C2", "Ca chiều 2", ScheduleShifts.GetSlot("C2", 6)!),
    ];

    private static readonly IReadOnlyList<ShiftDefinition> LegacyShifts =
    [
        new("S1", "Ca sáng 1 (cũ)", "09:00 - 10:30"),
        new("S2", "Ca sáng 2 (cũ)", "10:30 - 12:00"),
    ];

    private static ShiftDefinition CreateShiftDef(string code, string name, ShiftSlot slot) =>
        new(code, name, $"{slot.Start:HH:mm} - {slot.End:HH:mm}");

    public async Task<(MonthlyReportDto? Report, string? ErrorMessage, int? ErrorStatusCode)> BuildMonthlyReportAsync(
        DateOnly monthStart,
        int? effectiveBranchId)
    {
        var branchScopeLabel = "Tất cả cơ sở";
        if (effectiveBranchId.HasValue)
        {
            var branchName = await db.Branches
                .AsNoTracking()
                .Where(b => b.Id == effectiveBranchId.Value)
                .Select(b => b.BranchName)
                .FirstOrDefaultAsync();

            if (branchName == null)
                return (null, "Không tìm thấy cơ sở.", StatusCodes.Status404NotFound);

            branchScopeLabel = branchName;
        }

        var vnNow = DateTime.UtcNow.AddHours(7);
        var monthEnd = monthStart.AddMonths(1).AddDays(-1);
        var monthStartUtc = EnrollmentDateHelper.GetVnDateStartUtc(monthStart);
        var nextMonthStartUtc = EnrollmentDateHelper.GetEnrollmentCutoffUtc(monthEnd);

        var activeStudents = await ComputeActiveStudentsAsync(monthStart, monthEnd, nextMonthStartUtc, effectiveBranchId);
        var movements = await ComputeMovementsAsync(monthStart, monthEnd, monthStartUtc, nextMonthStartUtc, effectiveBranchId);
        var revenue = await ComputeRevenueAsync(monthStart.Month, monthStart.Year, effectiveBranchId);
        var missingData = await ComputeMissingDataAsync(effectiveBranchId);

        var report = new MonthlyReportDto(
            Month: monthStart.ToString("yyyy-MM"),
            BranchId: effectiveBranchId,
            BranchScopeLabel: branchScopeLabel,
            GeneratedAtVn: vnNow,
            ActiveStudents: activeStudents,
            Movements: movements,
            Revenue: revenue,
            MissingData: missingData
        );

        return (report, null, null);
    }

    private async Task<MonthlyReportActiveStudentsDto> ComputeActiveStudentsAsync(
        DateOnly monthStart,
        DateOnly monthEnd,
        DateTime monthEndCutoffUtc,
        int? branchId)
    {
        var enrollmentsQ = db.StudentClasses
            .AsNoTracking()
            .Where(sc => sc.Status == "Active"
                && sc.RegisteredAt < monthEndCutoffUtc
                && (sc.Student.Status == "Active" || sc.Student.Status == "Trial")
                && sc.Class.Status != "Cancelled"
                && (sc.Class.StartDate == null || sc.Class.StartDate <= monthEnd)
                && (sc.Class.EndDate == null || sc.Class.EndDate >= monthStart));

        if (branchId.HasValue)
        {
            enrollmentsQ = enrollmentsQ.Where(sc => sc.Student.BranchId == branchId.Value && sc.Class.BranchId == branchId.Value);
        }

        var rows = await enrollmentsQ
            .Select(sc => new
            {
                sc.StudentId,
                sc.ClassId,
                sc.Class.BlockCode,
                sc.Class.TeacherId,
                TeacherName = sc.Class.User != null ? sc.Class.User.FullName : null,
                sc.Class.ScheduleShift,
                sc.Class.WeekendShift
            })
            .ToListAsync();

        var totalDistinct = rows.Select(r => r.StudentId).Distinct().Count();

        var blockDefs = await BlockCatalog.GetOrderedBlocksForStatsAsync(db, rows.Select(r => r.BlockCode));

        var byBlock = blockDefs
            .Select(b => new MonthlyReportBlockStatDto(
                b.Code,
                b.Name,
                rows.Where(r => string.Equals(r.BlockCode?.Trim(), b.Code, StringComparison.OrdinalIgnoreCase))
                    .Select(r => r.StudentId)
                    .Distinct()
                    .Count()))
            .ToList();

        var unassignedBlockCount = rows
            .Where(r => string.IsNullOrWhiteSpace(r.BlockCode))
            .Select(r => r.StudentId)
            .Distinct()
            .Count();

        byBlock.Add(new MonthlyReportBlockStatDto("Unassigned", "Chưa phân khối", unassignedBlockCount));

        var byTeacher = rows
            .GroupBy(r => new
            {
                r.TeacherId,
                TeacherName = string.IsNullOrWhiteSpace(r.TeacherName) ? "Chưa phân công" : r.TeacherName
            })
            .Select(g => new MonthlyReportTeacherStatDto(
                g.Key.TeacherId,
                g.Key.TeacherName,
                g.Select(x => x.StudentId).Distinct().Count(),
                g.Select(x => x.ClassId).Distinct().Count()))
            .OrderByDescending(x => x.StudentCount)
            .ThenBy(x => x.TeacherName)
            .ToList();

        var byShift = StandardShifts
            .Select(shift => new MonthlyReportShiftStatDto(
                shift.Code,
                shift.Name,
                shift.TimeRange,
                rows.Where(r =>
                        string.Equals(r.ScheduleShift?.Trim(), shift.Code, StringComparison.OrdinalIgnoreCase) ||
                        string.Equals(r.WeekendShift?.Trim(), shift.Code, StringComparison.OrdinalIgnoreCase))
                    .Select(r => r.StudentId)
                    .Distinct()
                    .Count()))
            .ToList();

        foreach (var legacy in LegacyShifts)
        {
            var legacyCount = rows.Where(r =>
                    string.Equals(r.ScheduleShift?.Trim(), legacy.Code, StringComparison.OrdinalIgnoreCase) ||
                    string.Equals(r.WeekendShift?.Trim(), legacy.Code, StringComparison.OrdinalIgnoreCase))
                .Select(r => r.StudentId)
                .Distinct()
                .Count();

            if (legacyCount > 0)
                byShift.Add(new MonthlyReportShiftStatDto(legacy.Code, legacy.Name, legacy.TimeRange, legacyCount));
        }

        return new MonthlyReportActiveStudentsDto(
            TotalActiveDistinctStudents: totalDistinct,
            ByBlock: byBlock,
            ByTeacher: byTeacher,
            ByShift: byShift
        );
    }

    private async Task<MonthlyReportMovementsDto> ComputeMovementsAsync(
        DateOnly monthStart,
        DateOnly monthEnd,
        DateTime monthStartUtc,
        DateTime monthEndCutoffUtc,
        int? branchId)
    {
        var studentsQ = db.Students.AsNoTracking();
        if (branchId.HasValue)
            studentsQ = studentsQ.Where(s => s.BranchId == branchId.Value);

        var newRegistrationsCount = await studentsQ.CountAsync(s =>
            s.CreatedAt >= monthStartUtc &&
            s.CreatedAt < monthEndCutoffUtc);

        var newTrialCount = await studentsQ.CountAsync(s =>
            s.TrialStartDate != null &&
            s.TrialStartDate >= monthStart &&
            s.TrialStartDate <= monthEnd);

        var convertedToOfficialCount = await studentsQ.CountAsync(s =>
            s.TrialStartDate != null &&
            s.OfficialStartDate != null &&
            s.OfficialStartDate >= monthStart &&
            s.OfficialStartDate <= monthEnd);

        var trialConversionRate = newTrialCount > 0
            ? Math.Round((decimal)convertedToOfficialCount * 100m / newTrialCount, 1)
            : 0m;

        var reservedCount = await studentsQ.CountAsync(s =>
            s.ReservedDate != null &&
            s.ReservedDate >= monthStart &&
            s.ReservedDate <= monthEnd);

        var droppedCount = await studentsQ.CountAsync(s =>
            s.DroppedDate != null &&
            s.DroppedDate >= monthStart &&
            s.DroppedDate <= monthEnd);

        var endOfMonthActiveCount = await studentsQ.CountAsync(s =>
            s.CreatedAt < monthEndCutoffUtc &&
            s.Status != "NotEnrolled" &&
            (s.DroppedDate == null || s.DroppedDate > monthEnd) &&
            (s.ReservedDate == null || s.ReservedDate > monthEnd));

        return new MonthlyReportMovementsDto(
            NewRegistrationsCount: newRegistrationsCount,
            NewTrialCount: newTrialCount,
            ConvertedToOfficialCount: convertedToOfficialCount,
            TrialConversionRate: trialConversionRate,
            ReservedCount: reservedCount,
            DroppedCount: droppedCount,
            EndOfMonthActiveCount: endOfMonthActiveCount
        );
    }

    private async Task<MonthlyReportRevenueDto> ComputeRevenueAsync(int month, int year, int? branchId)
    {
        var tuitionsQ = db.Tuitions
            .AsNoTracking()
            .Where(t => !t.IsCancelled && t.DueDate.Month == month && t.DueDate.Year == year);

        if (branchId.HasValue)
            tuitionsQ = tuitionsQ.Where(t => t.BranchId == branchId.Value);

        var rows = await tuitionsQ
            .Select(t => new
            {
                t.StudentId,
                t.FeeType,
                NetAmount = t.Amount - t.Discount,
                PaidAmount = t.Payments.Where(p => p.Status == "Confirmed").Sum(p => (decimal?)p.Amount) ?? 0m
            })
            .ToListAsync();

        var normalizedRows = rows.Select(r =>
        {
            var feeType = TuitionFeeTypes.TryNormalize(r.FeeType, out var parsed)
                ? parsed
                : TuitionFeeTypes.Tuition;
            var remaining = Math.Max(0m, r.NetAmount - r.PaidAmount);
            return new
            {
                r.StudentId,
                FeeType = feeType,
                r.NetAmount,
                r.PaidAmount,
                RemainingAmount = remaining
            };
        }).ToList();

        var byFeeType = TuitionFeeTypes.All
            .Select(ft =>
            {
                var matched = normalizedRows.Where(r => r.FeeType == ft).ToList();
                return new MonthlyReportRevenueByTypeDto(
                    FeeType: ft,
                    FeeTypeName: TuitionFeeTypes.GetDisplayName(ft),
                    TotalAmount: matched.Sum(x => x.NetAmount),
                    PaidAmount: matched.Sum(x => x.PaidAmount),
                    RemainingAmount: matched.Sum(x => x.RemainingAmount),
                    Count: matched.Count
                );
            })
            .ToList();

        var byStudent = normalizedRows
            .GroupBy(r => r.StudentId)
            .Select(g => new
            {
                StudentId = g.Key,
                HasRemaining = g.Any(x => x.RemainingAmount > 0m)
            })
            .ToList();

        var unpaidStudentCount = byStudent.Count(x => x.HasRemaining);
        var paidStudentCount = byStudent.Count(x => !x.HasRemaining);

        return new MonthlyReportRevenueDto(
            TotalAmount: normalizedRows.Sum(x => x.NetAmount),
            PaidAmount: normalizedRows.Sum(x => x.PaidAmount),
            RemainingAmount: normalizedRows.Sum(x => x.RemainingAmount),
            TotalCount: normalizedRows.Count,
            PaidStudentCount: paidStudentCount,
            UnpaidStudentCount: unpaidStudentCount,
            ByFeeType: byFeeType
        );
    }

    private async Task<MonthlyReportMissingDataDto> ComputeMissingDataAsync(int? branchId)
    {
        var studentsQ = db.Students
            .AsNoTracking()
            .Where(s => s.Status != "Dropped");

        if (branchId.HasValue)
            studentsQ = studentsQ.Where(s => s.BranchId == branchId.Value);

        var rows = await studentsQ
            .OrderBy(s => s.FullName)
            .ThenBy(s => s.Id)
            .Select(s => new
            {
                s.Id,
                s.FullName,
                s.BranchId,
                BranchName = s.Branch.BranchName,
                s.Status,
                s.Dob,
                s.TrialStartDate,
                s.OfficialStartDate,
                ParentPhone = db.Users.Where(u => u.Id == s.ParentId).Select(u => u.PhoneNumber).FirstOrDefault()
            })
            .ToListAsync();

        var missingParentPhoneCount = 0;
        var missingDateOfBirthCount = 0;
        var missingRegistrationDateCount = 0;
        var missingStudents = new List<MonthlyReportMissingStudentDto>();

        foreach (var s in rows)
        {
            var missingFields = new List<string>(3);

            if (string.IsNullOrWhiteSpace(s.ParentPhone))
            {
                missingParentPhoneCount++;
                missingFields.Add("parentPhone");
            }

            if (s.Dob == null)
            {
                missingDateOfBirthCount++;
                missingFields.Add("dateOfBirth");
            }

            if (s.OfficialStartDate == null && s.TrialStartDate == null)
            {
                missingRegistrationDateCount++;
                missingFields.Add("registrationDate");
            }

            if (missingFields.Count > 0)
            {
                missingStudents.Add(new MonthlyReportMissingStudentDto(
                    StudentId: s.Id,
                    FullName: s.FullName,
                    BranchId: s.BranchId,
                    BranchName: s.BranchName,
                    Status: s.Status,
                    MissingFields: missingFields
                ));
            }
        }

        return new MonthlyReportMissingDataDto(
            MissingParentPhoneCount: missingParentPhoneCount,
            MissingDateOfBirthCount: missingDateOfBirthCount,
            MissingRegistrationDateCount: missingRegistrationDateCount,
            TotalStudentsWithMissingData: missingStudents.Count,
            MissingDataStudents: missingStudents
        );
    }
}
