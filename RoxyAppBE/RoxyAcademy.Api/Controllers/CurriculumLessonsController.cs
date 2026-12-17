using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using RoxyAcademy.Api.Data;
using RoxyAcademy.Api.Dtos;
using RoxyAcademy.Api.Extensions;
using RoxyAcademy.Api.Models;

namespace RoxyAcademy.Api.Controllers;

[Route("api/curriculum-lessons")]
[ApiController]
[Authorize(Roles = "SuperAdmin,BranchManager,Teacher")]
public class CurriculumLessonsController(RoxyDbContext db) : ControllerBase
{
    private string Role => User.GetRole();
    private int UserId => User.GetUserId();

    private IQueryable<int> TeacherAccessibleCourseIdsQuery()
    {
        return db.Classes
            .Where(c => c.TeacherId == UserId
                || c.AssistantTeacherId == UserId
                || db.Schedules.Any(s => s.ClassId == c.Id && s.SubstituteTeacherId == UserId))
            .Select(c => c.CourseId)
            .Distinct();
    }

    private Task<bool> TeacherHasAccessToCourseAsync(int courseId)
    {
        return db.Classes.AnyAsync(c =>
            c.CourseId == courseId &&
            (c.TeacherId == UserId
                || c.AssistantTeacherId == UserId
                || db.Schedules.Any(s => s.ClassId == c.Id && s.SubstituteTeacherId == UserId)));
    }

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

    private static CurriculumLessonDto ToDto(CurriculumLesson lesson, string courseName) => new(
        lesson.Id,
        lesson.CourseId,
        courseName,
        lesson.LessonNumber,
        lesson.Title,
        lesson.Content,
        lesson.ContentFileUrl,
        lesson.ContentLink,
        lesson.HomeworkTitle,
        lesson.HomeworkDescription,
        lesson.HomeworkFileUrl,
        lesson.HomeworkLink,
        lesson.IsActive,
        lesson.CreatedAt,
        lesson.UpdatedAt
    );

    [HttpGet("courses")]
    public async Task<ActionResult<IEnumerable<CurriculumCourseSummaryDto>>> GetAccessibleCourses()
    {
        var query = db.Courses.AsQueryable();

        if (Role == "Teacher")
        {
            var teacherCourseIds = await TeacherAccessibleCourseIdsQuery().ToListAsync();
            query = query.Where(c => teacherCourseIds.Contains(c.Id));
        }

        var courses = await query
            .OrderByDescending(c => c.IsActive)
            .ThenBy(c => c.CourseName)
            .Select(c => new CurriculumCourseSummaryDto(
                c.Id,
                c.CourseCode,
                c.CourseName,
                c.Description,
                c.TotalSessions,
                c.IsActive,
                db.CurriculumLessons.Count(l => l.CourseId == c.Id && l.IsActive)
            ))
            .ToListAsync();

        return Ok(courses);
    }

