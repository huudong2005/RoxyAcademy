using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using RoxyAcademy.Api.Data;
using RoxyAcademy.Api.Dtos;
using RoxyAcademy.Api.Extensions;
using RoxyAcademy.Api.Models;

namespace RoxyAcademy.Api.Controllers;

[Route("api/staff-daily-attendances")]
[ApiController]
[Authorize(Roles = "SuperAdmin,BranchManager")]
public class StaffDailyAttendancesController(RoxyDbContext db) : ControllerBase
{
    private static readonly HashSet<string> ValidStatuses = new(StringComparer.Ordinal)
    {
        "Present",
        "ExcusedAbsent",
        "UnexcusedAbsent"
    };

    private string Role => User.GetRole();
    private int CurrentUserId => User.GetUserId();
    private static DateTime VnNow => DateTime.UtcNow.AddHours(7);

    [HttpGet("summary")]
    public async Task<ActionResult<IEnumerable<StaffDailyAttendanceSummaryDto>>> GetSummary(
        [FromQuery] int? year,
        [FromQuery] int? month,
        [FromQuery] string? position,
        [FromQuery] int? branchId)
    {
        var vnNow = VnNow;
        var targetYear = year ?? vnNow.Year;
        var targetMonth = month ?? vnNow.Month;

        if (targetMonth < 1 || targetMonth > 12 || targetYear < 2000 || targetYear > 2100)
        {
            return BadRequest(new { message = "Tháng hoặc năm không hợp lệ." });
        }

        var usersQuery = db.Users
            .AsNoTracking()
            .Include(u => u.Branch)
            .Where(u => u.IsActive && (u.Role == "Staff" || u.Role == "BranchManager"));

        if (Role == "BranchManager")
        {
            var userBranchId = User.GetBranchId() ?? -1;
            if (branchId.HasValue && branchId.Value != userBranchId)
            {
                return Ok(Array.Empty<StaffDailyAttendanceSummaryDto>());
            }

            usersQuery = usersQuery.Where(u =>
                (u.Role == "Staff" && u.BranchId == userBranchId) ||
                u.Id == CurrentUserId);
        }
        else if (branchId.HasValue)
        {
            usersQuery = usersQuery.Where(u => u.BranchId == branchId.Value);
        }

        if (!string.IsNullOrWhiteSpace(position))
        {
            var pos = position.Trim();
            usersQuery = usersQuery.Where(u => u.Position == pos);
        }

        var staffUsers = await usersQuery
            .OrderBy(u => u.FullName)
            .ThenBy(u => u.Id)
            .ToListAsync();

        if (staffUsers.Count == 0)
        {
            return Ok(Array.Empty<StaffDailyAttendanceSummaryDto>());
        }

        var startDate = new DateOnly(targetYear, targetMonth, 1);
        var endDate = startDate.AddMonths(1).AddDays(-1);
        var userIds = staffUsers.Select(u => u.Id).ToList();

        var records = await db.StaffDailyAttendances
            .AsNoTracking()
            .Where(a => userIds.Contains(a.UserId) && a.WorkDate >= startDate && a.WorkDate <= endDate)
            .Select(a => new { a.UserId, a.Status })
            .ToListAsync();

        var statsByUser = records
            .GroupBy(r => r.UserId)
            .ToDictionary(
                g => g.Key,
                g => (
                    Present: g.Count(x => x.Status == "Present"),
                    Excused: g.Count(x => x.Status == "ExcusedAbsent"),
                    Unexcused: g.Count(x => x.Status == "UnexcusedAbsent")
                ));

        var result = staffUsers.Select(u =>
        {
            statsByUser.TryGetValue(u.Id, out var st);
            return new StaffDailyAttendanceSummaryDto(
                u.Id,
                u.FullName,
                u.PhoneNumber,
                u.Position,
                u.BranchId,
                u.Branch?.BranchName,
                st.Present,
                st.Excused,
                st.Unexcused
            );
        }).ToList();

        return Ok(result);
    }

    [HttpGet("user/{userId:int}")]
    public async Task<ActionResult<StaffDailyAttendanceUserDetailDto>> GetUserDetail(
        int userId,
        [FromQuery] int? year,
        [FromQuery] int? month)
    {
        var vnNow = VnNow;
        var targetYear = year ?? vnNow.Year;
        var targetMonth = month ?? vnNow.Month;

        if (targetMonth < 1 || targetMonth > 12 || targetYear < 2000 || targetYear > 2100)
        {
            return BadRequest(new { message = "Tháng hoặc năm không hợp lệ." });
        }

        var (targetUser, errorResult) = await ValidateTargetUserAsync(userId, forWrite: false);
        if (errorResult != null) return errorResult;

        var startDate = new DateOnly(targetYear, targetMonth, 1);
        var endDate = startDate.AddMonths(1).AddDays(-1);

        var rawRecords = await db.StaffDailyAttendances
            .AsNoTracking()
            .Include(a => a.MarkedByUser)
            .Where(a => a.UserId == userId && a.WorkDate >= startDate && a.WorkDate <= endDate)
            .OrderBy(a => a.WorkDate)
            .ToListAsync();

        var records = rawRecords.Select(a => new StaffDailyAttendanceRecordDto(
            a.Id,
            a.WorkDate,
            a.Status,
            a.Note,
            a.MarkedBy,
            a.MarkedByUser?.FullName,
            DateTime.SpecifyKind(a.UpdatedAt, DateTimeKind.Utc)
        )).ToList();

        return Ok(new StaffDailyAttendanceUserDetailDto(
            targetUser!.Id,
            targetUser.FullName,
            targetUser.PhoneNumber,
            targetUser.Position,
            targetUser.BranchId,
            targetUser.Branch?.BranchName,
            targetYear,
            targetMonth,
            records
        ));
    }

