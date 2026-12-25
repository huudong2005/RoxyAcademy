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
public class HomeworksController(RoxyDbContext db) : ControllerBase
{
    private string Role => User.GetRole();
    private int UserId => User.GetUserId();

    private static bool IsValidHttpUrl(string? url)
    {
        if (string.IsNullOrWhiteSpace(url)) return true;
        return Uri.TryCreate(url.Trim(), UriKind.Absolute, out var uri)
            && (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps);
    }

    private static string? NormalizeOptional(string? value)
    {
        return string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    }

    private static string Truncate(string value, int maxLength)
    {
        return value.Length <= maxLength ? value : value[..maxLength];
    }

    private static bool IsHomeworkVisibleForEnrollment(
        EnrollmentWindow window,
        DateTime homeworkCreatedAt,
        int homeworkId,
        HashSet<(int HomeworkId, int StudentId)> endedSubmittedPairs)
    {
        var assignedDate = EnrollmentDateHelper.GetVnDate(homeworkCreatedAt);
        if (assignedDate < window.StartDate) return false;
        if (window.Status == "Active") return true;
        return (window.EndDate.HasValue && assignedDate <= window.EndDate.Value)
            || endedSubmittedPairs.Contains((homeworkId, window.StudentId));
    }

    private async Task<int> CreateSubmissionsAndNotifyAsync(Homework homework, string className)
    {
        // Tự động tạo "Chỗ nộp bài" (Submission) cho tất cả học viên ĐANG HỌC trong lớp tại thời điểm giao bài
        var enrolledStudents = await db.StudentClasses
            .Where(sc => sc.ClassId == homework.ClassId
                && sc.Status == "Active"
                && sc.RegisteredAt <= homework.CreatedAt)
            .Select(sc => new
            {
                sc.StudentId,
                sc.Student.ParentId,
                StudentUserId = sc.Student.UserId
            })
            .ToListAsync();

        var distinctStudentIds = enrolledStudents
            .Select(s => s.StudentId)
            .Distinct()
            .ToList();

        foreach (var studentId in distinctStudentIds)
        {
            db.HomeworkSubmissions.Add(new HomeworkSubmission
            {
                HomeworkId = homework.Id,
                ClassId = homework.ClassId,
                StudentId = studentId,
                Status = "Pending"
            });
        }
        await db.SaveChangesAsync();

        // Gửi thông báo trong hệ thống tới phụ huynh & học viên (nếu có tài khoản);
        // lỗi thông báo không được làm fail việc giao bài tập.
        try
        {
            var recipientIds = enrolledStudents
                .Select(s => s.ParentId)
                .Concat(enrolledStudents.Where(s => s.StudentUserId.HasValue).Select(s => s.StudentUserId!.Value))
                .Where(id => id > 0 && id != UserId)
                .Distinct()
                .ToList();

            if (recipientIds.Count > 0)
            {
                var notifTitle = Truncate($"Bài tập mới: {homework.Title}", 200);
                var duePart = homework.DueDate.HasValue
                    ? $" Hạn nộp: {DateTime.SpecifyKind(homework.DueDate.Value, DateTimeKind.Utc).AddHours(7):dd/MM/yyyy HH:mm}."
                    : string.Empty;
                var notifBody = Truncate($"Lớp {className} có bài tập mới \"{homework.Title}\".{duePart}", 1000);
                var now = DateTime.UtcNow;

                var notifications = recipientIds.Select(uid => new Notification
                {
                    UserId = uid,
                    Title = notifTitle,
                    Body = notifBody,
                    Type = "Homework",
                    RefId = homework.Id,
                    IsRead = false,
                    CreatedAt = now
                });

                db.Notifications.AddRange(notifications);
                await db.SaveChangesAsync();
            }
        }
        catch
        {
            // Giữ nguyên kết quả giao bài tập nếu tạo thông báo gặp sự cố
        }

        return distinctStudentIds.Count;
    }

