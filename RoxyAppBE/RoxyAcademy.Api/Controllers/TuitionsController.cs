using System.Globalization;
using System.Text;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using RoxyAcademy.Api.Data;
using RoxyAcademy.Api.Dtos;
using RoxyAcademy.Api.Extensions;
using RoxyAcademy.Api.Models;
using RoxyAcademy.Api.Services;

namespace RoxyAcademy.Api.Controllers;

[Route("api/[controller]")]
[ApiController]
[Authorize]
public class TuitionsController(
    RoxyDbContext db,
    ITuitionService tuitionService,
    ITuitionPdfService tuitionPdfService,
    ILogger<TuitionsController> logger) : ControllerBase
{
    private string Role => User.GetRole();
    private int UserId => User.GetUserId();

    [HttpGet]
    public async Task<ActionResult> GetTuitions(
        [FromQuery] string? search,
        [FromQuery] int? studentId,
        [FromQuery] int? classId,
        [FromQuery] int? branchId,
        [FromQuery] string? status,
        [FromQuery] int? month,
        [FromQuery] int? year,
        [FromQuery] string? feeType = null,
        [FromQuery] bool includeSummary = false)
    {
        // Giáo viên không được xem học phí
        if (Role == "Teacher")
            return Forbid();

        if (month.HasValue && month.Value is < 1 or > 12)
            return BadRequest(new { message = "Tháng phải nằm trong khoảng từ 1 đến 12." });

        if (year.HasValue && year.Value is < 2000 or > 2100)
            return BadRequest(new { message = "Năm phải nằm trong khoảng từ 2000 đến 2100." });

        string? normalizedFeeType = null;
        if (!string.IsNullOrWhiteSpace(feeType))
        {
            if (!TuitionFeeTypes.TryNormalize(feeType, out var parsedFeeType))
                return BadRequest(new { message = "Loại khoản thu không hợp lệ (chỉ nhận Tuition, Material, Uniform, Other)." });
            normalizedFeeType = parsedFeeType;
        }

        // Tính ngày hiện tại theo giờ Việt Nam (UTC+7)
        var today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));

        var q = BuildFilteredTuitionsQuery(search, studentId, classId, branchId, status, month, year, normalizedFeeType, today);
        if (q == null)
            return Forbid();

        var items = await q.OrderByDescending(t => t.CreatedAt)
            .Select(t => new
            {
                t.Id,
                t.StudentId,
                StudentName = t.Student.FullName,
                t.ClassId,
                ClassName = t.StudentClass != null ? t.StudentClass.Class.ClassName : null,
                t.BranchId,
                BranchName = t.Branch.BranchName,
                t.Title,
                t.Amount,
                t.Discount,
                t.DueDate,
                t.IsCancelled,
                t.Note,
                t.CreatedAt,
                t.FeeType,
                t.ActualSessions,
                t.StandardSessions,
                t.CalculationNote,
                t.PrepaidGroupId,
                t.PrepaidMonths,
                PaidAmount = t.Payments.Where(p => p.Status == "Confirmed").Sum(p => (decimal?)p.Amount) ?? 0m,
                PendingAmount = t.Payments.Where(p => p.Status == "PendingConfirm").Sum(p => (decimal?)p.Amount) ?? 0m
            })
            .ToListAsync();

        var list = items.Select(t =>
        {
            var netAmount = t.Amount - t.Discount;
            var remainingAmount = Math.Max(0m, netAmount - t.PaidAmount);
            var isOverdue = !t.IsCancelled && remainingAmount > 0m && t.DueDate < today;
            var paymentStatus = t.IsCancelled ? "Cancelled"
                : (t.PaidAmount >= netAmount) ? "Paid"
                : isOverdue ? "Overdue"
                : (t.PaidAmount > 0m) ? "PartiallyPaid"
                : "Unpaid";

            return new TuitionDto(
                t.Id,
                t.StudentId,
                t.StudentName,
                t.ClassId,
                t.ClassName,
                t.BranchId,
                t.BranchName,
                t.Title,
                t.Amount,
                t.Amount,
                t.Discount,
                netAmount,
                t.PaidAmount,
                remainingAmount,
                paymentStatus,
                isOverdue,
                t.DueDate,
                t.IsCancelled,
                t.Note,
                t.CreatedAt,
                t.PendingAmount,
                t.FeeType,
                TuitionFeeTypes.GetDisplayName(t.FeeType),
                t.ActualSessions,
                t.StandardSessions,
                t.CalculationNote,
                t.PrepaidGroupId,
                t.PrepaidMonths
            );
        }).ToList();

        if (includeSummary)
        {
            var summary = BuildTuitionSummary(list);
            return Ok(new TuitionListWithSummaryDto(list, summary));
        }

        return Ok(list);
    }

    [HttpGet("summary")]
    public async Task<ActionResult<TuitionSummaryDto>> GetTuitionsSummary(
        [FromQuery] string? search,
        [FromQuery] int? studentId,
        [FromQuery] int? classId,
        [FromQuery] int? branchId,
        [FromQuery] string? status,
        [FromQuery] int? month,
        [FromQuery] int? year,
        [FromQuery] string? feeType = null)
    {
        if (Role == "Teacher")
            return Forbid();

        if (month.HasValue && month.Value is < 1 or > 12)
            return BadRequest(new { message = "Tháng phải nằm trong khoảng từ 1 đến 12." });

        if (year.HasValue && year.Value is < 2000 or > 2100)
            return BadRequest(new { message = "Năm phải nằm trong khoảng từ 2000 đến 2100." });

        string? normalizedFeeType = null;
        if (!string.IsNullOrWhiteSpace(feeType))
        {
            if (!TuitionFeeTypes.TryNormalize(feeType, out var parsedFeeType))
                return BadRequest(new { message = "Loại khoản thu không hợp lệ (chỉ nhận Tuition, Material, Uniform, Other)." });
            normalizedFeeType = parsedFeeType;
        }

        var today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));
        var q = BuildFilteredTuitionsQuery(search, studentId, classId, branchId, status, month, year, normalizedFeeType, today);
        if (q == null)
            return Forbid();

        var rows = await q
            .Where(t => !t.IsCancelled)
            .Select(t => new
            {
                t.FeeType,
                NetAmount = t.Amount - t.Discount,
                PaidAmount = t.Payments.Where(p => p.Status == "Confirmed").Sum(p => (decimal?)p.Amount) ?? 0m
            })
            .ToListAsync();

        var totalsByType = TuitionFeeTypes.All
            .Select(ft =>
            {
                var matched = rows.Where(r => r.FeeType == ft).ToList();
                var total = matched.Sum(r => r.NetAmount);
                var paid = matched.Sum(r => r.PaidAmount);
                var remaining = Math.Max(0m, total - paid);
                return new TuitionFeeTypeTotalDto(ft, TuitionFeeTypes.GetDisplayName(ft), matched.Count, total, paid, remaining);
            })
            .ToList();

        return Ok(new TuitionSummaryDto(
            totalsByType.First(x => x.FeeType == TuitionFeeTypes.Tuition).TotalAmount,
            totalsByType.First(x => x.FeeType == TuitionFeeTypes.Material).TotalAmount,
            totalsByType.First(x => x.FeeType == TuitionFeeTypes.Uniform).TotalAmount,
            totalsByType.First(x => x.FeeType == TuitionFeeTypes.Other).TotalAmount,
            totalsByType.Sum(x => x.TotalAmount),
            totalsByType.Sum(x => x.PaidAmount),
            totalsByType.Sum(x => x.RemainingAmount),
            totalsByType
        ));
    }

    private IQueryable<Tuition>? BuildFilteredTuitionsQuery(
        string? search,
        int? studentId,
        int? classId,
        int? branchId,
        string? status,
        int? month,
        int? year,
        string? normalizedFeeType,
        DateOnly today)
    {
        var q = db.Tuitions
            .Include(t => t.Student)
            .Include(t => t.Branch)
            .Include(t => t.StudentClass)
                .ThenInclude(sc => sc!.Class)
            .AsQueryable();

        switch (Role)
        {
            case "SuperAdmin":
                if (branchId.HasValue) q = q.Where(t => t.BranchId == branchId.Value);
                break;
            case "BranchManager":
                var bId = User.GetBranchId() ?? -1;
                q = q.Where(t => t.BranchId == bId);
                break;
            case "Parent":
                q = q.Where(t => t.Student.ParentId == UserId);
                if (branchId.HasValue) q = q.Where(t => t.BranchId == branchId.Value);
                break;
            case "Student":
                q = q.Where(t => t.Student.UserId == UserId);
                if (branchId.HasValue) q = q.Where(t => t.BranchId == branchId.Value);
                break;
            default:
                return null;
        }

        if (studentId.HasValue) q = q.Where(t => t.StudentId == studentId.Value);
        if (classId.HasValue) q = q.Where(t => t.ClassId == classId.Value);
        if (year.HasValue) q = q.Where(t => t.DueDate.Year == year.Value);
        if (month.HasValue) q = q.Where(t => t.DueDate.Month == month.Value);
        if (!string.IsNullOrEmpty(normalizedFeeType)) q = q.Where(t => t.FeeType == normalizedFeeType);

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            q = q.Where(t => t.Title.Contains(term)
                          || t.Student.FullName.Contains(term)
                          || t.StudentId.ToString().Contains(term)
                          || (t.StudentClass != null && t.StudentClass.Class.ClassName.Contains(term)));
        }

        if (!string.IsNullOrWhiteSpace(status))
        {
            var s = status.Trim().ToLowerInvariant();
            switch (s)
            {
                case "paid":
                    q = q.Where(t => !t.IsCancelled &&
                        t.Payments.Where(p => p.Status == "Confirmed").Sum(p => (decimal?)p.Amount ?? 0m) >= (t.Amount - t.Discount));
                    break;
                case "partial":
                case "partiallypaid":
                    q = q.Where(t => !t.IsCancelled &&
                        (t.Payments.Where(p => p.Status == "Confirmed").Sum(p => (decimal?)p.Amount) ?? 0m) > 0m &&
                        (t.Payments.Where(p => p.Status == "Confirmed").Sum(p => (decimal?)p.Amount) ?? 0m) < (t.Amount - t.Discount));
                    break;
                case "unpaid":
                    q = q.Where(t => !t.IsCancelled &&
                        t.Payments.Where(p => p.Status == "Confirmed").Sum(p => (decimal?)p.Amount ?? 0m) == 0m);
                    break;
                case "overdue":
                    q = q.Where(t => !t.IsCancelled &&
                        t.Payments.Where(p => p.Status == "Confirmed").Sum(p => (decimal?)p.Amount ?? 0m) < (t.Amount - t.Discount) &&
                        t.DueDate < today);
                    break;
                case "cancelled":
                    q = q.Where(t => t.IsCancelled);
                    break;
            }
        }

        return q;
    }

    private static TuitionSummaryDto BuildTuitionSummary(IReadOnlyList<TuitionDto> items)
    {
        var activeItems = items.Where(x => !x.IsCancelled).ToList();
        var totalsByType = TuitionFeeTypes.All
            .Select(ft =>
            {
                var matched = activeItems.Where(x => x.FeeType == ft).ToList();
                return new TuitionFeeTypeTotalDto(
                    ft,
                    TuitionFeeTypes.GetDisplayName(ft),
                    matched.Count,
                    matched.Sum(x => x.FinalAmount),
                    matched.Sum(x => x.PaidAmount),
                    matched.Sum(x => x.RemainingAmount));
            })
            .ToList();

        return new TuitionSummaryDto(
            totalsByType.First(x => x.FeeType == TuitionFeeTypes.Tuition).TotalAmount,
            totalsByType.First(x => x.FeeType == TuitionFeeTypes.Material).TotalAmount,
            totalsByType.First(x => x.FeeType == TuitionFeeTypes.Uniform).TotalAmount,
            totalsByType.First(x => x.FeeType == TuitionFeeTypes.Other).TotalAmount,
            totalsByType.Sum(x => x.TotalAmount),
            totalsByType.Sum(x => x.PaidAmount),
            totalsByType.Sum(x => x.RemainingAmount),
            totalsByType
        );
    }

    [HttpGet("{id}")]
    public async Task<ActionResult<TuitionDto>> GetTuition(int id)
    {
        // Giáo viên không được xem học phí
        if (Role == "Teacher")
            return Forbid();

        var t = await db.Tuitions
            .Include(t => t.Student)
            .Include(t => t.Branch)
            .Include(t => t.StudentClass).ThenInclude(sc => sc!.Class)
            .Where(t => t.Id == id)
            .Select(t => new
            {
                t.Id,
                t.StudentId,
                StudentName = t.Student.FullName,
                StudentParentId = t.Student.ParentId,
                StudentUserId = t.Student.UserId,
                t.ClassId,
                ClassName = t.StudentClass != null ? t.StudentClass.Class.ClassName : null,
                t.BranchId,
                BranchName = t.Branch.BranchName,
                t.Title,
                t.Amount,
                t.Discount,
                t.DueDate,
                t.IsCancelled,
                t.Note,
                t.CreatedAt,
                t.FeeType,
                t.ActualSessions,
                t.StandardSessions,
                t.CalculationNote,
                t.PrepaidGroupId,
                t.PrepaidMonths,
                PaidAmount = t.Payments.Where(p => p.Status == "Confirmed").Sum(p => (decimal?)p.Amount) ?? 0m,
                PendingAmount = t.Payments.Where(p => p.Status == "PendingConfirm").Sum(p => (decimal?)p.Amount) ?? 0m
            })
            .FirstOrDefaultAsync();

        if (t == null) return NotFound(new { message = "Không tìm thấy khoản thu này." });

        // Học viên chỉ được xem học phí của chính mình
        if (Role == "Student" && t.StudentUserId != UserId)
            return Forbid();

        // Chặn phụ huynh xem học phí con người khác
        if (Role == "Parent" && t.StudentParentId != UserId)
            return Forbid();

        // Quản lý cơ sở chỉ được xem học phí cơ sở của mình
        if (Role == "BranchManager" && t.BranchId != (User.GetBranchId() ?? -1))
            return Forbid();

        var today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));
        var netAmount = t.Amount - t.Discount;
        var remainingAmount = Math.Max(0m, netAmount - t.PaidAmount);
        var isOverdue = !t.IsCancelled && remainingAmount > 0m && t.DueDate < today;
        var paymentStatus = t.IsCancelled ? "Cancelled"
            : (t.PaidAmount >= netAmount) ? "Paid"
            : isOverdue ? "Overdue"
            : (t.PaidAmount > 0m) ? "PartiallyPaid"
            : "Unpaid";

        return Ok(new TuitionDto(
            t.Id,
            t.StudentId,
            t.StudentName,
            t.ClassId,
            t.ClassName,
            t.BranchId,
            t.BranchName,
            t.Title,
            t.Amount,
            t.Amount,
            t.Discount,
            netAmount,
            t.PaidAmount,
            remainingAmount,
            paymentStatus,
            isOverdue,
            t.DueDate,
            t.IsCancelled,
            t.Note,
            t.CreatedAt,
            t.PendingAmount,
            t.FeeType,
            TuitionFeeTypes.GetDisplayName(t.FeeType),
            t.ActualSessions,
            t.StandardSessions,
            t.CalculationNote,
            t.PrepaidGroupId,
            t.PrepaidMonths
        ));
    }

    [HttpPost]
    [Authorize(Roles = "BranchManager")]
    public async Task<ActionResult> CreateTuition(CreateTuitionRequest req)
    {
        if (req.PrepaidMonths is > 1)
        {
            if (!TuitionFeeTypes.TryNormalize(req.FeeType, out var ft) || ft != TuitionFeeTypes.Tuition)
                return BadRequest(new { message = "Đóng trước nhiều tháng chỉ áp dụng cho khoản thu loại Học phí (Tuition)." });

            var vnNow = DateTime.UtcNow.AddHours(7);
            var prepaidReq = new CreatePrepaidTuitionRequest
            {
                StudentId = req.StudentId,
                ClassId = req.ClassId,
                BranchId = req.BranchId,
                StartMonth = req.BillingMonth ?? req.DueDate?.Month ?? vnNow.Month,
                StartYear = req.BillingYear ?? req.DueDate?.Year ?? vnNow.Year,
                PrepaidMonths = req.PrepaidMonths.Value,
                MonthlyAmount = req.Amount > 0 ? req.Amount : null,
                DiscountPerMonth = req.Discount,
                PaymentMethod = string.IsNullOrWhiteSpace(req.PaymentMethod) ? "Cash" : req.PaymentMethod,
                TransactionCode = req.TransactionCode,
                PaidAt = req.PaidAt,
                Note = req.Note
            };

            var prepaidResult = await tuitionService.CreatePrepaidTuitionsAsync(prepaidReq, UserId, Role, User.GetBranchId());
            if (!prepaidResult.Success)
            {
                return prepaidResult.StatusCode == StatusCodes.Status403Forbidden
                    ? StatusCode(StatusCodes.Status403Forbidden, new { message = prepaidResult.ErrorMessage })
                    : BadRequest(new { message = prepaidResult.ErrorMessage });
            }

            return StatusCode(StatusCodes.Status201Created, prepaidResult.Result);
        }

        var result = await tuitionService.CreateTuitionAsync(req, Role, User.GetBranchId());
        if (!result.Success)
        {
            return result.StatusCode == StatusCodes.Status403Forbidden
                ? StatusCode(StatusCodes.Status403Forbidden, new { message = result.ErrorMessage })
                : BadRequest(new { message = result.ErrorMessage });
        }

        var tuition = result.Tuition!;
        try
        {
            var student = await db.Students
                .AsNoTracking()
                .Where(s => s.Id == tuition.StudentId)
                .Select(s => new { s.FullName, s.ParentId })
                .FirstOrDefaultAsync();

            if (student != null && student.ParentId > 0)
            {
                var finalAmount = tuition.Amount - tuition.Discount;
                db.Notifications.Add(new Notification
                {
                    UserId = student.ParentId,
                    Title = tuition.Title,
                    Body = $"Khoản thu của học viên {student.FullName}: {finalAmount:N0} đ, hạn nộp {tuition.DueDate:dd/MM/yyyy}.",
                    Type = "Tuition",
                    RefId = tuition.Id,
                    IsRead = false,
                    CreatedAt = DateTime.UtcNow
                });
                await db.SaveChangesAsync();
            }
        }
        catch (Exception ex)
        {
            logger.LogWarning(
                ex,
                "Không thể tạo thông báo khoản thu thủ công (TuitionId={TuitionId}, StudentId={StudentId}).",
                tuition.Id,
                tuition.StudentId);
        }

        return CreatedAtAction(nameof(GetTuition), new { id = tuition.Id }, new
        {
            id = tuition.Id,
            amount = tuition.Amount,
            dueDate = tuition.DueDate,
            feeType = tuition.FeeType,
            feeTypeName = TuitionFeeTypes.GetDisplayName(tuition.FeeType),
            actualSessions = tuition.ActualSessions,
            standardSessions = tuition.StandardSessions,
            calculationNote = tuition.CalculationNote,
            message = "Tạo khoản thu thành công!"
        });
    }

    [HttpPost("prepaid")]
    [Authorize(Roles = "BranchManager")]
    public async Task<ActionResult<PrepaidTuitionResultDto>> CreatePrepaidTuitions(CreatePrepaidTuitionRequest req)
    {
        var result = await tuitionService.CreatePrepaidTuitionsAsync(req, UserId, Role, User.GetBranchId());
        if (!result.Success)
        {
            return result.StatusCode == StatusCodes.Status403Forbidden
                ? StatusCode(StatusCodes.Status403Forbidden, new { message = result.ErrorMessage })
                : BadRequest(new { message = result.ErrorMessage });
        }

        return StatusCode(StatusCodes.Status201Created, result.Result);
    }

    [HttpPut("{id}")]
    [Authorize(Roles = "BranchManager")]
    public async Task<IActionResult> UpdateTuition(int id, UpdateTuitionRequest req)
    {
        var tuition = await db.Tuitions.FindAsync(id);
        if (tuition == null)
            return NotFound(new { message = "Không tìm thấy khoản thu này." });

        if (Role == "BranchManager" && tuition.BranchId != (User.GetBranchId() ?? -1))
            return StatusCode(StatusCodes.Status403Forbidden, new { message = "Không có quyền chỉnh sửa khoản thu của cơ sở khác." });

        if (req.Amount < 0 || req.Discount < 0)
            return BadRequest(new { message = "Số tiền học phí và giảm giá phải lớn hơn hoặc bằng 0." });

        if (req.Discount > req.Amount)
            return BadRequest(new { message = "Số tiền giảm giá không được lớn hơn tổng số tiền học phí." });

        // Kiểm tra số tiền đã thanh toán để tránh overpay khi giảm Amount hoặc hủy khoản thu
        var paidAmount = await db.Payments
            .Where(p => p.TuitionId == id && p.Status == "Confirmed")
            .SumAsync(p => (decimal?)p.Amount) ?? 0m;

        if (req.IsCancelled && paidAmount > 0)
        {
            return BadRequest(new
            {
                message = $"Không thể hủy khoản học phí (IsCancelled = true) khi đã có giao dịch thanh toán được xác nhận ({paidAmount:N0} đ)."
            });
        }

        if (req.IsCancelled && !tuition.IsCancelled)
        {
            var hasPendingPayments = await db.Payments.AnyAsync(p => p.TuitionId == id && p.Status == "PendingConfirm");
            if (hasPendingPayments)
            {
                return BadRequest(new
                {
                    message = "Khoản học phí này đang có giao dịch chờ xác nhận (PendingConfirm). Vui lòng từ chối/hủy giao dịch chờ duyệt trước khi hủy khoản thu."
                });
            }
        }

        var netAmount = req.Amount - req.Discount;
        if (netAmount < paidAmount)
        {
            return BadRequest(new
            {
                message = $"Số tiền phải thu sau giảm giá ({netAmount:N0} đ) không được nhỏ hơn tổng số tiền đã thanh toán ({paidAmount:N0} đ)."
            });
        }

        var dueDateChanged = req.DueDate != tuition.DueDate;

        if (!string.IsNullOrWhiteSpace(req.FeeType))
        {
            if (!TuitionFeeTypes.TryNormalize(req.FeeType, out var normalizedFeeType))
                return BadRequest(new { message = "Loại khoản thu không hợp lệ (chỉ nhận Tuition, Material, Uniform, Other)." });
            tuition.FeeType = normalizedFeeType;
        }

        tuition.Title = req.Title.Trim();
        tuition.Amount = req.Amount;
        tuition.Discount = req.Discount;
        tuition.DueDate = req.DueDate;
        tuition.IsCancelled = req.IsCancelled;
        tuition.Note = req.Note?.Trim();
        if (req.ActualSessions.HasValue) tuition.ActualSessions = req.ActualSessions;
        if (req.StandardSessions.HasValue) tuition.StandardSessions = req.StandardSessions;
        if (req.CalculationNote != null) tuition.CalculationNote = string.IsNullOrWhiteSpace(req.CalculationNote) ? null : req.CalculationNote.Trim();

        if (dueDateChanged)
        {
            tuition.DueSoonReminderSentAt = null;
            tuition.OverdueReminderSentAt = null;
        }

        await db.SaveChangesAsync();
        return Ok(new { message = "Cập nhật khoản thu thành công!" });
    }

    [HttpDelete("{id}")]
    [Authorize(Roles = "BranchManager")]
    public async Task<IActionResult> DeleteTuition(int id)
    {
        var tuition = await db.Tuitions.FindAsync(id);
        if (tuition == null)
            return NotFound(new { message = "Không tìm thấy khoản thu này." });

        if (Role == "BranchManager" && tuition.BranchId != (User.GetBranchId() ?? -1))
            return StatusCode(StatusCodes.Status403Forbidden, new { message = "Không có quyền xóa khoản thu của cơ sở khác." });

        var hasPayments = await db.Payments.AnyAsync(p => p.TuitionId == id);
        if (hasPayments)
        {
            return BadRequest(new { message = "Không thể xóa khoản học phí đã có lịch sử thanh toán. Bạn có thể chọn Hủy khoản thu (IsCancelled = true)." });
        }

        db.Tuitions.Remove(tuition);
        await db.SaveChangesAsync();
        return NoContent();
    }

    /// <summary>
    /// Xuất PDF danh sách khoản thu theo tháng/năm (hoặc toàn bộ) và theo cơ sở.
    /// - SuperAdmin: xuất được cơ sở đang chọn (branchId) hoặc toàn bộ các cơ sở (tách theo từng cơ sở).
    /// - BranchManager: chỉ xuất được cơ sở mình; truyền branchId khác cơ sở mình trả 403 Forbidden.
    /// - Không đưa khoản đã hủy (IsCancelled) vào file và không tính vào tổng.
    /// </summary>
    [HttpGet("export-pdf")]
    [Authorize(Roles = "SuperAdmin,BranchManager")]
    public async Task<IActionResult> ExportPdf(
        [FromQuery] int? month = null,
        [FromQuery] int? year = null,
        [FromQuery] int? branchId = null,
        [FromQuery] string? feeType = null)
    {
        if (month.HasValue && month.Value is < 1 or > 12)
            return BadRequest(new { message = "Tháng phải nằm trong khoảng từ 1 đến 12." });

        if (year.HasValue && year.Value is < 2000 or > 2100)
            return BadRequest(new { message = "Năm phải nằm trong khoảng từ 2000 đến 2100." });

        string? normalizedFeeType = null;
        if (!string.IsNullOrWhiteSpace(feeType))
        {
            if (!TuitionFeeTypes.TryNormalize(feeType, out var parsedFeeType))
                return BadRequest(new { message = "Loại khoản thu không hợp lệ (chỉ nhận Tuition, Material, Uniform, Other)." });
            normalizedFeeType = parsedFeeType;
        }

        int? effectiveBranchId = branchId;
        if (Role == "BranchManager")
        {
            var userBranchId = User.GetBranchId() ?? -1;
            if (userBranchId <= 0 || (branchId.HasValue && branchId.Value != userBranchId))
            {
                return StatusCode(StatusCodes.Status403Forbidden, new
                {
                    message = "Bạn chỉ có quyền xuất danh sách khoản thu thuộc cơ sở của mình."
                });
            }
            effectiveBranchId = userBranchId;
        }

        var vnNow = DateTime.UtcNow.AddHours(7);
        var today = DateOnly.FromDateTime(vnNow);

        var q = db.Tuitions
            .AsNoTracking()
            .Where(t => !t.IsCancelled);

        if (effectiveBranchId.HasValue)
            q = q.Where(t => t.BranchId == effectiveBranchId.Value);

        if (year.HasValue)
            q = q.Where(t => t.DueDate.Year == year.Value);

        if (month.HasValue)
            q = q.Where(t => t.DueDate.Month == month.Value);

        if (!string.IsNullOrEmpty(normalizedFeeType))
            q = q.Where(t => t.FeeType == normalizedFeeType);

        var rawItems = await q
            .OrderBy(t => t.Branch.BranchName)
            .ThenBy(t => t.BranchId)
            .ThenBy(t => t.DueDate)
            .ThenBy(t => t.Student.FullName)
            .ThenBy(t => t.Id)
            .Select(t => new
            {
                t.BranchId,
                BranchName = t.Branch.BranchName,
                StudentName = t.Student.FullName,
                t.Title,
                t.FeeType,
                ClassName = t.StudentClass != null ? t.StudentClass.Class.ClassName : null,
                t.Amount,
                t.Discount,
                t.DueDate,
                PaidAmount = t.Payments
                    .Where(p => p.Status == "Confirmed")
                    .Sum(p => (decimal?)p.Amount) ?? 0m
            })
            .ToListAsync();

        var mappedByBranch = rawItems
            .GroupBy(t => t.BranchId)
            .ToDictionary(
                g => g.Key,
                g => (
                    BranchName: g.First().BranchName,
                    Items: (IReadOnlyList<TuitionPdfItem>)g.Select(t =>
                    {
                        var netAmount = t.Amount - t.Discount;
                        var remainingAmount = Math.Max(0m, netAmount - t.PaidAmount);
                        var isOverdue = remainingAmount > 0m && t.DueDate < today;
                        var statusCode = t.PaidAmount >= netAmount
                            ? "Paid"
                            : isOverdue
                                ? "Overdue"
                                : (t.PaidAmount > 0m ? "PartiallyPaid" : "Unpaid");
                        var feeTypeCode = string.IsNullOrWhiteSpace(t.FeeType)
                            ? TuitionFeeTypes.Tuition
                            : t.FeeType;
                        var feeTypeName = TuitionFeeTypes.GetDisplayName(feeTypeCode);

                        return new TuitionPdfItem(
                            t.StudentName,
                            t.Title,
                            feeTypeCode,
                            feeTypeName,
                            t.ClassName ?? "Ngoài lớp",
                            netAmount,
                            t.PaidAmount,
                            remainingAmount,
                            t.DueDate,
                            statusCode);
                    }).ToList()
                ));

        List<TuitionPdfBranchGroup> branchGroups;
        string branchScopeLabel;
        string branchSlug;
        var groupByBranch = !effectiveBranchId.HasValue;

        if (effectiveBranchId.HasValue)
        {
            var targetBranchId = effectiveBranchId.Value;
            string branchName;
            IReadOnlyList<TuitionPdfItem> items;

            if (mappedByBranch.TryGetValue(targetBranchId, out var found))
            {
                branchName = found.BranchName;
                items = found.Items;
            }
            else
            {
                branchName = await db.Branches
                    .AsNoTracking()
                    .Where(b => b.Id == targetBranchId)
                    .Select(b => b.BranchName)
                    .FirstOrDefaultAsync() ?? $"Cơ sở {targetBranchId}";
                items = Array.Empty<TuitionPdfItem>();
            }

            branchGroups = [new TuitionPdfBranchGroup(targetBranchId, branchName, items)];
            branchScopeLabel = branchName;
            branchSlug = ToCompactAsciiSlug(branchName, $"CoSo{targetBranchId}");
        }
        else
        {
            branchScopeLabel = "Tất cả cơ sở";
            branchSlug = "TatCaCoSo";

            if (rawItems.Count == 0)
            {
                branchGroups = [];
            }
            else
            {
                var branches = await db.Branches
                    .AsNoTracking()
                    .Where(b => b.IsActive || mappedByBranch.Keys.Contains(b.Id))
                    .OrderBy(b => b.BranchName)
                    .ThenBy(b => b.Id)
                    .Select(b => new { b.Id, b.BranchName })
                    .ToListAsync();

                branchGroups = branches
                    .Select(b => new TuitionPdfBranchGroup(
                        b.Id,
                        b.BranchName,
                        mappedByBranch.TryGetValue(b.Id, out var found)
                            ? found.Items
                            : Array.Empty<TuitionPdfItem>()))
                    .ToList();
            }
        }

        var (periodLabel, periodSlug) = FormatPeriodLabels(month, year);
        var feeTypeLabel = !string.IsNullOrEmpty(normalizedFeeType)
            ? TuitionFeeTypes.GetDisplayName(normalizedFeeType)
            : null;

        var reportModel = new TuitionPdfReportModel(
            periodLabel,
            branchScopeLabel,
            groupByBranch,
            vnNow,
            branchGroups,
            feeTypeLabel);

        var pdfBytes = tuitionPdfService.GenerateTuitionsPdf(reportModel);
        var fileName = $"KhoanThu-{periodSlug}-{branchSlug}.pdf";

        return File(pdfBytes, "application/pdf", fileName);
    }

    private static (string Label, string Slug) FormatPeriodLabels(int? month, int? year)
    {
        if (month.HasValue && year.HasValue)
            return ($"Tháng {month.Value:D2}/{year.Value}", $"{year.Value}-{month.Value:D2}");

        if (year.HasValue)
            return ($"Năm {year.Value} (Tất cả các tháng)", $"{year.Value}-TatCaThang");

        if (month.HasValue)
            return ($"Tháng {month.Value:D2} (Tất cả các năm)", $"Thang{month.Value:D2}");

        return ("Tất cả các tháng", "TatCa");
    }

    private static string ToCompactAsciiSlug(string? input, string fallback)
    {
        if (string.IsNullOrWhiteSpace(input)) return fallback;

        var normalized = input.Trim().Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(normalized.Length);
        var capitalizeNext = true;

        foreach (var ch in normalized)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(ch) == UnicodeCategory.NonSpacingMark)
                continue;

            var mapped = ch switch
            {
                'đ' => 'd',
                'Đ' => 'D',
                _ => ch
            };

            if (char.IsAsciiLetterOrDigit(mapped))
            {
                sb.Append(capitalizeNext && char.IsAsciiLetter(mapped)
                    ? char.ToUpperInvariant(mapped)
                    : mapped);
                capitalizeNext = false;
            }
            else
            {
                capitalizeNext = true;
            }
        }

        var result = sb.ToString();
        return string.IsNullOrEmpty(result) ? fallback : result;
    }
}