    [HttpGet]
    public async Task<ActionResult<IEnumerable<CurriculumLessonDto>>> GetLessons(
        [FromQuery] int? courseId = null,
        [FromQuery] bool includeInactive = false)
    {
        var q = db.CurriculumLessons
            .Include(l => l.Course)
            .AsQueryable();

        if (courseId.HasValue)
        {
            if (Role == "Teacher" && !await TeacherHasAccessToCourseAsync(courseId.Value))
            {
                return Forbid();
            }

            q = q.Where(l => l.CourseId == courseId.Value);
        }
        else if (Role == "Teacher")
        {
            var teacherCourseIds = await TeacherAccessibleCourseIdsQuery().ToListAsync();
            q = q.Where(l => teacherCourseIds.Contains(l.CourseId));
        }

        // Chỉ SuperAdmin được phép xem bài đã ẩn khi truyền includeInactive=true
        if (Role != "SuperAdmin" || !includeInactive)
        {
            q = q.Where(l => l.IsActive);
        }

        var ordered = courseId.HasValue
            ? q.OrderBy(l => l.LessonNumber).ThenBy(l => l.Id)
            : q.OrderBy(l => l.CourseId).ThenBy(l => l.LessonNumber).ThenBy(l => l.Id);

        var items = await ordered
            .Select(l => new CurriculumLessonDto(
                l.Id,
                l.CourseId,
                l.Course.CourseName,
                l.LessonNumber,
                l.Title,
                l.Content,
                l.ContentFileUrl,
                l.ContentLink,
                l.HomeworkTitle,
                l.HomeworkDescription,
                l.HomeworkFileUrl,
                l.HomeworkLink,
                l.IsActive,
                l.CreatedAt,
                l.UpdatedAt
            ))
            .ToListAsync();

        return Ok(items);
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<CurriculumLessonDto>> GetById(int id)
    {
        var lesson = await db.CurriculumLessons
            .Include(l => l.Course)
            .FirstOrDefaultAsync(l => l.Id == id);

        if (lesson == null)
        {
            return NotFound(new { message = "Không tìm thấy bài học giáo trình." });
        }

        if (Role != "SuperAdmin" && !lesson.IsActive)
        {
            return NotFound(new { message = "Không tìm thấy bài học giáo trình." });
        }

        if (Role == "Teacher" && !await TeacherHasAccessToCourseAsync(lesson.CourseId))
        {
            return Forbid();
        }

        return Ok(ToDto(lesson, lesson.Course.CourseName));
    }

    [HttpPost]
    [Authorize(Roles = "SuperAdmin")]
    public async Task<ActionResult<CurriculumLessonDto>> Create([FromBody] CreateCurriculumLessonRequest req)
    {
        if (req.CourseId <= 0)
        {
            return BadRequest(new { message = "Vui lòng chọn khóa học hợp lệ." });
        }

        if (req.LessonNumber <= 0)
        {
            return BadRequest(new { message = "Số thứ tự bài học phải lớn hơn 0." });
        }

        var title = req.Title?.Trim();
        if (string.IsNullOrWhiteSpace(title))
        {
            return BadRequest(new { message = "Tiêu đề bài học không được để trống." });
        }

        var contentLink = NormalizeOptional(req.ContentLink);
        if (!IsValidHttpUrl(contentLink))
        {
            return BadRequest(new { message = "Liên kết nội dung bài học phải là URL hợp lệ (bắt đầu bằng http:// hoặc https://)." });
        }

        var homeworkLink = NormalizeOptional(req.HomeworkLink);
        if (!IsValidHttpUrl(homeworkLink))
        {
            return BadRequest(new { message = "Liên kết bài tập mẫu phải là URL hợp lệ (bắt đầu bằng http:// hoặc https://)." });
        }

        var course = await db.Courses.FindAsync(req.CourseId);
        if (course == null)
        {
            return NotFound(new { message = "Không tìm thấy khóa học." });
        }

        var isDuplicate = await db.CurriculumLessons.AnyAsync(l =>
            l.CourseId == req.CourseId &&
            l.LessonNumber == req.LessonNumber &&
            l.IsActive);

        if (isDuplicate)
        {
            return Conflict(new { message = $"Khóa học này đã có bài học số {req.LessonNumber} đang hoạt động." });
        }

        var now = DateTime.UtcNow;
        var entity = new CurriculumLesson
        {
            CourseId = req.CourseId,
            LessonNumber = req.LessonNumber,
            Title = title,
            Content = NormalizeOptional(req.Content),
            ContentFileUrl = NormalizeOptional(req.ContentFileUrl),
            ContentLink = contentLink,
            HomeworkTitle = NormalizeOptional(req.HomeworkTitle),
            HomeworkDescription = NormalizeOptional(req.HomeworkDescription),
            HomeworkFileUrl = NormalizeOptional(req.HomeworkFileUrl),
            HomeworkLink = homeworkLink,
            IsActive = true,
            CreatedAt = now,
            UpdatedAt = now
        };

        db.CurriculumLessons.Add(entity);
        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException ex) when (ex.InnerException?.Message.Contains("UX_CurriculumLessons_CourseId_LessonNumber", StringComparison.OrdinalIgnoreCase) == true)
        {
            return Conflict(new { message = $"Khóa học này đã có bài học số {req.LessonNumber} đang hoạt động." });
        }

        var dto = ToDto(entity, course.CourseName);
        return CreatedAtAction(nameof(GetById), new { id = entity.Id }, dto);
    }