    [HttpGet]
    public async Task<ActionResult<IEnumerable<HomeworkDto>>> GetHomeworks(
        [FromQuery] int? classId = null,
        [FromQuery] int? scheduleId = null,
        [FromQuery] int? branchId = null,
        [FromQuery] string? status = null,
        [FromQuery] DateTime? dueDateFrom = null,
        [FromQuery] DateTime? dueDateTo = null)
    {
        var q = db.Homeworks
            .Include(h => h.Class).ThenInclude(c => c.Branch)
            .Include(h => h.CreatedByNavigation)
            .Include(h => h.Schedule)
            .Include(h => h.CurriculumLesson)
            .Include(h => h.HomeworkSubmissions)
            .AsQueryable();

        List<EnrollmentWindow>? enrollmentWindows = null;

        // 1. Phân quyền theo vai trò (Role-based scope)
        switch (Role)
        {
            case "SuperAdmin":
                break;

            case "BranchManager":
                var userBranchId = User.GetBranchId() ?? -1;
                q = q.Where(h => h.Class.BranchId == userBranchId);
                break;

            case "Teacher":
                var teacherBranchId = User.GetBranchId() ?? -1;
                q = q.Where(h => h.Class.BranchId == teacherBranchId
                    && (h.Class.TeacherId == UserId
                        || h.Class.AssistantTeacherId == UserId
                        || (h.ScheduleId != null && h.Schedule!.SubstituteTeacherId == UserId)
                        || db.Schedules.Any(s => s.ClassId == h.ClassId && s.SubstituteTeacherId == UserId)));
                break;

            case "Parent":
            case "Student":
                enrollmentWindows = await EnrollmentDateHelper.GetEnrollmentWindowsForUserAsync(db, Role, UserId, classId);
                if (enrollmentWindows.Count == 0)
                    return Ok(Array.Empty<HomeworkDto>());

                var allowedClassIds = enrollmentWindows.Select(w => w.ClassId).Distinct().ToList();
                q = q.Where(h => allowedClassIds.Contains(h.ClassId));
                break;

            default:
                return Forbid();
        }

        // 2. Bộ lọc động theo tham số query
        if (classId.HasValue)
        {
            q = q.Where(h => h.ClassId == classId.Value);
        }

        if (scheduleId.HasValue)
        {
            q = q.Where(h => h.ScheduleId == scheduleId.Value);
        }

        if (branchId.HasValue && Role != "BranchManager" && Role != "Teacher")
        {
            q = q.Where(h => h.Class.BranchId == branchId.Value);
        }

        if (dueDateFrom.HasValue)
        {
            q = q.Where(h => h.DueDate >= dueDateFrom.Value);
        }

        if (dueDateTo.HasValue)
        {
            q = q.Where(h => h.DueDate <= dueDateTo.Value);
        }

        if (!string.IsNullOrWhiteSpace(status))
        {
            var st = status.Trim().ToLowerInvariant();
            var now = DateTime.UtcNow;
            if (st is "active" or "ongoing" or "open")
            {
                q = q.Where(h => h.DueDate == null || h.DueDate >= now);
            }
            else if (st is "overdue" or "expired")
            {
                q = q.Where(h => h.DueDate != null && h.DueDate < now);
            }
        }

        var list = await q.OrderByDescending(h => h.CreatedAt)
            .Select(h => new HomeworkDto(
                h.Id,
                h.ClassId,
                h.Class.ClassName,
                h.ScheduleId,
                h.Title,
                h.Description,
                h.AttachmentUrl,
                h.DueDate,
                h.CreatedBy,
                h.CreatedByNavigation != null ? h.CreatedByNavigation.FullName : null,
                h.CreatedAt,
                h.Class.BranchId,
                h.Class.Branch.BranchName,
                h.HomeworkSubmissions.Count,
                h.HomeworkSubmissions.Count(s => s.Status == "Submitted" || s.Status == "Reviewed"),
                h.HomeworkSubmissions.Count(s => s.Status == "Reviewed"),
                h.CurriculumLessonId,
                h.CurriculumLesson != null ? h.CurriculumLesson.LessonNumber : (int?)null,
                h.CurriculumLesson != null ? h.CurriculumLesson.Title : null,
                h.ReferenceLink
            ))
            .ToListAsync();

        if (enrollmentWindows != null)
        {
            var endedWindows = enrollmentWindows.Where(w => w.Status != "Active").ToList();
            var endedSubmittedPairs = new HashSet<(int HomeworkId, int StudentId)>();
            if (endedWindows.Count > 0 && list.Count > 0)
            {
                var endedStudentIds = endedWindows.Select(w => w.StudentId).Distinct().ToList();
                var homeworkIds = list.Select(h => h.Id).ToList();
                var pairs = await db.HomeworkSubmissions
                    .AsNoTracking()
                    .Where(hs => homeworkIds.Contains(hs.HomeworkId) && endedStudentIds.Contains(hs.StudentId))
                    .Select(hs => new { hs.HomeworkId, hs.StudentId })
                    .ToListAsync();
                foreach (var p in pairs)
                    endedSubmittedPairs.Add((p.HomeworkId, p.StudentId));
            }

            list = list
                .Where(h => enrollmentWindows.Any(w => w.ClassId == h.ClassId
                    && IsHomeworkVisibleForEnrollment(w, h.CreatedAt, h.Id, endedSubmittedPairs)))
                .ToList();
        }

        return Ok(list);
    }

