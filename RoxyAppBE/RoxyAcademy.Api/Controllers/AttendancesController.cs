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
public class AttendancesController(RoxyDbContext db) : ControllerBase
{
    private string Role => User.GetRole();
    private int UserId => User.GetUserId();

    [HttpGet]
    public async Task<ActionResult<IEnumerable<AttendanceDto>>> GetAttendances([FromQuery] int scheduleId)
    {
        var schedule = await db.Schedules
            .Include(s => s.Class)
            .FirstOrDefaultAsync(s => s.Id == scheduleId);

        if (schedule == null)
            return NotFound(new { message = "Buổi học không tồn tại." });

        // 1. Phân quyền truy cập buổi học
        if (Role == "BranchManager")
        {
            var userBranchId = User.GetBranchId() ?? -1;
            if (schedule.Class.BranchId != userBranchId)
                return Forbid();
        }
        else if (Role == "Teacher")
        {
            var userBranchId = User.GetBranchId() ?? -1;
            if (schedule.Class.BranchId != userBranchId ||
                (schedule.Class.TeacherId != UserId && schedule.Class.AssistantTeacherId != UserId && schedule.SubstituteTeacherId != UserId))
                return Forbid();
        }
        else if (Role == "Parent" || Role == "Student")
        {
            var windows = await EnrollmentDateHelper.GetEnrollmentWindowsForUserAsync(db, Role, UserId, schedule.ClassId);
            var hasAccess = windows.Any(w => w.ContainsDate(schedule.StudyDate));
            if (!hasAccess)
            {
                hasAccess = Role == "Parent"
                    ? await db.Attendances.AnyAsync(a => a.ScheduleId == scheduleId && a.StudentClass.Student.ParentId == UserId)
                    : await db.Attendances.AnyAsync(a => a.ScheduleId == scheduleId && a.StudentClass.Student.UserId == UserId);
            }
            if (!hasAccess) return Forbid();
        }
        else if (Role != "SuperAdmin")
        {
            return Forbid();
        }

        // 2. Lấy danh sách học viên đang học trong lớp (Status = Active) và ghi danh không muộn hơn ngày buổi học
        var enrollmentCutoffUtc = EnrollmentDateHelper.GetEnrollmentCutoffUtc(schedule.StudyDate);
        var studentClassesQ = db.StudentClasses
            .Include(sc => sc.Student)
            .Where(sc => sc.ClassId == schedule.ClassId
                && sc.Status == "Active"
                && (sc.Student.Status == "Active" || sc.Student.Status == "Trial")
                && sc.RegisteredAt < enrollmentCutoffUtc);

        if (Role == "Parent")
        {
            studentClassesQ = studentClassesQ.Where(sc => sc.Student.ParentId == UserId);
        }
        else if (Role == "Student")
        {
            studentClassesQ = studentClassesQ.Where(sc => sc.Student.UserId == UserId);
        }

        var activeEnrollments = await studentClassesQ.ToListAsync();

        // 3. Lấy các bản ghi điểm danh đã lưu trong DB của buổi học này
        var attendancesQ = db.Attendances
            .Include(a => a.StudentClass).ThenInclude(sc => sc.Student)
            .Include(a => a.MarkedByNavigation)
            .Where(a => a.ScheduleId == scheduleId);

        if (Role == "Parent")
        {
            attendancesQ = attendancesQ.Where(a => a.StudentClass.Student.ParentId == UserId);
        }
        else if (Role == "Student")
        {
            attendancesQ = attendancesQ.Where(a => a.StudentClass.Student.UserId == UserId);
        }

        var existingAttendances = await attendancesQ.ToListAsync();
        var attendanceMap = existingAttendances.ToDictionary(a => a.StudentId);

        var result = new List<AttendanceDto>();

        // Duyệt danh sách học viên Active của lớp để trả về đầy đủ (kể cả chưa điểm danh)
        foreach (var sc in activeEnrollments.OrderBy(sc => sc.Student.FullName))
        {
            if (attendanceMap.TryGetValue(sc.StudentId, out var existing))
            {
                result.Add(new AttendanceDto(
                    existing.Id,
                    scheduleId,
                    sc.StudentId,
                    sc.Student.FullName,
                    sc.Student.Gender,
                    sc.Student.Dob,
                    existing.Status,
                    existing.Note,
                    existing.MarkedBy,
                    existing.MarkedByNavigation?.FullName,
                    existing.MarkedAt
                ));
            }
            else
            {
                // Học viên trong lớp nhưng chưa được điểm danh buổi này
                result.Add(new AttendanceDto(
                    null,
                    scheduleId,
                    sc.StudentId,
                    sc.Student.FullName,
                    sc.Student.Gender,
                    sc.Student.Dob,
                    null,
                    null,
                    null,
                    null,
                    null
                ));
            }
        }

        // Bổ sung các bản ghi đã từng điểm danh trước đây nếu học viên hiện không còn Active (tránh thất lạc lịch sử)
        foreach (var existing in existingAttendances)
        {
            if (!activeEnrollments.Any(sc => sc.StudentId == existing.StudentId))
            {
                result.Add(new AttendanceDto(
                    existing.Id,
                    scheduleId,
                    existing.StudentId,
                    existing.StudentClass?.Student?.FullName,
                    existing.StudentClass?.Student?.Gender,
                    existing.StudentClass?.Student?.Dob,
                    existing.Status,
                    existing.Note,
                    existing.MarkedBy,
                    existing.MarkedByNavigation?.FullName,
                    existing.MarkedAt
                ));
            }
        }

        return Ok(result);
    }