    [HttpPost]
    public async Task<IActionResult> Save([FromBody] SaveStaffDailyAttendanceRequest req)
    {
        if (req.Items == null)
        {
            return BadRequest(new { message = "Danh sách ngày chấm công là bắt buộc." });
        }

        var (targetUser, errorResult) = await ValidateTargetUserAsync(req.UserId, forWrite: true);
        if (errorResult != null) return errorResult;

        // Deduplicate by WorkDate (last item wins) và validate toàn bộ trước khi lưu
        var normalizedItems = new Dictionary<DateOnly, (string? Status, string? Note)>();
        foreach (var item in req.Items)
        {
            string? status = null;
            if (!string.IsNullOrWhiteSpace(item.Status))
            {
                status = item.Status.Trim();
                if (!ValidStatuses.Contains(status))
                {
                    return BadRequest(new
                    {
                        message = "Trạng thái chấm ngày công không hợp lệ. Chỉ chấp nhận: Present, ExcusedAbsent, UnexcusedAbsent (hoặc để trống để xóa)."
                    });
                }
            }

            var note = string.IsNullOrWhiteSpace(item.Note) ? null : item.Note.Trim();
            if (note != null && note.Length > 500)
            {
                return BadRequest(new { message = "Ghi chú không vượt quá 500 ký tự." });
            }

            normalizedItems[item.WorkDate] = (status, note);
        }

        if (normalizedItems.Count == 0)
        {
            return Ok(new
            {
                message = "Không có thay đổi nào cần lưu.",
                savedCount = 0,
                deletedCount = 0
            });
        }

        // Chặn chấm công ngày tương lai theo giờ Việt Nam (UTC+7); vẫn cho phép xóa (status == null) để dọn dữ liệu sai
        var todayVn = DateOnly.FromDateTime(VnNow);
        if (normalizedItems.Any(kv => kv.Value.Status != null && kv.Key > todayVn))
        {
            return BadRequest(new { message = "Không thể chấm công cho ngày trong tương lai." });
        }

        var dates = normalizedItems.Keys.ToList();
        var existingByDate = await db.StaffDailyAttendances
            .Where(a => a.UserId == targetUser!.Id && dates.Contains(a.WorkDate))
            .ToDictionaryAsync(a => a.WorkDate);

        var nowUtc = DateTime.UtcNow;
        var savedCount = 0;
        var deletedCount = 0;

        foreach (var (workDate, (status, note)) in normalizedItems)
        {
            existingByDate.TryGetValue(workDate, out var existing);

            if (status == null)
            {
                if (existing != null)
                {
                    db.StaffDailyAttendances.Remove(existing);
                    deletedCount++;
                }
                continue;
            }

            if (existing != null)
            {
                existing.Status = status;
                existing.Note = note;
                existing.MarkedBy = CurrentUserId;
                existing.UpdatedAt = nowUtc;
            }
            else
            {
                db.StaffDailyAttendances.Add(new StaffDailyAttendance
                {
                    UserId = targetUser!.Id,
                    WorkDate = workDate,
                    Status = status,
                    Note = note,
                    MarkedBy = CurrentUserId,
                    CreatedAt = nowUtc,
                    UpdatedAt = nowUtc
                });
            }

            savedCount++;
        }

        await db.SaveChangesAsync();

        return Ok(new
        {
            message = "Đã lưu chấm ngày công thành công.",
            savedCount,
            deletedCount
        });
    }

    private async Task<(User? TargetUser, ActionResult? Error)> ValidateTargetUserAsync(int targetUserId, bool forWrite)
    {
        var target = await db.Users
            .AsNoTracking()
            .Include(u => u.Branch)
            .FirstOrDefaultAsync(u => u.Id == targetUserId);

        if (target == null)
        {
            return (null, NotFound(new { message = "Không tìm thấy nhân sự này." }));
        }

        if (target.Role is not ("Staff" or "BranchManager"))
        {
            return (null, BadRequest(new
            {
                message = "Chỉ chấm ngày công cho nhân sự không giảng dạy và Admin chi nhánh. Giáo viên được chấm công theo buổi dạy."
            }));
        }

        if (Role == "BranchManager")
        {
            var currentBranchId = User.GetBranchId();
            var isSelf = target.Id == CurrentUserId;
            var isOwnBranchStaff = target.Role == "Staff" && currentBranchId.HasValue && target.BranchId == currentBranchId.Value;

            if (!isSelf && !isOwnBranchStaff)
            {
                var actionText = forWrite ? "chấm ngày công" : "xem chấm ngày công";
                return (null, StatusCode(StatusCodes.Status403Forbidden, new
                {
                    message = $"Bạn chỉ có quyền {actionText} cho nhân sự thuộc cơ sở của mình hoặc chính mình."
                }));
            }
        }

        return (target, null);
    }
}