    [HttpGet("class/{classId:int}/curriculum-options")]
    [Authorize(Roles = "SuperAdmin,BranchManager,Teacher")]
    public async Task<ActionResult<ClassCurriculumOptionsDto>> GetClassCurriculumOptions(int classId)
    {
        var cls = await db.Classes
            .Include(c => c.Course)
            .FirstOrDefaultAsync(c => c.Id == classId);

        if (cls == null)
            return NotFound(new { message = "Không tìm thấy lớp học." });

        if (Role == "BranchManager")
        {
            var userBranchId = User.GetBranchId() ?? -1;
            if (cls.BranchId != userBranchId)
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Bạn không có quyền xem giáo trình của lớp thuộc chi nhánh khác." });
        }
        else if (Role == "Teacher")
        {
            var userBranchId = User.GetBranchId() ?? -1;
            if (cls.BranchId != userBranchId || (cls.TeacherId != UserId && cls.AssistantTeacherId != UserId))
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Bạn không phụ trách lớp học này." });
        }

        var activeLessons = await db.CurriculumLessons
            .Where(l => l.CourseId == cls.CourseId && l.IsActive)
            .OrderBy(l => l.LessonNumber)
            .ThenBy(l => l.Id)
            .ToListAsync();

        var assignedStats = await db.Homeworks
            .Where(h => h.ClassId == classId && h.CurriculumLessonId != null)
            .GroupBy(h => h.CurriculumLessonId!.Value)
            .Select(g => new
            {
                LessonId = g.Key,
                AssignedCount = g.Count(),
                LastAssignedAt = g.Max(h => h.CreatedAt)
            })
            .ToDictionaryAsync(x => x.LessonId);

        int? suggestedLessonId = activeLessons
            .FirstOrDefault(l => !assignedStats.ContainsKey(l.Id))
            ?.Id;

        var lessonOptions = activeLessons.Select(l =>
        {
            var hasStat = assignedStats.TryGetValue(l.Id, out var stat);
            return new ClassCurriculumLessonOptionDto(
                l.Id,
                l.LessonNumber,
                l.Title,
                l.Content,
                l.HomeworkTitle,
                l.HomeworkDescription,
                l.HomeworkFileUrl,
                l.HomeworkLink,
                AlreadyAssigned: hasStat,
                AssignedCount: hasStat ? stat!.AssignedCount : 0,
                LastAssignedAt: hasStat ? stat!.LastAssignedAt : null,
                IsSuggested: suggestedLessonId.HasValue && l.Id == suggestedLessonId.Value
            );
        }).ToList();

        return Ok(new ClassCurriculumOptionsDto(
            cls.Id,
            cls.ClassName,
            cls.CourseId,
            cls.Course.CourseName,
            suggestedLessonId,
            lessonOptions
        ));
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<HomeworkDto>> GetHomeworkById(int id)
    {
        var h = await db.Homeworks
            .Include(h => h.Class).ThenInclude(c => c.Branch)
            .Include(h => h.CreatedByNavigation)
            .Include(h => h.Schedule)
            .Include(h => h.CurriculumLesson)
            .Include(h => h.HomeworkSubmissions)
            .FirstOrDefaultAsync(h => h.Id == id);

        if (h == null)
            return NotFound(new { message = "Không tìm thấy bài tập." });

        // Phân quyền xem
        switch (Role)
        {
            case "SuperAdmin":
                break;

            case "BranchManager":
                var userBranchId = User.GetBranchId() ?? -1;
                if (h.Class.BranchId != userBranchId)
                    return Forbid();
                break;

            case "Teacher":
                var teacherBranchId = User.GetBranchId() ?? -1;
                bool isTeacher = h.Class.BranchId == teacherBranchId
                    && (h.Class.TeacherId == UserId
                        || h.Class.AssistantTeacherId == UserId
                        || (h.ScheduleId != null && h.Schedule?.SubstituteTeacherId == UserId)
                        || await db.Schedules.AnyAsync(s => s.ClassId == h.ClassId && s.SubstituteTeacherId == UserId));
                if (!isTeacher)
                    return Forbid();
                break;

            case "Parent":
            case "Student":
                var windows = await EnrollmentDateHelper.GetEnrollmentWindowsForUserAsync(db, Role, UserId, h.ClassId);
                if (windows.Count == 0)
                    return Forbid();

                var endedStudentIds = windows.Where(w => w.Status != "Active").Select(w => w.StudentId).Distinct().ToList();
                var endedSubmittedPairs = new HashSet<(int HomeworkId, int StudentId)>();
                if (endedStudentIds.Count > 0)
                {
                    var submittedIds = await db.HomeworkSubmissions
                        .AsNoTracking()
                        .Where(hs => hs.HomeworkId == h.Id && endedStudentIds.Contains(hs.StudentId))
                        .Select(hs => hs.StudentId)
                        .ToListAsync();
                    foreach (var sid in submittedIds)
                        endedSubmittedPairs.Add((h.Id, sid));
                }

                if (!windows.Any(w => IsHomeworkVisibleForEnrollment(w, h.CreatedAt, h.Id, endedSubmittedPairs)))
                    return Forbid();
                break;

            default:
                return Forbid();
        }

        var dto = new HomeworkDto(
            h.Id,
            h.ClassId,
            h.Class.ClassName,
            h.ScheduleId,
            h.Title,
            h.Description,
            h.AttachmentUrl,
            h.DueDate,
            h.CreatedBy,
            h.CreatedByNavigation?.FullName,
            h.CreatedAt,
            h.Class.BranchId,
            h.Class.Branch.BranchName,
            h.HomeworkSubmissions.Count,
            h.HomeworkSubmissions.Count(s => s.Status == "Submitted" || s.Status == "Reviewed"),
            h.HomeworkSubmissions.Count(s => s.Status == "Reviewed"),
            h.CurriculumLessonId,
            h.CurriculumLesson?.LessonNumber,
            h.CurriculumLesson?.Title,
            h.ReferenceLink
        );

        return Ok(dto);
    }

    [HttpPost("from-curriculum")]
    [Authorize(Roles = "BranchManager,Teacher")]
    public async Task<ActionResult<HomeworkDto>> AssignFromCurriculum([FromBody] AssignHomeworkFromCurriculumRequest req)
    {
        var cls = await db.Classes
            .Include(c => c.Branch)
            .FirstOrDefaultAsync(c => c.Id == req.ClassId);

        if (cls == null)
            return NotFound(new { message = "Lớp học không tồn tại." });

        if (Role == "BranchManager")
        {
            var userBranchId = User.GetBranchId() ?? -1;
            if (cls.BranchId != userBranchId)
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Bạn không có quyền giao bài tập cho lớp thuộc chi nhánh khác." });
        }
        else if (Role == "Teacher")
        {
            var userBranchId = User.GetBranchId() ?? -1;
            if (cls.BranchId != userBranchId || (cls.TeacherId != UserId && cls.AssistantTeacherId != UserId))
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Bạn không phụ trách lớp học này." });
        }

        var lesson = await db.CurriculumLessons
            .FirstOrDefaultAsync(l => l.Id == req.CurriculumLessonId);

        if (lesson == null)
            return BadRequest(new { message = "Bài học giáo trình không tồn tại." });

        if (!lesson.IsActive)
            return BadRequest(new { message = "Bài học giáo trình này đã bị ẩn, không thể giao." });

        if (lesson.CourseId != cls.CourseId)
            return BadRequest(new { message = "Bài học giáo trình không thuộc khóa học của lớp này." });

        if (req.ScheduleId.HasValue)
        {
            var schedule = await db.Schedules.FindAsync(req.ScheduleId.Value);
            if (schedule == null || schedule.ClassId != req.ClassId)
                return BadRequest(new { message = "Buổi học không tồn tại hoặc không thuộc lớp học này." });
        }

        // Kiểm tra giao trùng cho cùng lớp & cùng bài giáo trình
        var previousHomework = await db.Homeworks
            .Where(h => h.ClassId == req.ClassId && h.CurriculumLessonId == req.CurriculumLessonId)
            .OrderByDescending(h => h.CreatedAt)
            .ThenByDescending(h => h.Id)
            .FirstOrDefaultAsync();

        if (previousHomework != null && !req.ConfirmDuplicate)
        {
            var vnAssignedDate = DateTime.SpecifyKind(previousHomework.CreatedAt, DateTimeKind.Utc).AddHours(7);
            return Conflict(new
            {
                message = $"Bài học này đã được giao cho lớp vào ngày {vnAssignedDate:dd/MM/yyyy}. Bạn có muốn giao lại không?",
                isDuplicate = true,
                previousAssignedAt = previousHomework.CreatedAt,
                previousHomeworkId = previousHomework.Id
            });
        }

        var rawTitle = !string.IsNullOrWhiteSpace(lesson.HomeworkTitle)
            ? lesson.HomeworkTitle.Trim()
            : lesson.Title.Trim();
        var title = Truncate(rawTitle, 200);

        var baseDescription = !string.IsNullOrWhiteSpace(lesson.HomeworkDescription)
            ? lesson.HomeworkDescription.Trim()
            : NormalizeOptional(lesson.Content);
        var extraNote = NormalizeOptional(req.ExtraNote);

        string? description = (baseDescription, extraNote) switch
        {
            (not null, not null) => $"{baseDescription}\n\nGhi chú thêm: {extraNote}",
            (not null, null) => baseDescription,
            (null, not null) => $"Ghi chú thêm: {extraNote}",
            _ => null
        };

        var homework = new Homework
        {
            ClassId = req.ClassId,
            ScheduleId = req.ScheduleId,
            CurriculumLessonId = lesson.Id,
            Title = title,
            Description = description,
            AttachmentUrl = NormalizeOptional(lesson.HomeworkFileUrl),
            ReferenceLink = NormalizeOptional(lesson.HomeworkLink),
            DueDate = req.DueDate,
            CreatedBy = UserId,
            CreatedAt = DateTime.UtcNow
        };

        db.Homeworks.Add(homework);
        await db.SaveChangesAsync();

        var totalSubmissions = await CreateSubmissionsAndNotifyAsync(homework, cls.ClassName);

        var creatorName = await db.Users
            .Where(u => u.Id == UserId)
            .Select(u => u.FullName)
            .FirstOrDefaultAsync();

        var dto = new HomeworkDto(
            homework.Id,
            homework.ClassId,
            cls.ClassName,
            homework.ScheduleId,
            homework.Title,
            homework.Description,
            homework.AttachmentUrl,
            homework.DueDate,
            homework.CreatedBy,
            creatorName,
            homework.CreatedAt,
            cls.BranchId,
            cls.Branch.BranchName,
            totalSubmissions,
            0,
            0,
            lesson.Id,
            lesson.LessonNumber,
            lesson.Title,
            homework.ReferenceLink
        );

        return CreatedAtAction(nameof(GetHomeworkById), new { id = homework.Id }, dto);
    }

    [HttpPost]
    [Authorize(Roles = "SuperAdmin,BranchManager,Teacher")]
    public async Task<ActionResult> CreateHomework(CreateHomeworkRequest req)
    {
        var cls = await db.Classes.FindAsync(req.ClassId);
        if (cls == null)
            return BadRequest(new { message = "Lớp học không tồn tại." });

        if (Role == "BranchManager")
        {
            var userBranchId = User.GetBranchId() ?? -1;
            if (cls.BranchId != userBranchId)
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Bạn không có quyền giao bài tập cho lớp thuộc chi nhánh khác." });
        }
        else if (Role == "Teacher")
        {
            var userBranchId = User.GetBranchId() ?? -1;
            bool isTeacherOfClass = cls.BranchId == userBranchId && (cls.TeacherId == UserId || cls.AssistantTeacherId == UserId);
            if (!isTeacherOfClass && cls.BranchId == userBranchId && req.ScheduleId.HasValue)
            {
                isTeacherOfClass = await db.Schedules.AnyAsync(s => s.Id == req.ScheduleId.Value && s.ClassId == req.ClassId && s.SubstituteTeacherId == UserId);
            }
            if (!isTeacherOfClass)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Bạn không phụ trách lớp hoặc buổi học này." });
            }
        }

        if (req.ScheduleId.HasValue)
        {
            var schedule = await db.Schedules.FindAsync(req.ScheduleId.Value);
            if (schedule == null || schedule.ClassId != req.ClassId)
                return BadRequest(new { message = "Buổi học không tồn tại hoặc không thuộc lớp học này." });
        }

        var referenceLink = NormalizeOptional(req.ReferenceLink);
        if (!IsValidHttpUrl(referenceLink))
            return BadRequest(new { message = "Liên kết tham khảo phải là URL hợp lệ (bắt đầu bằng http:// hoặc https://)." });

        // 1. Tạo Đề bài (Homework)
        var homework = new Homework
        {
            ClassId = req.ClassId,
            ScheduleId = req.ScheduleId,
            Title = req.Title.Trim(),
            Description = NormalizeOptional(req.Description),
            AttachmentUrl = NormalizeOptional(req.AttachmentUrl),
            ReferenceLink = referenceLink,
            DueDate = req.DueDate,
            CreatedBy = UserId,
            CreatedAt = DateTime.UtcNow
        };
        db.Homeworks.Add(homework);
        await db.SaveChangesAsync();

        // 2. Tạo chỗ nộp bài & gửi thông báo cho học viên/phụ huynh
        await CreateSubmissionsAndNotifyAsync(homework, cls.ClassName);

        return CreatedAtAction(nameof(GetHomeworkById), new { id = homework.Id }, new
        {
            message = "Tạo bài tập thành công và đã giao cho học viên!",
            id = homework.Id
        });
    }

