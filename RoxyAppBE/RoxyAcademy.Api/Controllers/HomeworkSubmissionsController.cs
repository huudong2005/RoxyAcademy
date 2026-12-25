using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using RoxyAcademy.Api.Data;
using RoxyAcademy.Api.Dtos;
using RoxyAcademy.Api.Extensions;
using RoxyAcademy.Api.Services;

namespace RoxyAcademy.Api.Controllers;

[Route("api/[controller]")]
[ApiController]
[Authorize]
public class HomeworkSubmissionsController(RoxyDbContext db) : ControllerBase
{
    private string Role => User.GetRole();
    private int UserId => User.GetUserId();

    [HttpGet]
    public async Task<ActionResult<IEnumerable<HomeworkSubmissionDto>>> GetSubmissions(
        [FromQuery] int? homeworkId = null,
        [FromQuery] int? classId = null,
        [FromQuery] int? studentId = null,
        [FromQuery] string? status = null)
    {
        var q = db.HomeworkSubmissions
            .Include(s => s.Homework).ThenInclude(h => h.Class)
            .Include(s => s.StudentClass).ThenInclude(sc => sc.Student)
            .AsQueryable();

        // 1. Phân quyền dữ liệu theo vai trò (Role-based scope)
        switch (Role)
        {
            case "SuperAdmin":
                break;

            case "BranchManager":
                var userBranchId = User.GetBranchId() ?? -1;
                q = q.Where(s => s.Homework.Class.BranchId == userBranchId);
                break;

            case "Teacher":
                var teacherBranchId = User.GetBranchId() ?? -1;
                q = q.Where(s => s.Homework.Class.BranchId == teacherBranchId
                    && (s.Homework.Class.TeacherId == UserId
                        || s.Homework.Class.AssistantTeacherId == UserId
                        || (s.Homework.ScheduleId != null && s.Homework.Schedule!.SubstituteTeacherId == UserId)
                        || db.Schedules.Any(sc => sc.ClassId == s.Homework.ClassId && sc.SubstituteTeacherId == UserId)));
                break;

            case "Parent":
                q = q.Where(s => s.StudentClass.Student.ParentId == UserId
                    && (s.StudentClass.Status == "Active" || s.StudentClass.Status == "Dropped" || s.StudentClass.Status == "Completed"));
                break;

            case "Student":
                q = q.Where(s => s.StudentClass.Student.UserId == UserId
                    && (s.StudentClass.Status == "Active" || s.StudentClass.Status == "Dropped" || s.StudentClass.Status == "Completed"));
                break;

            default:
                return Forbid();
        }

        // 2. Bộ lọc động theo tham số
        if (homeworkId.HasValue)
        {
            q = q.Where(s => s.HomeworkId == homeworkId.Value);
        }

        if (classId.HasValue)
        {
            q = q.Where(s => s.ClassId == classId.Value);
        }

        if (studentId.HasValue && Role != "Parent" && Role != "Student")
        {
            q = q.Where(s => s.StudentId == studentId.Value);
        }

        if (!string.IsNullOrWhiteSpace(status))
        {
            var cleanStatus = status.Trim();
            q = q.Where(s => s.Status == cleanStatus);
        }

        if (Role is "Parent" or "Student")
        {
            var windows = await EnrollmentDateHelper.GetEnrollmentWindowsForUserAsync(db, Role, UserId, classId);
            if (windows.Count == 0)
                return Ok(Array.Empty<HomeworkSubmissionDto>());

            var rawList = await q.OrderBy(s => s.StudentClass.Student.FullName)
                .Select(s => new
                {
                    Dto = new HomeworkSubmissionDto(
                        s.Id,
                        s.HomeworkId,
                        s.ClassId,
                        s.StudentId,
                        s.StudentClass.Student.FullName,
                        s.Status,
                        s.SubmissionUrl,
                        s.StudentNote,
                        s.SubmittedAt,
                        s.TeacherFeedback,
                        s.ReviewedAt,
                        s.Homework.Title,
                        s.Homework.DueDate,
                        s.Score
                    ),
                    HomeworkCreatedAt = s.Homework.CreatedAt
                })
                .ToListAsync();

            var filtered = rawList
                .Where(x => windows.Any(w =>
                    w.StudentId == x.Dto.StudentId &&
                    w.ClassId == x.Dto.ClassId &&
                    w.ContainsDate(EnrollmentDateHelper.GetVnDate(x.HomeworkCreatedAt))))
                .Select(x => x.Dto)
                .ToList();

            return Ok(filtered);
        }

        var list = await q.OrderBy(s => s.StudentClass.Student.FullName)
            .Select(s => new HomeworkSubmissionDto(
                s.Id,
                s.HomeworkId,
                s.ClassId,
                s.StudentId,
                s.StudentClass.Student.FullName,
                s.Status,
                s.SubmissionUrl,
                s.StudentNote,
                s.SubmittedAt,
                s.TeacherFeedback,
                s.ReviewedAt,
                s.Homework.Title,
                s.Homework.DueDate,
                s.Score
            ))
            .ToListAsync();

        return Ok(list);
    }

