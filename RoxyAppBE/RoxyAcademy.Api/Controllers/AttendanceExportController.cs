using System.Globalization;
using System.Text;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using RoxyAcademy.Api.Data;
using RoxyAcademy.Api.Extensions;
using RoxyAcademy.Api.Models;
using RoxyAcademy.Api.Services;

namespace RoxyAcademy.Api.Controllers;

[Route("api/attendance-export")]
[ApiController]
[Authorize(Roles = "SuperAdmin,BranchManager,Teacher")]
public class AttendanceExportController(RoxyDbContext db, IAttendancePdfService pdfService) : ControllerBase
{
    private static readonly HashSet<string> ValidPositions = new(StringComparer.Ordinal)
    {
        "Teacher",
        "BranchManager",
        "Staff",
        "CivilServant",
        "Accountant"
    };

    private string Role => User.GetRole();
    private int CurrentUserId => User.GetUserId();
    private static DateTime VnNow => DateTime.UtcNow.AddHours(7);

    /// <summary>
    /// Xuất PDF bảng chấm công tháng cho 1 giáo viên hoặc 1 nhân sự (chấm ngày công).
    /// - SuperAdmin: xuất được mọi người.
    /// - BranchManager: chỉ xuất được người thuộc chi nhánh mình hoặc chính mình.
    /// - Teacher: chỉ xuất được của chính mình (userId == CurrentUserId); gọi người khác trả 403.
    /// </summary>
    [HttpGet("user/{userId:int}/pdf")]
    public async Task<IActionResult> ExportUserPdf(
        int userId,
        [FromQuery] int? year = null,
        [FromQuery] int? month = null)
    {
        var vnNow = VnNow;
        var targetYear = year ?? vnNow.Year;
        var targetMonth = month ?? vnNow.Month;

        if (targetMonth < 1 || targetMonth > 12 || targetYear < 2000 || targetYear > 2100)
        {
            return BadRequest(new { message = "Tháng hoặc năm không hợp lệ." });
        }

        if (Role == "Teacher" && userId != CurrentUserId)
        {
            return StatusCode(StatusCodes.Status403Forbidden, new
            {
                message = "Bạn chỉ có quyền xuất bảng chấm công của chính mình."
            });
        }

        var targetUser = await db.Users
            .AsNoTracking()
            .Include(u => u.Branch)
            .FirstOrDefaultAsync(u => u.Id == userId);

        if (targetUser == null)
        {
            return NotFound(new { message = "Không tìm thấy nhân sự hoặc giáo viên này." });
        }

        if (targetUser.Role is not ("Teacher" or "Staff" or "BranchManager"))
        {
            return BadRequest(new
            {
                message = "Chỉ hỗ trợ xuất bảng chấm công cho Giáo viên, Nhân sự và Quản lý chi nhánh."
            });
        }

        if (Role == "BranchManager")
        {
            var userBranchId = User.GetBranchId() ?? -1;
            if (targetUser.Id != CurrentUserId && targetUser.BranchId != userBranchId)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new
                {
                    message = "Bạn chỉ có quyền xuất bảng chấm công cho nhân sự thuộc chi nhánh của mình."
                });
            }
        }

        var startDate = new DateOnly(targetYear, targetMonth, 1);
        var endDate = startDate.AddMonths(1).AddDays(-1);

        AttendancePdfPerson personModel;
        if (targetUser.Role == "Teacher")
        {
            var teacherBranchFilter = Role == "Teacher" ? (User.GetBranchId() ?? -1) : (int?)null;
            var schedules = await db.Schedules
                .AsNoTracking()
                .Include(s => s.Class)
                .Include(s => s.TeacherAttendances)
                .Where(s =>
                    s.StudyDate >= startDate &&
                    s.StudyDate <= endDate &&
                    s.Status != "Cancelled" &&
                    (!teacherBranchFilter.HasValue || s.Class.BranchId == teacherBranchFilter.Value) &&
                    (s.Class.TeacherId == targetUser.Id ||
                     s.Class.AssistantTeacherId == targetUser.Id ||
                     s.TeacherAttendances.Any(ta => ta.TeacherId == targetUser.Id)))
                .OrderBy(s => s.StudyDate)
                .ThenBy(s => s.StartTime)
                .ToListAsync();

            personModel = BuildTeacherPdfModel(targetUser, targetYear, targetMonth, schedules);
        }
        else
        {
            var records = await db.StaffDailyAttendances
                .AsNoTracking()
                .Where(a => a.UserId == targetUser.Id && a.WorkDate >= startDate && a.WorkDate <= endDate)
                .OrderBy(a => a.WorkDate)
                .ToListAsync();

            personModel = BuildStaffPdfModel(targetUser, targetYear, targetMonth, records);
        }

        var pdfBytes = pdfService.GenerateMonthlyAttendancePdf([personModel]);
        var nameSegment = SanitizeFileNameSegment(targetUser.FullName, $"User{targetUser.Id}");
        var fileName = $"ChamCong-Thang-{targetMonth:D2}-{targetYear}-{nameSegment}.pdf";

        return File(pdfBytes, "application/pdf", fileName);
    }

    /// <summary>
    /// Xuất PDF bảng chấm công tháng cho toàn chi nhánh (mỗi người 1 trang riêng biệt).
    /// - SuperAdmin: xuất theo branchId hoặc toàn bộ nếu không truyền branchId.
    /// - BranchManager: chỉ xuất được chi nhánh mình; truyền branchId khác trả 403.
    /// - Teacher: trả 403 Forbidden.
    /// </summary>
    [HttpGet("branch/pdf")]
    [Authorize(Roles = "SuperAdmin,BranchManager")]
    public async Task<IActionResult> ExportBranchPdf(
        [FromQuery] int? year = null,
        [FromQuery] int? month = null,
        [FromQuery] int? branchId = null,
        [FromQuery] string? position = null)
    {
        var vnNow = VnNow;
        var targetYear = year ?? vnNow.Year;
        var targetMonth = month ?? vnNow.Month;

        if (targetMonth < 1 || targetMonth > 12 || targetYear < 2000 || targetYear > 2100)
        {
            return BadRequest(new { message = "Tháng hoặc năm không hợp lệ." });
        }

        string? normalizedPosition = null;
        if (!string.IsNullOrWhiteSpace(position))
        {
            normalizedPosition = position.Trim();
            if (!ValidPositions.Contains(normalizedPosition))
            {
                return BadRequest(new { message = "Bộ lọc chức vụ không hợp lệ." });
            }
        }

        int? effectiveBranchId = branchId;
        if (Role == "BranchManager")
        {
            var userBranchId = User.GetBranchId() ?? -1;
            if (branchId.HasValue && branchId.Value != userBranchId)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new
                {
                    message = "Bạn chỉ có quyền xuất bảng chấm công thuộc chi nhánh của mình."
                });
            }
            effectiveBranchId = userBranchId;
        }

        var usersQuery = db.Users
            .AsNoTracking()
            .Include(u => u.Branch)
            .Where(u => u.IsActive && (u.Role == "Teacher" || u.Role == "Staff" || u.Role == "BranchManager"));

        if (effectiveBranchId.HasValue)
        {
            var targetBranchId = effectiveBranchId.Value;
            if (Role == "BranchManager")
            {
                usersQuery = usersQuery.Where(u => u.BranchId == targetBranchId || u.Id == CurrentUserId);
            }
            else
            {
                usersQuery = usersQuery.Where(u => u.BranchId == targetBranchId);
            }
        }

        if (normalizedPosition != null)
        {
            usersQuery = usersQuery.Where(u =>
                u.Position == normalizedPosition ||
                (u.Position == null && u.Role == normalizedPosition));
        }

        var users = await usersQuery
            .OrderBy(u => u.Branch != null ? u.Branch.BranchName : "")
            .ThenBy(u => u.Role == "BranchManager" ? 0 : (u.Role == "Staff" ? 1 : 2))
            .ThenBy(u => u.FullName)
            .ThenBy(u => u.Id)
            .ToListAsync();

        if (users.Count == 0)
        {
            return NotFound(new { message = "Không có giáo viên hoặc nhân sự nào phù hợp để xuất bảng chấm công." });
        }

        var startDate = new DateOnly(targetYear, targetMonth, 1);
        var endDate = startDate.AddMonths(1).AddDays(-1);

        var teacherIds = users.Where(u => u.Role == "Teacher").Select(u => u.Id).ToList();
        var staffIds = users.Where(u => u.Role != "Teacher").Select(u => u.Id).ToList();

        var allTeacherSchedules = teacherIds.Count > 0
            ? await db.Schedules
                .AsNoTracking()
                .Include(s => s.Class)
                .Include(s => s.TeacherAttendances)
                .Where(s =>
                    s.StudyDate >= startDate &&
                    s.StudyDate <= endDate &&
                    s.Status != "Cancelled" &&
                    ((s.Class.TeacherId.HasValue && teacherIds.Contains(s.Class.TeacherId.Value)) ||
                     (s.Class.AssistantTeacherId.HasValue && teacherIds.Contains(s.Class.AssistantTeacherId.Value)) ||
                     s.TeacherAttendances.Any(ta => teacherIds.Contains(ta.TeacherId))))
                .OrderBy(s => s.StudyDate)
                .ThenBy(s => s.StartTime)
                .ToListAsync()
            : [];

        var staffRecordsByUser = staffIds.Count > 0
            ? (await db.StaffDailyAttendances
                .AsNoTracking()
                .Where(a => staffIds.Contains(a.UserId) && a.WorkDate >= startDate && a.WorkDate <= endDate)
                .OrderBy(a => a.WorkDate)
                .ToListAsync())
                .GroupBy(a => a.UserId)
                .ToDictionary(g => g.Key, g => g.ToList())
            : new Dictionary<int, List<StaffDailyAttendance>>();

        var peopleModels = new List<AttendancePdfPerson>(users.Count);
        foreach (var u in users)
        {
            if (u.Role == "Teacher")
            {
                var teacherSchedules = allTeacherSchedules
                    .Where(s =>
                        s.Class.TeacherId == u.Id ||
                        s.Class.AssistantTeacherId == u.Id ||
                        s.TeacherAttendances.Any(ta => ta.TeacherId == u.Id))
                    .ToList();

                peopleModels.Add(BuildTeacherPdfModel(u, targetYear, targetMonth, teacherSchedules));
            }
            else
            {
                staffRecordsByUser.TryGetValue(u.Id, out var recs);
                peopleModels.Add(BuildStaffPdfModel(u, targetYear, targetMonth, recs ?? []));
            }
        }

        var pdfBytes = pdfService.GenerateMonthlyAttendancePdf(peopleModels);

        string branchLabel = "TatCaChiNhanh";
        if (effectiveBranchId.HasValue)
        {
            var branchName = users.FirstOrDefault(u => u.BranchId == effectiveBranchId.Value)?.Branch?.BranchName
                ?? await db.Branches.AsNoTracking()
                    .Where(b => b.Id == effectiveBranchId.Value)
                    .Select(b => b.BranchName)
                    .FirstOrDefaultAsync()
                ?? $"ChiNhanh{effectiveBranchId.Value}";

            branchLabel = SanitizeFileNameSegment(branchName, $"ChiNhanh{effectiveBranchId.Value}");
        }

        var fileName = $"ChamCong-Thang-{targetMonth:D2}-{targetYear}-{branchLabel}.pdf";
        return File(pdfBytes, "application/pdf", fileName);
    }

    private static TeacherMonthlyPdfModel BuildTeacherPdfModel(
        User teacher,
        int year,
        int month,
        IReadOnlyList<Schedule> schedules)
    {
        int mainSessions = 0;
        int assistantSessions = 0;
        int substituteSessions = 0;
        int totalPresent = 0;
        int absent = 0;
        int unmarked = 0;

        var sessionItems = new List<TeacherMonthlyPdfSessionItem>(schedules.Count);

        foreach (var s in schedules)
        {
            var rec = s.TeacherAttendances.FirstOrDefault(ta => ta.TeacherId == teacher.Id);
            string roleInSession;
            string? status = null;
            string? note = null;

            if (rec != null)
            {
                roleInSession = rec.RoleInSession;
                status = string.Equals(rec.Status, "AbsentSubstitute", StringComparison.Ordinal)
                    ? "Absent"
                    : rec.Status;
                note = rec.Note;

                if (status == "Present")
                {
                    totalPresent++;
                    if (roleInSession == "Assistant") assistantSessions++;
                    else if (roleInSession == "Substitute") substituteSessions++;
                    else mainSessions++;
                }
                else
                {
                    absent++;
                }
            }
            else
            {
                roleInSession = s.Class.TeacherId == teacher.Id
                    ? "Main"
                    : (s.Class.AssistantTeacherId == teacher.Id ? "Assistant" : "Substitute");
                unmarked++;
            }

            sessionItems.Add(new TeacherMonthlyPdfSessionItem(
                s.StudyDate,
                s.StartTime,
                s.EndTime,
                s.Class.ClassName,
                s.Room,
                roleInSession,
                status,
                note));
        }

        return new TeacherMonthlyPdfModel(
            teacher.Id,
            teacher.FullName,
            MapPositionLabel(teacher.Position, teacher.Role),
            teacher.Branch?.BranchName ?? "",
            year,
            month,
            mainSessions,
            assistantSessions,
            substituteSessions,
            totalPresent,
            absent,
            unmarked,
            sessionItems);
    }

    private static StaffMonthlyPdfModel BuildStaffPdfModel(
        User staff,
        int year,
        int month,
        IReadOnlyList<StaffDailyAttendance> records)
    {
        var presentDays = records.Count(r => r.Status == "Present");
        var excusedDays = records.Count(r => r.Status == "ExcusedAbsent");
        var unexcusedDays = records.Count(r => r.Status == "UnexcusedAbsent");

        var items = records
            .Select(r => new StaffMonthlyPdfRecordItem(r.WorkDate, r.Status, r.Note))
            .ToList();

        return new StaffMonthlyPdfModel(
            staff.Id,
            staff.FullName,
            MapPositionLabel(staff.Position, staff.Role),
            staff.Branch?.BranchName ?? "",
            year,
            month,
            presentDays,
            excusedDays,
            unexcusedDays,
            items);
    }

    private static string MapPositionLabel(string? position, string role)
    {
        var key = !string.IsNullOrWhiteSpace(position) ? position.Trim() : role;
        return key switch
        {
            "Teacher" => "Giáo viên",
            "BranchManager" => "Quản lý chi nhánh",
            "Staff" => "Nhân viên",
            "CivilServant" => "Giáo vụ",
            "Accountant" => "Kế toán",
            _ => key
        };
    }

    private static string SanitizeFileNameSegment(string? input, string fallback)
    {
        if (string.IsNullOrWhiteSpace(input)) return fallback;

        var normalized = input.Trim().Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(normalized.Length);

        foreach (var ch in normalized)
        {
            var category = CharUnicodeInfo.GetUnicodeCategory(ch);
            if (category == UnicodeCategory.NonSpacingMark) continue;

            if (ch == 'đ') sb.Append('d');
            else if (ch == 'Đ') sb.Append('D');
            else if (char.IsAsciiLetterOrDigit(ch)) sb.Append(ch);
            else if (char.IsWhiteSpace(ch) || ch == '-' || ch == '_')
            {
                if (sb.Length > 0 && sb[^1] != '-') sb.Append('-');
            }
        }

        var result = sb.ToString().Trim('-');
        return string.IsNullOrEmpty(result) ? fallback : result;
    }
}
