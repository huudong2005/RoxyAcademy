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
public class CoursesController(RoxyDbContext db) : ControllerBase
{
    private static string? NormalizeOptional(string? value)
        => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static string NormalizeDurationUnitForRead(string? value)
        => string.IsNullOrWhiteSpace(value) ? "buổi" : value.Trim();

    [HttpGet]
    public async Task<ActionResult<IEnumerable<CourseDto>>> GetCourses()
    {
        var query = db.Courses.AsQueryable();
        var role = User.GetRole();
        if (role == "Parent" || role == "Student")
        {
            query = query.Where(c => c.IsActive);
        }

        var blockNames = await BlockCatalog.GetNameMapAsync(db);
        var courses = (await query
            .Select(c => new
            {
                c.Id,
                c.CourseCode,
                c.CourseName,
                c.Description,
                c.TotalSessions,
                c.DefaultFee,
                c.IsActive,
                c.CreatedAt,
                c.ImageUrl,
                c.Introduction,
                c.Content,
                DurationUnit = c.DurationUnit == null || c.DurationUnit.Trim() == "" ? "buổi" : c.DurationUnit.Trim(),
                c.BlockCode
            })
            .ToListAsync())
            .Select(c => new CourseDto(
                c.Id,
                c.CourseCode,
                c.CourseName,
                c.Description,
                c.TotalSessions,
                c.DefaultFee,
                c.IsActive,
                c.CreatedAt,
                c.ImageUrl,
                c.Introduction,
                c.Content,
                c.DurationUnit,
                c.BlockCode,
                BlockCatalog.GetName(c.BlockCode, blockNames)))
            .ToList();

        return Ok(courses);
    }

    [HttpGet("public")]
    [AllowAnonymous]
    public async Task<ActionResult<IEnumerable<PublicCourseDto>>> GetPublicCourses()
    {
        var blockNames = await BlockCatalog.GetNameMapAsync(db);
        var courses = (await db.Courses
            .AsNoTracking()
            .Where(c => c.IsActive)
            .OrderBy(c => c.Id)
            .Select(c => new
            {
                c.Id,
                c.CourseName,
                c.Description,
                c.ImageUrl,
                c.Introduction,
                c.Content,
                c.TotalSessions,
                DurationUnit = c.DurationUnit == null || c.DurationUnit.Trim() == "" ? "buổi" : c.DurationUnit.Trim(),
                c.BlockCode
            })
            .ToListAsync())
            .Select(c => new PublicCourseDto(
                c.Id,
                c.CourseName,
                c.Description,
                c.ImageUrl,
                c.Introduction,
                c.Content,
                c.TotalSessions,
                c.DurationUnit,
                c.BlockCode,
                BlockCatalog.GetName(c.BlockCode, blockNames)))
            .ToList();

        return Ok(courses);
    }

    [HttpGet("{id}")]
    public async Task<ActionResult<CourseDto>> GetCourse(int id)
    {
        var c = await db.Courses.FindAsync(id);
        if (c == null) return NotFound(new { message = "Không tìm thấy khóa học này." });

        var role = User.GetRole();
        if ((role == "Parent" || role == "Student") && !c.IsActive)
        {
            return NotFound(new { message = "Không tìm thấy khóa học này." });
        }

        var blockNames = await BlockCatalog.GetNameMapAsync(db);
        return Ok(new CourseDto(
            c.Id,
            c.CourseCode,
            c.CourseName,
            c.Description,
            c.TotalSessions,
            c.DefaultFee,
            c.IsActive,
            c.CreatedAt,
            c.ImageUrl,
            c.Introduction,
            c.Content,
            NormalizeDurationUnitForRead(c.DurationUnit),
            c.BlockCode,
            BlockCatalog.GetName(c.BlockCode, blockNames)));
    }

