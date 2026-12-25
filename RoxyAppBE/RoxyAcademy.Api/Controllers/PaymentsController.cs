using System.Globalization;
using System.Text;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ModelBinding;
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
public class PaymentsController(RoxyDbContext db, IPaymentPdfService paymentPdfService) : ControllerBase
{
    private string Role => User.GetRole();
    private int UserId => User.GetUserId();
    private bool IsBranchManager => Role == "BranchManager";

    [HttpGet]
    public async Task<ActionResult<IEnumerable<PaymentDto>>> GetPayments(
        [FromQuery] int? tuitionId,
        [FromQuery] string? paymentMethod,
        [FromQuery] string? status,
        [FromQuery] int? month,
        [FromQuery] int? year)
    {
        // Giáo viên không được xem thanh toán
        if (Role == "Teacher")
            return Forbid();

        if (month.HasValue && month.Value is < 1 or > 12)
            return BadRequest(new { message = "Tháng phải nằm trong khoảng từ 1 đến 12." });

        if (year.HasValue && year.Value is < 2000 or > 2100)
            return BadRequest(new { message = "Năm phải nằm trong khoảng từ 2000 đến 2100." });

        var q = db.Payments
            .Include(p => p.Tuition)
                .ThenInclude(t => t.Student)
            .Include(p => p.ConfirmedByNavigation)
            .AsQueryable();

        switch (Role)
        {
            case "SuperAdmin":
                break;
            case "BranchManager":
                var branchId = User.GetBranchId() ?? -1;
                q = q.Where(p => p.Tuition.BranchId == branchId);
                break;
            case "Parent":
                q = q.Where(p => p.Tuition.Student.ParentId == UserId);
                break;
            case "Student":
                q = q.Where(p => p.Tuition.Student.UserId == UserId);
                break;
            default:
                return Forbid();
        }

        if (tuitionId.HasValue)
            q = q.Where(p => p.TuitionId == tuitionId.Value);

        if (!string.IsNullOrWhiteSpace(paymentMethod))
            q = q.Where(p => p.PaymentMethod == paymentMethod.Trim());

        if (!string.IsNullOrWhiteSpace(status))
            q = q.Where(p => p.Status == status.Trim());

        if (month.HasValue || year.HasValue)
        {
            var vnNow = DateTime.UtcNow.AddHours(7);
            var targetYear = year ?? vnNow.Year;
            DateTime startVn;
            DateTime endVn;

            if (month.HasValue)
            {
                startVn = new DateTime(targetYear, month.Value, 1, 0, 0, 0, DateTimeKind.Unspecified);
                endVn = startVn.AddMonths(1);
            }
            else
            {
                startVn = new DateTime(targetYear, 1, 1, 0, 0, 0, DateTimeKind.Unspecified);
                endVn = startVn.AddYears(1);
            }

            var startUtc = startVn.AddHours(-7);
            var endUtc = endVn.AddHours(-7);
            q = q.Where(p => (p.PaidAt ?? p.CreatedAt) >= startUtc && (p.PaidAt ?? p.CreatedAt) < endUtc);
        }

        var list = await q.OrderByDescending(p => p.CreatedAt)
            .Select(p => new PaymentDto(
                p.Id,
                p.TuitionId,
                p.Amount,
                p.PaymentMethod,
                p.Status,
                p.TransactionCode,
                p.ProofImageUrl,
                p.PaidAt,
                p.ConfirmedBy,
                p.ConfirmedByNavigation != null ? p.ConfirmedByNavigation.FullName : null,
                p.ConfirmedAt,
                p.Note,
                p.CreatedAt,
                p.Tuition.Title,
                p.Tuition.Student.FullName
            )).ToListAsync();

        return Ok(list);
    }