    [HttpPut("{id:int}")]
    [Authorize(Roles = "SuperAdmin,BranchManager,Teacher")]
    public async Task<IActionResult> UpdateHomework(int id, UpdateHomeworkRequest req)
    {
        var homework = await db.Homeworks
            .Include(h => h.Class)
            .FirstOrDefaultAsync(h => h.Id == id);

        if (homework == null)
            return NotFound(new { message = "Không tìm thấy bài tập." });

        if (Role == "BranchManager")
        {
            var userBranchId = User.GetBranchId() ?? -1;
            if (homework.Class.BranchId != userBranchId)
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Bạn không có quyền sửa bài tập của chi nhánh khác." });
        }
        else if (Role == "Teacher")
        {
            var userBranchId = User.GetBranchId() ?? -1;
            bool isAuthorizedTeacher = homework.Class.BranchId == userBranchId
                && (homework.Class.TeacherId == UserId
                    || homework.Class.AssistantTeacherId == UserId
                    || homework.CreatedBy == UserId);
            if (!isAuthorizedTeacher && homework.Class.BranchId == userBranchId && homework.ScheduleId.HasValue)
            {
                isAuthorizedTeacher = await db.Schedules.AnyAsync(s => s.Id == homework.ScheduleId.Value && s.SubstituteTeacherId == UserId);
            }
            if (!isAuthorizedTeacher)
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Bạn không có quyền chỉnh sửa bài tập này." });
        }

        if (req.ScheduleId.HasValue)
        {
            var schedule = await db.Schedules.FindAsync(req.ScheduleId.Value);
            if (schedule == null || schedule.ClassId != homework.ClassId)
                return BadRequest(new { message = "Buổi học không tồn tại hoặc không thuộc lớp học này." });
        }

        var referenceLink = NormalizeOptional(req.ReferenceLink);
        if (!IsValidHttpUrl(referenceLink))
            return BadRequest(new { message = "Liên kết tham khảo phải là URL hợp lệ (bắt đầu bằng http:// hoặc https://)." });

        homework.Title = req.Title.Trim();
        homework.Description = NormalizeOptional(req.Description);
        homework.AttachmentUrl = NormalizeOptional(req.AttachmentUrl);
        homework.ReferenceLink = referenceLink;
        homework.DueDate = req.DueDate;
        homework.ScheduleId = req.ScheduleId;

        await db.SaveChangesAsync();

        return Ok(new { message = "Cập nhật bài tập thành công!", id = homework.Id });
    }