    [HttpGet("{id}")]
    public async Task<ActionResult<HomeworkSubmissionDto>> GetSubmissionById(int id)
    {
        var sub = await db.HomeworkSubmissions
            .Include(s => s.Homework).ThenInclude(h => h.Class)
            .Include(s => s.StudentClass).ThenInclude(sc => sc.Student)
            .FirstOrDefaultAsync(s => s.Id == id);

        if (sub == null)
            return NotFound(new { message = "Không tìm thấy hồ sơ nộp bài." });

        // Phân quyền xem
        switch (Role)
        {
            case "SuperAdmin":
                break;

            case "BranchManager":
                var userBranchId = User.GetBranchId() ?? -1;
                if (sub.Homework.Class.BranchId != userBranchId)
                    return Forbid();
                break;

            case "Teacher":
                var teacherBranchId = User.GetBranchId() ?? -1;
                bool isTeacher = sub.Homework.Class.BranchId == teacherBranchId
                    && (sub.Homework.Class.TeacherId == UserId
                        || sub.Homework.Class.AssistantTeacherId == UserId
                        || (sub.Homework.ScheduleId != null && sub.Homework.Schedule?.SubstituteTeacherId == UserId)
                        || await db.Schedules.AnyAsync(sc => sc.ClassId == sub.Homework.ClassId && sc.SubstituteTeacherId == UserId));
                if (!isTeacher)
                    return Forbid();
                break;

            case "Parent":
            case "Student":
                var windows = await EnrollmentDateHelper.GetEnrollmentWindowsForUserAsync(db, Role, UserId, sub.ClassId);
                var assignedDate = EnrollmentDateHelper.GetVnDate(sub.Homework.CreatedAt);
                if (!windows.Any(w => w.StudentId == sub.StudentId && w.ClassId == sub.ClassId && w.ContainsDate(assignedDate)))
                    return Forbid();
                break;

            default:
                return Forbid();
        }

        var dto = new HomeworkSubmissionDto(
            sub.Id,
            sub.HomeworkId,
            sub.ClassId,
            sub.StudentId,
            sub.StudentClass.Student.FullName,
            sub.Status,
            sub.SubmissionUrl,
            sub.StudentNote,
            sub.SubmittedAt,
            sub.TeacherFeedback,
            sub.ReviewedAt,
            sub.Homework.Title,
            sub.Homework.DueDate,
            sub.Score
        );

        return Ok(dto);
    }