    [HttpGet("{id}")]
    public async Task<ActionResult<PaymentDto>> GetPayment(int id)
    {
        // Giáo viên không được xem thanh toán
        if (Role == "Teacher")
            return Forbid();

        var p = await db.Payments
            .Include(p => p.Tuition)
                .ThenInclude(t => t.Student)
            .Include(p => p.ConfirmedByNavigation)
            .FirstOrDefaultAsync(p => p.Id == id);

        if (p == null)
            return NotFound(new { message = "Không tìm thấy giao dịch thanh toán này." });

        // Học viên chỉ được xem thanh toán của chính mình
        if (Role == "Student" && p.Tuition.Student.UserId != UserId)
            return Forbid();

        // Phụ huynh chỉ được xem thanh toán của con mình
        if (Role == "Parent" && p.Tuition.Student.ParentId != UserId)
            return Forbid();

        // Quản lý cơ sở chỉ được xem thanh toán của cơ sở mình
        if (Role == "BranchManager" && p.Tuition.BranchId != (User.GetBranchId() ?? -1))
            return Forbid();

        return Ok(new PaymentDto(
            p.Id,
            p.TuitionId,
            p.Amount,
            p.PaymentMethod,
            p.Status,
            p.TransactionCode,
            p.ProofImageUrl,
            p.PaidAt,
            p.ConfirmedBy,
            p.ConfirmedByNavigation != null ? p.ConfirmedByNavigation.FullName : null,
            p.ConfirmedAt,
            p.Note,
            p.CreatedAt,
            p.Tuition.Title,
            p.Tuition.Student.FullName
        ));
    }

