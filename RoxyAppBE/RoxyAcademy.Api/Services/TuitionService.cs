using Microsoft.EntityFrameworkCore;
using RoxyAcademy.Api.Data;
using RoxyAcademy.Api.Dtos;
using RoxyAcademy.Api.Models;

namespace RoxyAcademy.Api.Services;

public record CreateTuitionResult(
    bool Success,
    int StatusCode,
    string? ErrorMessage = null,
    Tuition? Tuition = null
);

public record CreatePrepaidTuitionServiceResult(
    bool Success,
    int StatusCode,
    string? ErrorMessage = null,
    PrepaidTuitionResultDto? Result = null
);

public interface ITuitionService
{
    Task<CreateTuitionResult> CreateTuitionAsync(
        CreateTuitionRequest req,
        string? actorRole = null,
        int? actorBranchId = null,
        CancellationToken cancellationToken = default);

    Task<CreatePrepaidTuitionServiceResult> CreatePrepaidTuitionsAsync(
        CreatePrepaidTuitionRequest req,
        int actorUserId,
        string? actorRole = null,
        int? actorBranchId = null,
        CancellationToken cancellationToken = default);
}

public class TuitionService(
    RoxyDbContext db,
    ILogger<TuitionService> logger) : ITuitionService
{
    private static readonly string[] ValidPaymentMethods = ["BankTransfer", "Cash", "ZaloPay", "Other"];

    public async Task<CreateTuitionResult> CreateTuitionAsync(
        CreateTuitionRequest req,
        string? actorRole = null,
        int? actorBranchId = null,
        CancellationToken cancellationToken = default)
    {
        if (!TuitionFeeTypes.TryNormalize(req.FeeType, out var normalizedFeeType))
            return new CreateTuitionResult(false, StatusCodes.Status400BadRequest, "Loại khoản thu không hợp lệ (chỉ nhận Tuition, Material, Uniform, Other).");

        if (req.Amount < 0 || req.Discount < 0)
            return new CreateTuitionResult(false, StatusCodes.Status400BadRequest, "Số tiền học phí và số tiền giảm giá phải lớn hơn hoặc bằng 0.");

        var student = await db.Students.FindAsync([req.StudentId], cancellationToken);
        if (student == null)
            return new CreateTuitionResult(false, StatusCodes.Status400BadRequest, "Học viên không tồn tại.");

        var managerBranchId = actorBranchId ?? -1;
        if (actorRole == "BranchManager")
        {
            if (req.BranchId != managerBranchId || student.BranchId != managerBranchId)
                return new CreateTuitionResult(false, StatusCodes.Status403Forbidden, "Không thể tạo khoản thu cho học viên hoặc cơ sở khác.");
        }

        var branch = await db.Branches
            .AsNoTracking()
            .FirstOrDefaultAsync(b => b.Id == req.BranchId && b.IsActive, cancellationToken);
        if (branch == null)
            return new CreateTuitionResult(false, StatusCodes.Status400BadRequest, "Chi nhánh không tồn tại hoặc đã ngừng hoạt động.");

        Class? enrolledClass = null;
        if (req.ClassId.HasValue)
        {
            var enrollment = await db.StudentClasses
                .Include(sc => sc.Class)
                    .ThenInclude(c => c.Course)
                .FirstOrDefaultAsync(sc => sc.StudentId == req.StudentId && sc.ClassId == req.ClassId, cancellationToken);

            if (enrollment == null)
                return new CreateTuitionResult(false, StatusCodes.Status400BadRequest, "Học viên chưa ghi danh vào lớp này, không thể tạo hóa đơn học phí gắn với lớp.");

            if (actorRole == "BranchManager" && enrollment.Class.BranchId != managerBranchId)
                return new CreateTuitionResult(false, StatusCodes.Status403Forbidden, "Lớp học không thuộc cơ sở đang quản lý.");

            enrolledClass = enrollment.Class;
        }

        var vnNow = DateTime.UtcNow.AddHours(7);
        var billingMonth = req.BillingMonth ?? req.DueDate?.Month ?? vnNow.Month;
        var billingYear = req.BillingYear ?? req.DueDate?.Year ?? vnNow.Year;
        var dueDate = req.DueDate ?? TuitionFeeTypes.ComputeDueDate(billingYear, billingMonth, branch.TuitionDueDay);

        var finalAmount = req.Amount;
        int? actualSessions = null;
        int? standardSessions = null;
        string? calculationNote = string.IsNullOrWhiteSpace(req.CalculationNote) ? null : req.CalculationNote.Trim();

        if (normalizedFeeType == TuitionFeeTypes.Tuition && req.ActualSessions.HasValue)
        {
            if (req.ActualSessions.Value < 0)
                return new CreateTuitionResult(false, StatusCodes.Status400BadRequest, "Số buổi thực học phải >= 0.");

            var baseTuition = req.Amount > 0
                ? req.Amount
                : (enrolledClass?.TuitionFee is > 0 ? enrolledClass.TuitionFee.Value
                    : enrolledClass?.Course?.DefaultFee is > 0 ? enrolledClass.Course.DefaultFee.Value
                    : 0m);

            if (baseTuition <= 0)
                return new CreateTuitionResult(false, StatusCodes.Status400BadRequest, "Không xác định được mức học phí chuẩn của lớp/khóa học để tính theo số buổi.");

            int resolvedStandard;
            if (req.StandardSessions.HasValue)
            {
                if (req.StandardSessions.Value <= 0)
                    return new CreateTuitionResult(false, StatusCodes.Status400BadRequest, "Số buổi chuẩn phải lớn hơn 0.");
                resolvedStandard = req.StandardSessions.Value;
            }
            else
            {
                resolvedStandard = await ResolveStandardSessionsAsync(enrolledClass, billingYear, billingMonth, cancellationToken);
            }

            finalAmount = Math.Round(
                baseTuition * req.ActualSessions.Value / resolvedStandard,
                0,
                MidpointRounding.AwayFromZero);

            actualSessions = req.ActualSessions.Value;
            standardSessions = resolvedStandard;
            if (string.IsNullOrWhiteSpace(calculationNote))
            {
                calculationNote = $"Tháng đầu: {actualSessions}/{standardSessions} buổi × {baseTuition:N0}đ = {finalAmount:N0}đ";
                if (calculationNote.Length > 500)
                    calculationNote = calculationNote[..500];
            }
        }

        if (req.Discount > finalAmount)
            return new CreateTuitionResult(false, StatusCodes.Status400BadRequest, "Số tiền giảm giá không được lớn hơn tổng số tiền học phí.");

        var tuition = new Tuition
        {
            StudentId = req.StudentId,
            ClassId = req.ClassId,
            BranchId = req.BranchId,
            Title = req.Title.Trim(),
            Amount = finalAmount,
            Discount = req.Discount,
            DueDate = dueDate,
            IsCancelled = false,
            Note = req.Note?.Trim(),
            CreatedAt = DateTime.UtcNow,
            FeeType = normalizedFeeType,
            ActualSessions = actualSessions,
            StandardSessions = standardSessions,
            CalculationNote = calculationNote
        };

        db.Tuitions.Add(tuition);
        await db.SaveChangesAsync(cancellationToken);

        return new CreateTuitionResult(true, StatusCodes.Status201Created, Tuition: tuition);
    }

    public async Task<CreatePrepaidTuitionServiceResult> CreatePrepaidTuitionsAsync(
        CreatePrepaidTuitionRequest req,
        int actorUserId,
        string? actorRole = null,
        int? actorBranchId = null,
        CancellationToken cancellationToken = default)
    {
        if (req.PrepaidMonths is < 1 or > 36)
            return new CreatePrepaidTuitionServiceResult(false, StatusCodes.Status400BadRequest, "Số tháng đóng trước phải từ 1 đến 36.");

        var normalizedMethod = ValidPaymentMethods.FirstOrDefault(m =>
            string.Equals(m, req.PaymentMethod?.Trim(), StringComparison.OrdinalIgnoreCase));
        if (normalizedMethod == null)
            return new CreatePrepaidTuitionServiceResult(false, StatusCodes.Status400BadRequest, "Phương thức thanh toán không hợp lệ (BankTransfer, Cash, ZaloPay, Other).");

        var student = await db.Students.FindAsync([req.StudentId], cancellationToken);
        if (student == null)
            return new CreatePrepaidTuitionServiceResult(false, StatusCodes.Status400BadRequest, "Học viên không tồn tại.");

        var managerBranchId = actorBranchId ?? -1;
        if (actorRole == "BranchManager")
        {
            if (req.BranchId != managerBranchId || student.BranchId != managerBranchId)
                return new CreatePrepaidTuitionServiceResult(false, StatusCodes.Status403Forbidden, "Không thể tạo khoản thu cho học viên hoặc cơ sở khác.");
        }

        var branch = await db.Branches
            .AsNoTracking()
            .FirstOrDefaultAsync(b => b.Id == req.BranchId && b.IsActive, cancellationToken);
        if (branch == null)
            return new CreatePrepaidTuitionServiceResult(false, StatusCodes.Status400BadRequest, "Chi nhánh không tồn tại hoặc đã ngừng hoạt động.");

        Class? enrolledClass = null;
        if (req.ClassId.HasValue)
        {
            var enrollment = await db.StudentClasses
                .Include(sc => sc.Class)
                    .ThenInclude(c => c.Course)
                .FirstOrDefaultAsync(sc => sc.StudentId == req.StudentId && sc.ClassId == req.ClassId, cancellationToken);

            if (enrollment == null)
                return new CreatePrepaidTuitionServiceResult(false, StatusCodes.Status400BadRequest, "Học viên chưa ghi danh vào lớp này.");

            if (actorRole == "BranchManager" && enrollment.Class.BranchId != managerBranchId)
                return new CreatePrepaidTuitionServiceResult(false, StatusCodes.Status403Forbidden, "Lớp học không thuộc cơ sở đang quản lý.");

            enrolledClass = enrollment.Class;
        }

        var monthlyAmount = req.MonthlyAmount
            ?? (enrolledClass?.TuitionFee is > 0 ? enrolledClass.TuitionFee
                : enrolledClass?.Course?.DefaultFee is > 0 ? enrolledClass.Course.DefaultFee
                : null);

        if (!monthlyAmount.HasValue || monthlyAmount.Value < 0)
            return new CreatePrepaidTuitionServiceResult(false, StatusCodes.Status400BadRequest, "Không xác định được học phí mỗi tháng. Vui lòng truyền monthlyAmount.");

        if (req.DiscountPerMonth < 0 || req.DiscountPerMonth > monthlyAmount.Value)
            return new CreatePrepaidTuitionServiceResult(false, StatusCodes.Status400BadRequest, "Giảm giá mỗi tháng không hợp lệ.");

        var vnNow = DateTime.UtcNow.AddHours(7);
        var startMonth = req.StartMonth ?? vnNow.Month;
        var startYear = req.StartYear ?? vnNow.Year;
        var nowUtc = DateTime.UtcNow;
        var paidAt = req.PaidAt ?? nowUtc;
        var prepaidGroupId = Guid.NewGuid();
        var today = DateOnly.FromDateTime(vnNow);

        var processedTuitions = new List<Tuition>();
        decimal totalPaidAmount = 0m;

        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            for (var i = 0; i < req.PrepaidMonths; i++)
            {
                var periodDate = new DateOnly(startYear, startMonth, 1).AddMonths(i);
                var targetYear = periodDate.Year;
                var targetMonth = periodDate.Month;
                var dueDate = TuitionFeeTypes.ComputeDueDate(targetYear, targetMonth, branch.TuitionDueDay);
                var calcNote = $"Đóng trước {req.PrepaidMonths} tháng (kỳ {i + 1}/{req.PrepaidMonths})";

                var existing = await db.Tuitions
                    .Include(t => t.Payments)
                    .FirstOrDefaultAsync(t =>
                        !t.IsCancelled
                        && t.StudentId == req.StudentId
                        && t.ClassId == req.ClassId
                        && t.FeeType == TuitionFeeTypes.Tuition
                        && t.DueDate.Year == targetYear
                        && t.DueDate.Month == targetMonth,
                        cancellationToken);

                Tuition targetTuition;
                decimal amountToPay;

                if (existing != null)
                {
                    var confirmedPaid = existing.Payments
                        .Where(p => p.Status == "Confirmed")
                        .Sum(p => p.Amount);
                    var netExisting = existing.Amount - existing.Discount;
                    var remaining = Math.Max(0m, netExisting - confirmedPaid);

                    if (remaining <= 0m)
                    {
                        await transaction.RollbackAsync(cancellationToken);
                        return new CreatePrepaidTuitionServiceResult(
                            false,
                            StatusCodes.Status400BadRequest,
                            $"Học phí tháng {targetMonth:D2}/{targetYear} đã được thanh toán đầy đủ trước đó.");
                    }

                    var pendingPaid = existing.Payments
                        .Where(p => p.Status == "PendingConfirm")
                        .Sum(p => p.Amount);
                    if (pendingPaid > 0m)
                    {
                        await transaction.RollbackAsync(cancellationToken);
                        return new CreatePrepaidTuitionServiceResult(
                            false,
                            StatusCodes.Status400BadRequest,
                            $"Học phí tháng {targetMonth:D2}/{targetYear} đang có giao dịch chờ xác nhận.");
                    }

                    existing.PrepaidGroupId = prepaidGroupId;
                    existing.PrepaidMonths = req.PrepaidMonths;
                    existing.CalculationNote = calcNote;
                    if (!string.IsNullOrWhiteSpace(req.Note))
                        existing.Note = req.Note.Trim();

                    targetTuition = existing;
                    amountToPay = remaining;
                }
                else
                {
                    var prefix = string.IsNullOrWhiteSpace(req.TitlePrefix)
                        ? "Học phí"
                        : req.TitlePrefix.Trim();
                    var rawTitle = enrolledClass != null
                        ? $"{prefix} tháng {targetMonth:D2}/{targetYear} – {enrolledClass.ClassName}"
                        : $"{prefix} tháng {targetMonth:D2}/{targetYear}";
                    var title = rawTitle.Length > 200 ? rawTitle[..200] : rawTitle;

                    targetTuition = new Tuition
                    {
                        StudentId = req.StudentId,
                        ClassId = req.ClassId,
                        BranchId = req.BranchId,
                        Title = title,
                        Amount = monthlyAmount.Value,
                        Discount = req.DiscountPerMonth,
                        DueDate = dueDate,
                        IsCancelled = false,
                        Note = req.Note?.Trim(),
                        CreatedAt = nowUtc,
                        FeeType = TuitionFeeTypes.Tuition,
                        PrepaidGroupId = prepaidGroupId,
                        PrepaidMonths = req.PrepaidMonths,
                        CalculationNote = calcNote
                    };

                    db.Tuitions.Add(targetTuition);
                    await db.SaveChangesAsync(cancellationToken);

                    amountToPay = Math.Max(0m, targetTuition.Amount - targetTuition.Discount);
                }

                if (amountToPay > 0m)
                {
                    var payment = new Payment
                    {
                        TuitionId = targetTuition.Id,
                        Amount = amountToPay,
                        PaymentMethod = normalizedMethod,
                        Status = "Confirmed",
                        TransactionCode = req.TransactionCode?.Trim(),
                        PaidAt = paidAt,
                        ConfirmedBy = actorUserId,
                        ConfirmedAt = nowUtc,
                        Note = calcNote,
                        CreatedAt = nowUtc
                    };
                    db.Payments.Add(payment);
                    totalPaidAmount += amountToPay;
                }

                await db.SaveChangesAsync(cancellationToken);
                processedTuitions.Add(targetTuition);
            }

            await transaction.CommitAsync(cancellationToken);
        }
        catch
        {
            await transaction.RollbackAsync(cancellationToken);
            throw;
        }

        if (student.ParentId > 0)
        {
            try
            {
                var startLabel = $"{startMonth:D2}/{startYear}";
                var endPeriod = new DateOnly(startYear, startMonth, 1).AddMonths(req.PrepaidMonths - 1);
                var endLabel = $"{endPeriod.Month:D2}/{endPeriod.Year}";

                db.Notifications.Add(new Notification
                {
                    UserId = student.ParentId,
                    Title = $"Xác nhận đóng trước {req.PrepaidMonths} tháng học phí",
                    Body = $"Đã ghi nhận đóng trước {req.PrepaidMonths} tháng học phí ({startLabel} - {endLabel}) cho học viên {student.FullName}, tổng số tiền {totalPaidAmount:N0} đ.",
                    Type = "Tuition",
                    RefId = processedTuitions.FirstOrDefault()?.Id,
                    IsRead = false,
                    CreatedAt = DateTime.UtcNow
                });
                await db.SaveChangesAsync(cancellationToken);
            }
            catch (Exception ex)
            {
                logger.LogWarning(
                    ex,
                    "Không thể gửi thông báo đóng trước {PrepaidMonths} tháng cho phụ huynh {ParentId}.",
                    req.PrepaidMonths,
                    student.ParentId);
            }
        }

        var dtos = processedTuitions.Select(t =>
        {
            var netAmount = t.Amount - t.Discount;
            var paidAmount = netAmount;
            return new TuitionDto(
                t.Id,
                t.StudentId,
                student.FullName,
                t.ClassId,
                enrolledClass?.ClassName,
                t.BranchId,
                branch.BranchName,
                t.Title,
                t.Amount,
                t.Amount,
                t.Discount,
                netAmount,
                paidAmount,
                0m,
                "Paid",
                false,
                t.DueDate,
                t.IsCancelled,
                t.Note,
                t.CreatedAt,
                0m,
                t.FeeType,
                TuitionFeeTypes.GetDisplayName(t.FeeType),
                t.ActualSessions,
                t.StandardSessions,
                t.CalculationNote,
                t.PrepaidGroupId,
                t.PrepaidMonths
            );
        }).ToList();

        return new CreatePrepaidTuitionServiceResult(
            true,
            StatusCodes.Status201Created,
            Result: new PrepaidTuitionResultDto(
                prepaidGroupId,
                req.PrepaidMonths,
                totalPaidAmount,
                $"Đã ghi nhận đóng trước {req.PrepaidMonths} tháng học phí thành công!",
                dtos));
    }

    private async Task<int> ResolveStandardSessionsAsync(
        Class? enrolledClass,
        int year,
        int month,
        CancellationToken cancellationToken)
    {
        if (enrolledClass == null)
            return 8;

        var scheduleCount = await db.Schedules
            .AsNoTracking()
            .CountAsync(s =>
                s.ClassId == enrolledClass.Id
                && s.StudyDate.Year == year
                && s.StudyDate.Month == month
                && s.Status != "Cancelled",
                cancellationToken);

        if (scheduleCount > 0)
            return scheduleCount;

        if (ScheduleShifts.TryParseDays(enrolledClass.ScheduleDays, out var days, out _, out _) && days.Count > 0)
        {
            var daysInMonth = DateTime.DaysInMonth(year, month);
            var count = 0;
            for (var day = 1; day <= daysInMonth; day++)
            {
                var date = new DateOnly(year, month, day);
                var isoDay = date.DayOfWeek == DayOfWeek.Sunday ? 7 : (int)date.DayOfWeek;
                if (days.Contains(isoDay))
                    count++;
            }

            if (count > 0)
                return count;
        }

        return 8;
    }
}