    [HttpPut("{id}/submit")] // API DÀNH CHO PHỤ HUYNH / HỌC VIÊN NỘP BÀI
    [Authorize(Roles = "SuperAdmin,Parent,Student")]
    public async Task<IActionResult> SubmitHomework(int id, SubmitHomeworkRequest req)
    {
        var sub = await db.HomeworkSubmissions
            .Include(s => s.Homework)
            .Include(s => s.StudentClass).ThenInclude(sc => sc.Student)
            .FirstOrDefaultAsync(s => s.Id == id);

        if (sub == null)
            return NotFound(new { message = "Không tìm thấy hồ sơ nộp bài." });

        if (Role == "Parent" && sub.StudentClass.Student.ParentId != UserId)
        {
            return StatusCode(StatusCodes.Status403Forbidden, new { message = "Chỉ được nộp bài cho con của mình." });
        }

        if (Role == "Student" && sub.StudentClass.Student.UserId != UserId)
        {
            return StatusCode(StatusCodes.Status403Forbidden, new { message = "Chỉ được nộp bài tập của chính mình." });
        }

        if (sub.StudentClass.Status != "Active")
        {
            return BadRequest(new { message = "Học viên không còn đang ghi danh trong lớp này, không thể nộp bài." });
        }

        if (EnrollmentDateHelper.GetVnDate(sub.Homework.CreatedAt) < EnrollmentDateHelper.GetVnDate(sub.StudentClass.RegisteredAt))
        {
            return BadRequest(new { message = "Không thể nộp bài cho bài tập được giao trước ngày ghi danh của học viên." });
        }

        sub.SubmissionUrl = req.SubmissionUrl?.Trim();
        sub.StudentNote = req.StudentNote?.Trim();
        sub.Status = "Submitted"; // Chuyển trạng thái sang Đã nộp (chờ chấm lại, giữ nguyên điểm và nhận xét cũ)
        sub.SubmittedAt = DateTime.UtcNow;

        await db.SaveChangesAsync();
        return Ok(new
        {
            message = "Nộp bài thành công! Bài nộp mới đã được gửi chờ giáo viên chấm lại, điểm và nhận xét cũ vẫn được giữ nguyên.",
            score = sub.Score,
            teacherFeedback = sub.TeacherFeedback,
            reviewedAt = sub.ReviewedAt,
            status = sub.Status
        });
    }

    [HttpPut("{id}/review")] // API DÀNH CHO GIÁO VIÊN / QUẢN LÝ CHẤM BÀI
    [Authorize(Roles = "SuperAdmin,BranchManager,Teacher")]
    public async Task<IActionResult> ReviewHomework(int id, ReviewHomeworkRequest req)
    {
        var sub = await db.HomeworkSubmissions
            .Include(s => s.Homework).ThenInclude(h => h.Class)
            .FirstOrDefaultAsync(s => s.Id == id);

        if (sub == null)
            return NotFound(new { message = "Không tìm thấy hồ sơ nộp bài." });

        if (Role == "BranchManager")
        {
            var userBranchId = User.GetBranchId() ?? -1;
            if (sub.Homework.Class.BranchId != userBranchId)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Bạn không có quyền chấm bài cho lớp thuộc chi nhánh khác." });
            }
        }
        else if (Role == "Teacher")
        {
            var userBranchId = User.GetBranchId() ?? -1;
            if (sub.Homework.Class.BranchId != userBranchId)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Bạn không phụ trách lớp của bài tập này." });
            }
            bool isTeacherOfClass = sub.Homework.Class.TeacherId == UserId
                || sub.Homework.Class.AssistantTeacherId == UserId;
            if (!isTeacherOfClass && sub.Homework.ScheduleId.HasValue)
            {
                isTeacherOfClass = await db.Schedules.AnyAsync(s => s.Id == sub.Homework.ScheduleId.Value && s.SubstituteTeacherId == UserId);
            }
            if (!isTeacherOfClass)
            {
                isTeacherOfClass = await db.Schedules.AnyAsync(s => s.ClassId == sub.Homework.ClassId && s.SubstituteTeacherId == UserId);
            }
            if (!isTeacherOfClass)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Bạn không phụ trách lớp của bài tập này." });
            }
        }

        if (sub.Status != "Submitted")
        {
            return BadRequest(new { message = "Chỉ được chấm bài khi học viên đã nộp bài (Submitted)." });
        }

        // Chuẩn hóa status khớp DB check constraint: ('Pending','Submitted','Reviewed')
        sub.Status = string.Equals(req.Status, "Pending", StringComparison.OrdinalIgnoreCase) ? "Pending" : "Reviewed";
        sub.TeacherFeedback = req.TeacherFeedback?.Trim();
        sub.Score = req.Score;
        sub.ReviewedAt = DateTime.UtcNow;

        await db.SaveChangesAsync();
        return Ok(new { message = "Chấm bài thành công!", status = sub.Status, score = sub.Score });
    }
}