    [HttpPost]
    [Authorize(Roles = "BranchManager,Parent,Student")]
    public async Task<ActionResult> CreatePayment(CreatePaymentRequest req)
    {
        // Phụ huynh và học viên chỉ được xem học phí, KHÔNG được tự gửi báo thanh toán
        if (Role is "Parent" or "Student")
        {
            return StatusCode(StatusCodes.Status403Forbidden, new
            {
                message = "Chức năng tự gửi báo thanh toán trực tuyến đã ngừng hỗ trợ. Vui lòng liên hệ trực tiếp trung tâm Roxy Academy (hotline 0326 538 824) để được hướng dẫn nộp học phí."
            });
        }

        var tuition = await db.Tuitions
            .Include(t => t.Student)
            .FirstOrDefaultAsync(t => t.Id == req.TuitionId);

        if (tuition == null)
            return BadRequest(new { message = "Khoản thu học phí không tồn tại." });

        if (tuition.IsCancelled)
            return BadRequest(new { message = "Khoản học phí này đã bị hủy, không thể thực hiện thanh toán." });

        var parent = await db.Users.FindAsync(tuition.Student.ParentId);
        if (parent == null || !parent.IsActive)
            return StatusCode(StatusCodes.Status403Forbidden, new { message = "Tài khoản phụ huynh đã bị khóa, không thể đăng ký lớp hoặc thanh toán mới." });

        if (Role == "Parent" && tuition.Student.ParentId != UserId)
            return StatusCode(StatusCodes.Status403Forbidden, new { message = "Không thể thanh toán khoản thu của học viên khác." });

        if (Role == "BranchManager" && tuition.BranchId != (User.GetBranchId() ?? -1))
            return StatusCode(StatusCodes.Status403Forbidden, new { message = "Không thể thao tác trên khoản thu của cơ sở khác." });

        if (req.Amount <= 0)
            return BadRequest(new { message = "Số tiền thanh toán phải lớn hơn 0." });

        // Kiểm tra số tiền đã xác nhận và số tiền đang chờ duyệt trước khi lưu để chặn nộp trùng / overpay
        var currentConfirmedPaid = await db.Payments
            .Where(p => p.TuitionId == req.TuitionId && p.Status == "Confirmed")
            .SumAsync(p => (decimal?)p.Amount) ?? 0m;

        var currentPendingPaid = await db.Payments
            .Where(p => p.TuitionId == req.TuitionId && p.Status == "PendingConfirm")
            .SumAsync(p => (decimal?)p.Amount) ?? 0m;

        var netAmount = tuition.Amount - tuition.Discount;
        var availableToPay = Math.Max(0m, netAmount - currentConfirmedPaid - currentPendingPaid);

        if (netAmount - currentConfirmedPaid <= 0)
        {
            return BadRequest(new { message = "Khoản học phí này đã được thanh toán đầy đủ, không thể nộp thêm." });
        }

        if (availableToPay <= 0)
        {
            return BadRequest(new
            {
                message = $"Khoản học phí này đang có giao dịch chờ xác nhận ({currentPendingPaid:N0} đ) vừa đủ số tiền còn nợ. Vui lòng chờ nhân viên duyệt hoặc hủy giao dịch chờ trước khi tạo thanh toán mới."
            });
        }

        if (req.Amount > availableToPay)
        {
            var errMsg = currentPendingPaid > 0
                ? $"Số tiền thanh toán ({req.Amount:N0} đ) vượt quá số tiền còn có thể nộp ({availableToPay:N0} đ). Tổng phải thu: {netAmount:N0} đ, đã xác nhận: {currentConfirmedPaid:N0} đ, đang chờ duyệt: {currentPendingPaid:N0} đ."
                : $"Số tiền thanh toán ({req.Amount:N0} đ) vượt quá số tiền còn nợ ({availableToPay:N0} đ). Tổng phải thu: {netAmount:N0} đ, đã thanh toán: {currentConfirmedPaid:N0} đ.";

            return BadRequest(new { message = errMsg });
        }

        // Logic trạng thái:
        // Quản lý cơ sở thu trực tiếp (BranchManager) -> "Confirmed", tự động gán ConfirmedBy
        // Phụ huynh nộp qua App -> "PendingConfirm", chờ quản lý cơ sở kiểm tra xác nhận
        var status = IsBranchManager ? "Confirmed" : "PendingConfirm";
        var confirmedBy = IsBranchManager ? UserId : (int?)null;
        var confirmedAt = IsBranchManager ? DateTime.UtcNow : (DateTime?)null;

        var payment = new Payment
        {
            TuitionId = req.TuitionId,
            Amount = req.Amount,
            PaymentMethod = req.PaymentMethod,
            Status = status,
            TransactionCode = req.TransactionCode?.Trim(),
            ProofImageUrl = req.ProofImageUrl?.Trim(),
            PaidAt = req.PaidAt ?? DateTime.UtcNow,
            ConfirmedBy = confirmedBy,
            ConfirmedAt = confirmedAt,
            Note = req.Note?.Trim(),
            CreatedAt = DateTime.UtcNow
        };

        db.Payments.Add(payment);
        await db.SaveChangesAsync();

        // Gửi thông báo đến phụ huynh (nếu có tài khoản) khi quản lý cơ sở ghi nhận thanh toán,
        // hoặc gửi thông báo đến quản lý cơ sở đang hoạt động khi phụ huynh gửi yêu cầu chờ xác nhận
        try
        {
            if (IsBranchManager && tuition.Student.ParentId > 0)
            {
                db.Notifications.Add(new Notification
                {
                    UserId = tuition.Student.ParentId,
                    Title = "Biên nhận học phí mới",
                    Body = $"Khoản thanh toán {payment.Amount:N0} đ cho '{tuition.Title}' của học viên {tuition.Student.FullName} đã được ghi nhận.",
                    Type = "Tuition",
                    RefId = tuition.Id,
                    IsRead = false,
                    CreatedAt = DateTime.UtcNow
                });
                await db.SaveChangesAsync();
            }
            else if (payment.Status == "PendingConfirm")
            {
                var branchManagerRecipientIds = await db.Users
                    .AsNoTracking()
                    .Where(u => u.IsActive && u.Role == "BranchManager" && u.BranchId == tuition.BranchId)
                    .Select(u => u.Id)
                    .Distinct()
                    .ToListAsync();

                if (branchManagerRecipientIds.Count > 0)
                {
                    var txCodePart = string.IsNullOrWhiteSpace(payment.TransactionCode)
                        ? string.Empty
                        : $" (mã GD: {payment.TransactionCode})";
                    var body = $"Học viên {tuition.Student.FullName} vừa gửi yêu cầu thanh toán {payment.Amount:N0} đ cho '{tuition.Title}'{txCodePart}.";
                    var nowUtc = DateTime.UtcNow;

                    var notifications = branchManagerRecipientIds.Select(userId => new Notification
                    {
                        UserId = userId,
                        Title = "Có thanh toán mới cần xác nhận",
                        Body = body,
                        Type = "Payment",
                        RefId = payment.Id,
                        IsRead = false,
                        CreatedAt = nowUtc
                    });

                    db.Notifications.AddRange(notifications);
                    await db.SaveChangesAsync();
                }
            }
        }
        catch
        {
            // Email/Notification lỗi không làm ảnh hưởng việc lưu thanh toán thành công
        }

        return CreatedAtAction(nameof(GetPayment), new { id = payment.Id }, new
        {
            message = IsBranchManager ? "Ghi nhận thanh toán thành công!" : "Gửi yêu cầu thanh toán thành công, vui lòng chờ nhân viên xác nhận!",
            id = payment.Id,
            status = payment.Status,
            amount = payment.Amount
        });
    }