    [HttpDelete("{id:int}")]
    [Authorize(Roles = "SuperAdmin,BranchManager,Teacher")]
    public async Task<IActionResult> DeleteHomework(int id)
    {
        var homework = await db.Homeworks
            .Include(h => h.Class)
            .FirstOrDefaultAsync(h => h.Id == id);

        if (homework == null)
            return NotFound(new { message = "Không tìm thấy bài tập." });

        if (Role == "BranchManager")
        {
            var userBranchId = User.GetBranchId() ?? -1;
            if (homework.Class.BranchId != userBranchId)
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Bạn không có quyền xóa bài tập của chi nhánh khác." });
        }
        else if (Role == "Teacher")
        {
            var userBranchId = User.GetBranchId() ?? -1;
            bool isAuthorizedTeacher = homework.Class.BranchId == userBranchId
                && (homework.Class.TeacherId == UserId
                    || homework.Class.AssistantTeacherId == UserId
                    || homework.CreatedBy == UserId);
            if (!isAuthorizedTeacher)
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Bạn không có quyền xóa bài tập này." });
        }

        var hasReviewedSubmission = await db.HomeworkSubmissions
            .AnyAsync(s => s.HomeworkId == id && (s.Status == "Reviewed" || s.Score != null));
        if (hasReviewedSubmission)
        {
            return Conflict(new { message = "Không thể xóa bài tập đã có bài nộp được chấm điểm (Reviewed)." });
        }

        // Xóa an toàn toàn bộ bài nộp trước để tránh xung đột khóa ngoại
        var submissions = await db.HomeworkSubmissions.Where(s => s.HomeworkId == id).ToListAsync();
        if (submissions.Count > 0)
        {
            db.HomeworkSubmissions.RemoveRange(submissions);
        }

        db.Homeworks.Remove(homework);
        await db.SaveChangesAsync();

        return Ok(new { message = "Xóa bài tập thành công!" });
    }
}