    [HttpPut("{id:int}")]
    [Authorize(Roles = "SuperAdmin")]
    public async Task<ActionResult<CurriculumLessonDto>> Update(int id, [FromBody] UpdateCurriculumLessonRequest req)
    {
        var lesson = await db.CurriculumLessons
            .Include(l => l.Course)
            .FirstOrDefaultAsync(l => l.Id == id);

        if (lesson == null)
        {
            return NotFound(new { message = "Không tìm thấy bài học giáo trình." });
        }

        if (req.LessonNumber <= 0)
        {
            return BadRequest(new { message = "Số thứ tự bài học phải lớn hơn 0." });
        }

        var title = req.Title?.Trim();
        if (string.IsNullOrWhiteSpace(title))
        {
            return BadRequest(new { message = "Tiêu đề bài học không được để trống." });
        }

        var contentLink = NormalizeOptional(req.ContentLink);
        if (!IsValidHttpUrl(contentLink))
        {
            return BadRequest(new { message = "Liên kết nội dung bài học phải là URL hợp lệ (bắt đầu bằng http:// hoặc https://)." });
        }

        var homeworkLink = NormalizeOptional(req.HomeworkLink);
        if (!IsValidHttpUrl(homeworkLink))
        {
            return BadRequest(new { message = "Liên kết bài tập mẫu phải là URL hợp lệ (bắt đầu bằng http:// hoặc https://)." });
        }

        var targetActive = req.IsActive ?? lesson.IsActive;
        if (targetActive)
        {
            var isDuplicate = await db.CurriculumLessons.AnyAsync(l =>
                l.CourseId == lesson.CourseId &&
                l.LessonNumber == req.LessonNumber &&
                l.IsActive &&
                l.Id != id);

            if (isDuplicate)
            {
                return Conflict(new { message = $"Khóa học này đã có bài học số {req.LessonNumber} đang hoạt động." });
            }
        }

        lesson.LessonNumber = req.LessonNumber;
        lesson.Title = title;
        lesson.Content = NormalizeOptional(req.Content);
        lesson.ContentFileUrl = NormalizeOptional(req.ContentFileUrl);
        lesson.ContentLink = contentLink;
        lesson.HomeworkTitle = NormalizeOptional(req.HomeworkTitle);
        lesson.HomeworkDescription = NormalizeOptional(req.HomeworkDescription);
        lesson.HomeworkFileUrl = NormalizeOptional(req.HomeworkFileUrl);
        lesson.HomeworkLink = homeworkLink;
        lesson.IsActive = targetActive;
        lesson.UpdatedAt = DateTime.UtcNow;

        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException ex) when (ex.InnerException?.Message.Contains("UX_CurriculumLessons_CourseId_LessonNumber", StringComparison.OrdinalIgnoreCase) == true)
        {
            return Conflict(new { message = $"Khóa học này đã có bài học số {req.LessonNumber} đang hoạt động." });
        }

        return Ok(ToDto(lesson, lesson.Course.CourseName));
    }

    [HttpDelete("{id:int}")]
    [Authorize(Roles = "SuperAdmin")]
    public async Task<IActionResult> Delete(int id)
    {
        var lesson = await db.CurriculumLessons.FindAsync(id);
        if (lesson == null)
        {
            return NotFound(new { message = "Không tìm thấy bài học giáo trình." });
        }

        lesson.IsActive = false;
        lesson.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync();

        return NoContent();
    }
}