    [HttpPut("{id}/confirm")]
    [Authorize(Roles = "BranchManager")]
    public async Task<IActionResult> ConfirmPayment(int id, ConfirmPaymentRequest req)
    {
        var payment = await db.Payments
            .Include(p => p.Tuition)
                .ThenInclude(t => t.Student)
            .FirstOrDefaultAsync(p => p.Id == id);

        if (payment == null)
            return NotFound(new { message = "Không tìm thấy giao dịch thanh toán này." });

        if (Role == "BranchManager" && payment.Tuition.BranchId != (User.GetBranchId() ?? -1))
            return StatusCode(StatusCodes.Status403Forbidden, new { message = "Không thể xác nhận giao dịch của cơ sở khác." });

        if (payment.Status != "PendingConfirm")
            return BadRequest(new { message = $"Chỉ có thể duyệt các giao dịch đang ở trạng thái 'PendingConfirm' (trạng thái hiện tại: '{payment.Status}')." });

        if (payment.Tuition.IsCancelled)
            return BadRequest(new { message = "Khoản học phí này đã bị hủy, không thể xác nhận thanh toán." });

        if (req.Status == "Confirmed")
        {
            // Kiểm tra overpay trước khi confirm để tránh lỗi trigger TR_Payments_NoOverpay (500)
            var otherConfirmedPaid = await db.Payments
                .Where(p => p.TuitionId == payment.TuitionId && p.Id != payment.Id && p.Status == "Confirmed")
                .SumAsync(p => (decimal?)p.Amount) ?? 0m;

            var netAmount = payment.Tuition.Amount - payment.Tuition.Discount;
            if (otherConfirmedPaid + payment.Amount > netAmount)
            {
                var remaining = Math.Max(0m, netAmount - otherConfirmedPaid);
                return BadRequest(new
                {
                    message = $"Không thể xác nhận: Số tiền của giao dịch ({payment.Amount:N0} đ) cộng với số tiền đã thanh toán ({otherConfirmedPaid:N0} đ) vượt quá tổng số phải thu ({netAmount:N0} đ). Số tiền còn nợ tối đa là {remaining:N0} đ."
                });
            }
        }

        payment.Status = req.Status;
        if (!string.IsNullOrWhiteSpace(req.Note))
            payment.Note = req.Note.Trim();

        // Thỏa mãn CK_Payments_Reviewed: Cứ đổi trạng thái (Confirmed/Rejected) là phải lưu dấu vết người duyệt
        payment.ConfirmedBy = UserId;
        payment.ConfirmedAt = DateTime.UtcNow;
        if (!payment.PaidAt.HasValue)
            payment.PaidAt = DateTime.UtcNow;

        await db.SaveChangesAsync();

        // Gửi thông báo đến phụ huynh khi giao dịch được xác nhận hoặc bị từ chối
        try
        {
            if (payment.Tuition.Student.ParentId > 0)
            {
                var statusText = req.Status == "Confirmed" ? "đã được xác nhận" : "bị từ chối";
                db.Notifications.Add(new Notification
                {
                    UserId = payment.Tuition.Student.ParentId,
                    Title = req.Status == "Confirmed" ? "Thanh toán học phí thành công" : "Thanh toán học phí bị từ chối",
                    Body = $"Giao dịch thanh toán {payment.Amount:N0} đ cho '{payment.Tuition.Title}' {statusText}.{(string.IsNullOrWhiteSpace(req.Note) ? "" : $" Ghi chú: {req.Note}")}",
                    Type = "Tuition",
                    RefId = payment.TuitionId,
                    IsRead = false,
                    CreatedAt = DateTime.UtcNow
                });
                await db.SaveChangesAsync();
            }
        }
        catch
        {
            // Email/Notification lỗi không làm ảnh hưởng việc xác nhận giao dịch thành công
        }

        return Ok(new
        {
            message = req.Status == "Confirmed" ? "Xác nhận thanh toán thành công!" : "Đã từ chối giao dịch thanh toán.",
            id = payment.Id,
            status = payment.Status
        });
    }