    [HttpPost]
    [Authorize(Roles = "SuperAdmin,BranchManager")]
    public async Task<ActionResult<CourseDto>> CreateCourse(CreateCourseRequest req)
    {
        if (req.DefaultFee.HasValue && req.DefaultFee.Value <= 0)
            return BadRequest(new { message = "Học phí phải lớn hơn 0." });

        var (blockValid, blockCode, blockError) = await BlockCatalog.ValidateForWriteAsync(db, req.BlockCode);
        if (!blockValid)
            return BadRequest(new { message = blockError });

        if (!string.IsNullOrEmpty(req.CourseCode))
        {
            bool isExist = await db.Courses.AnyAsync(c => c.CourseCode == req.CourseCode);
            if (isExist) return Conflict(new { message = "Mã khóa học này đã tồn tại trong hệ thống!" });
        }
        var course = new Course
        {
            CourseCode = req.CourseCode,
            CourseName = req.CourseName,
            Description = req.Description,
            ImageUrl = NormalizeOptional(req.ImageUrl),
            Introduction = NormalizeOptional(req.Introduction),
            Content = NormalizeOptional(req.Content),
            TotalSessions = req.TotalSessions,
            DurationUnit = NormalizeOptional(req.DurationUnit),
            BlockCode = blockCode,
            DefaultFee = req.DefaultFee,
            IsActive = true,
            CreatedAt = DateTime.UtcNow
        };

        db.Courses.Add(course);
        await db.SaveChangesAsync();

        var blockNames = await BlockCatalog.GetNameMapAsync(db);
        var dto = new CourseDto(
            course.Id,
            course.CourseCode,
            course.CourseName,
            course.Description,
            course.TotalSessions,
            course.DefaultFee,
            course.IsActive,
            course.CreatedAt,
            course.ImageUrl,
            course.Introduction,
            course.Content,
            NormalizeDurationUnitForRead(course.DurationUnit),
            course.BlockCode,
            BlockCatalog.GetName(course.BlockCode, blockNames));
        return CreatedAtAction(nameof(GetCourse), new { id = course.Id }, dto);
    }

    [HttpPut("{id}")]
    [Authorize(Roles = "SuperAdmin,BranchManager")]
    public async Task<IActionResult> UpdateCourse(int id, UpdateCourseRequest req)
    {
        if (req.DefaultFee.HasValue && req.DefaultFee.Value <= 0)
            return BadRequest(new { message = "Học phí phải lớn hơn 0." });

        var course = await db.Courses.FindAsync(id);
        if (course == null) return NotFound(new { message = "Không tìm thấy khóa học này." });

        var (blockValid, blockCode, blockError) = await BlockCatalog.ValidateForWriteAsync(db, req.BlockCode, course.BlockCode);
        if (!blockValid)
            return BadRequest(new { message = blockError });

        if (!string.IsNullOrEmpty(req.CourseCode) && req.CourseCode != course.CourseCode)
        {
            bool isExist = await db.Courses.AnyAsync(c => c.CourseCode == req.CourseCode);
            if (isExist) return Conflict(new { message = "Mã khóa học này đã bị trùng với một khóa học khác!" });
        }
        course.CourseCode = req.CourseCode;
        course.CourseName = req.CourseName;
        course.Description = req.Description;
        course.ImageUrl = NormalizeOptional(req.ImageUrl);
        course.Introduction = NormalizeOptional(req.Introduction);
        course.Content = NormalizeOptional(req.Content);
        course.TotalSessions = req.TotalSessions;
        course.DurationUnit = NormalizeOptional(req.DurationUnit);
        course.BlockCode = blockCode;
        course.DefaultFee = req.DefaultFee;
        course.IsActive = req.IsActive;

        await db.SaveChangesAsync();
        return NoContent();
    }

    [HttpDelete("{id}")]
    [Authorize(Roles = "SuperAdmin,BranchManager")]
    public async Task<IActionResult> DeleteCourse(int id)
    {
        var course = await db.Courses.FindAsync(id);
        if (course == null) return NotFound(new { message = "Không tìm thấy khóa học này." });

        // Khóa học đang có lớp đang mở (Status != "Finished" hoặc IsOpenForRegistration) thì KHÔNG được xóa
        bool hasActiveClasses = await db.Classes.AnyAsync(c => c.CourseId == id && (c.Status != "Finished" || c.IsOpenForRegistration));
        if (hasActiveClasses)
        {
            return BadRequest(new { message = "Không thể xóa khóa học đang có lớp học đang mở hoặc đang diễn ra." });
        }

        course.IsActive = false;
        await db.SaveChangesAsync();

        return NoContent();
    }
}