    [HttpPost("bulk")]
    [Authorize(Roles = "Teacher")]
    public async Task<IActionResult> BulkMarkAttendance(BulkAttendanceRequest req)
    {
        var schedule = await db.Schedules.Include(s => s.Class).FirstOrDefaultAsync(s => s.Id == req.ScheduleId);
        if (schedule == null)
            return BadRequest(new { message = "Buổi học không tồn tại." });

        // Quyền điểm danh của Giáo viên: Giáo viên chính, phụ giảng hoặc Giáo viên dạy thay buổi đó (trong cùng chi nhánh)
        var userBranchId = User.GetBranchId() ?? -1;
        if (schedule.Class.BranchId != userBranchId ||
            (schedule.Class.TeacherId != UserId && schedule.Class.AssistantTeacherId != UserId && schedule.SubstituteTeacherId != UserId))
        {
            return StatusCode(StatusCodes.Status403Forbidden, new { message = "Bạn không có quyền điểm danh buổi học này." });
        }

        // Chặn điểm danh cho buổi học trong tương lai (theo giờ Việt Nam UTC+7)
        var todayVn = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));
        if (schedule.StudyDate > todayVn)
        {
            return BadRequest(new { message = "Không thể điểm danh cho buổi học trong tương lai." });
        }

        // Lấy danh sách học viên đang Active và ghi danh không muộn hơn ngày buổi học
        var enrollmentCutoffUtc = EnrollmentDateHelper.GetEnrollmentCutoffUtc(schedule.StudyDate);
        var enrolledStudentIds = await db.StudentClasses
            .Where(sc => sc.ClassId == schedule.ClassId
                && sc.Status == "Active"
                && (sc.Student.Status == "Active" || sc.Student.Status == "Trial")
                && sc.RegisteredAt < enrollmentCutoffUtc)
            .Select(sc => sc.StudentId)
            .ToListAsync();

        // Lấy danh sách điểm danh đã có trong DB của buổi này
        var existingAttendances = await db.Attendances
            .Where(a => a.ScheduleId == req.ScheduleId)
            .ToListAsync();

        var markedStudentIds = existingAttendances
            .Where(a => enrolledStudentIds.Contains(a.StudentId) && !string.IsNullOrWhiteSpace(a.Status))
            .Select(a => a.StudentId)
            .ToHashSet();

        foreach (var record in req.Records)
        {
            if (!enrolledStudentIds.Contains(record.StudentId))
                continue; // Bỏ qua nếu học viên không có trong danh sách active của lớp

            var existing = existingAttendances.FirstOrDefault(a => a.StudentId == record.StudentId);
            if (existing != null)
            {
                // Cập nhật nếu đã điểm danh rồi
                existing.Status = record.Status;
                existing.Note = record.Note;
                existing.MarkedBy = UserId;
                existing.MarkedAt = DateTime.UtcNow;
            }
            else
            {
                // Thêm mới nếu chưa điểm danh
                db.Attendances.Add(new Attendance
                {
                    ScheduleId = req.ScheduleId,
                    ClassId = schedule.ClassId,
                    StudentId = record.StudentId,
                    Status = record.Status,
                    Note = record.Note,
                    MarkedBy = UserId,
                    MarkedAt = DateTime.UtcNow
                });
            }

            if (!string.IsNullOrWhiteSpace(record.Status))
            {
                markedStudentIds.Add(record.StudentId);
            }
        }

        // Chỉ chuyển trạng thái buổi học thành Completed khi đã điểm danh đủ toàn bộ học viên Active (và lớp có > 0 học viên)
        if (schedule.Status == "Scheduled" && enrolledStudentIds.Count > 0 && markedStudentIds.Count >= enrolledStudentIds.Count)
        {
            schedule.Status = "Completed";
        }

        await db.SaveChangesAsync();
        return Ok(new { message = "Điểm danh thành công!" });
    }
}