    [HttpPut("{id}/cancel")]
    [HttpPut("{id}/void")]
    [Authorize(Roles = "BranchManager")]
    public async Task<IActionResult> CancelPayment(
        int id,
        [FromBody(EmptyBodyBehavior = EmptyBodyBehavior.Allow)] CancelPaymentRequest? req = null)
    {
        var payment = await db.Payments
            .Include(p => p.Tuition)
                .ThenInclude(t => t.Student)
            .FirstOrDefaultAsync(p => p.Id == id);

        if (payment == null)
            return NotFound(new { message = "Không tìm thấy giao dịch thanh toán này." });

        if (Role == "BranchManager" && payment.Tuition.BranchId != (User.GetBranchId() ?? -1))
            return StatusCode(StatusCodes.Status403Forbidden, new { message = "Không thể hủy giao dịch của cơ sở khác." });

        if (payment.Status != "PendingConfirm")
            return BadRequest(new { message = "Chỉ có thể hủy (void) giao dịch đang ở trạng thái Chờ xác nhận (PendingConfirm)." });

        var reason = !string.IsNullOrWhiteSpace(req?.Reason) ? req.Reason.Trim() : req?.Note?.Trim();
        if (string.IsNullOrWhiteSpace(reason))
            return BadRequest(new { message = "Vui lòng nhập lý do hủy giao dịch thanh toán." });

        var voidNote = $"[Hủy giao dịch]: {reason}";
        payment.Status = "Rejected";
        payment.ConfirmedBy = UserId;
        payment.ConfirmedAt = DateTime.UtcNow;
        payment.Note = voidNote.Length > 500 ? voidNote.Substring(0, 500) : voidNote;

        await db.SaveChangesAsync();

        try
        {
            if (payment.Tuition.Student.ParentId > 0)
            {
                db.Notifications.Add(new Notification
                {
                    UserId = payment.Tuition.Student.ParentId,
                    Title = "Giao dịch thanh toán đã bị hủy",
                    Body = $"Giao dịch thanh toán {payment.Amount:N0} đ cho '{payment.Tuition.Title}' đã bị hủy. Lý do: {reason}",
                    Type = "Tuition",
                    RefId = payment.TuitionId,
                    IsRead = false,
                    CreatedAt = DateTime.UtcNow
                });
                await db.SaveChangesAsync();
            }
        }
        catch
        {
            // Notification lỗi không làm ảnh hưởng việc hủy giao dịch thành công
        }

        return Ok(new
        {
            message = "Đã hủy giao dịch thanh toán đang chờ duyệt.",
            id = payment.Id,
            status = payment.Status
        });
    }

    /// <summary>
    /// Xuất PDF danh sách giao dịch thanh toán theo tháng/năm phát sinh (giờ VN UTC+7) và cơ sở.
    /// </summary>
    [HttpGet("export-pdf")]
    [Authorize(Roles = "SuperAdmin,BranchManager")]
    public async Task<IActionResult> ExportPdf(
        [FromQuery] int? month = null,
        [FromQuery] int? year = null,
        [FromQuery] int? branchId = null)
    {
        if (month.HasValue && month.Value is < 1 or > 12)
            return BadRequest(new { message = "Tháng phải nằm trong khoảng từ 1 đến 12." });

        if (year.HasValue && year.Value is < 2000 or > 2100)
            return BadRequest(new { message = "Năm phải nằm trong khoảng từ 2000 đến 2100." });

        int? effectiveBranchId = branchId;
        if (IsBranchManager)
        {
            var userBranchId = User.GetBranchId() ?? -1;
            if (userBranchId <= 0 || (branchId.HasValue && branchId.Value != userBranchId))
            {
                return StatusCode(StatusCodes.Status403Forbidden, new
                {
                    message = "Bạn chỉ có quyền xuất danh sách thanh toán thuộc cơ sở của mình."
                });
            }
            effectiveBranchId = userBranchId;
        }

        var vnNow = DateTime.UtcNow.AddHours(7);

        var q = db.Payments
            .AsNoTracking()
            .AsQueryable();

        if (effectiveBranchId.HasValue)
            q = q.Where(p => p.Tuition.BranchId == effectiveBranchId.Value);

        if (month.HasValue || year.HasValue)
        {
            var targetYear = year ?? vnNow.Year;
            DateTime startVn;
            DateTime endVn;

            if (month.HasValue)
            {
                startVn = new DateTime(targetYear, month.Value, 1, 0, 0, 0, DateTimeKind.Unspecified);
                endVn = startVn.AddMonths(1);
            }
            else
            {
                startVn = new DateTime(targetYear, 1, 1, 0, 0, 0, DateTimeKind.Unspecified);
                endVn = startVn.AddYears(1);
            }

            var startUtc = startVn.AddHours(-7);
            var endUtc = endVn.AddHours(-7);
            q = q.Where(p => (p.PaidAt ?? p.CreatedAt) >= startUtc && (p.PaidAt ?? p.CreatedAt) < endUtc);
        }

        var rawItems = await q
            .OrderBy(p => p.Tuition.Branch.BranchName)
            .ThenBy(p => p.Tuition.BranchId)
            .ThenByDescending(p => p.PaidAt ?? p.CreatedAt)
            .ThenByDescending(p => p.Id)
            .Select(p => new
            {
                p.Id,
                BranchId = p.Tuition.BranchId,
                BranchName = p.Tuition.Branch.BranchName,
                p.TransactionCode,
                TransactionAtUtc = p.PaidAt ?? p.CreatedAt,
                StudentName = p.Tuition.Student.FullName,
                TuitionTitle = p.Tuition.Title,
                p.Amount,
                p.PaymentMethod,
                p.Status,
                ConfirmedByName = p.ConfirmedByNavigation != null ? p.ConfirmedByNavigation.FullName : null
            })
            .ToListAsync();

        var mappedByBranch = rawItems
            .GroupBy(p => p.BranchId)
            .ToDictionary(
                g => g.Key,
                g => (
                    BranchName: g.First().BranchName,
                    Items: (IReadOnlyList<PaymentPdfItem>)g.Select(p => new PaymentPdfItem(
                        p.Id,
                        string.IsNullOrWhiteSpace(p.TransactionCode) ? $"#PAY-{p.Id}" : p.TransactionCode,
                        p.TransactionAtUtc.AddHours(7),
                        p.StudentName,
                        p.TuitionTitle,
                        p.Amount,
                        p.PaymentMethod,
                        p.Status,
                        p.ConfirmedByName
                    )).ToList()
                ));

        List<PaymentPdfBranchGroup> branchGroups;
        string branchScopeLabel;
        string branchSlug;
        var groupByBranch = !effectiveBranchId.HasValue;

        if (effectiveBranchId.HasValue)
        {
            var targetBranchId = effectiveBranchId.Value;
            string branchName;
            IReadOnlyList<PaymentPdfItem> items;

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
                items = Array.Empty<PaymentPdfItem>();
            }

            branchGroups = [new PaymentPdfBranchGroup(targetBranchId, branchName, items)];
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
                    .Select(b => new PaymentPdfBranchGroup(
                        b.Id,
                        b.BranchName,
                        mappedByBranch.TryGetValue(b.Id, out var found)
                            ? found.Items
                            : Array.Empty<PaymentPdfItem>()))
                    .ToList();
            }
        }

        var (periodLabel, periodSlug) = FormatPeriodLabels(month, year, vnNow.Year);

        var reportModel = new PaymentPdfReportModel(
            periodLabel,
            branchScopeLabel,
            groupByBranch,
            vnNow,
            branchGroups);

        var pdfBytes = paymentPdfService.GeneratePaymentsPdf(reportModel);
        var fileName = $"ThanhToan-{periodSlug}-{branchSlug}.pdf";

        return File(pdfBytes, "application/pdf", fileName);
    }

    private static (string Label, string Slug) FormatPeriodLabels(int? month, int? year, int defaultYear)
    {
        if (month.HasValue)
        {
            var effectiveYear = year ?? defaultYear;
            return ($"Tháng {month.Value:D2}/{effectiveYear}", $"{effectiveYear}-{month.Value:D2}");
        }

        if (year.HasValue)
            return ($"Năm {year.Value} (Tất cả các tháng)", $"{year.Value}-TatCaThang");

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
