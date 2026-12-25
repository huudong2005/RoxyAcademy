using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using RoxyAcademy.Api.Data;
using RoxyAcademy.Api.Dtos;
using RoxyAcademy.Api.Extensions;
using RoxyAcademy.Api.Models;

namespace RoxyAcademy.Api.Controllers;

[Route("api/course-registrations")]
[ApiController]
[Authorize]
public class CourseRegistrationsController(RoxyDbContext db) : ControllerBase
{
    private static readonly HashSet<string> ValidStatuses = new(StringComparer.Ordinal)
    {
        "New",
        "Contacted",
        "Registered"
    };

    private int UserId => User.GetUserId();
    private string Role => User.GetRole();

    [HttpPost]
    [Authorize(Roles = "Parent")]
    public async Task<ActionResult<CourseRegistrationDto>> CreateCourseRegistration([FromBody] CreateCourseRegistrationRequest req)
    {
        if (string.IsNullOrWhiteSpace(req.ParentName))
            return BadRequest(new { message = "Họ tên phụ huynh không được để trống." });

        if (string.IsNullOrWhiteSpace(req.ParentPhone))
            return BadRequest(new { message = "Số điện thoại phụ huynh không được để trống." });

        if (string.IsNullOrWhiteSpace(req.StudentName))
            return BadRequest(new { message = "Họ tên học viên không được để trống." });

        var dobError = ValidateStudentDob(req.StudentDob);
        if (dobError != null)
            return BadRequest(new { message = dobError });

        var (normalizedGender, genderError) = ValidateAndNormalizeGender(req.StudentGender);
        if (genderError != null)
            return BadRequest(new { message = genderError });

        var course = await db.Courses
            .AsNoTracking()
            .FirstOrDefaultAsync(c => c.Id == req.CourseId && c.IsActive);
        if (course == null)
            return BadRequest(new { message = "Khóa học không tồn tại hoặc đã ngừng hoạt động." });

        var branch = await db.Branches
            .AsNoTracking()
            .FirstOrDefaultAsync(b => b.Id == req.BranchId && b.IsActive);
        if (branch == null)
            return BadRequest(new { message = "Cơ sở không tồn tại hoặc đã ngừng hoạt động." });

        var nowUtc = DateTime.UtcNow;
        var entity = new CourseRegistrationRequest
        {
            ParentUserId = UserId,
            ParentName = req.ParentName.Trim(),
            ParentPhone = req.ParentPhone.Trim(),
            StudentName = req.StudentName.Trim(),
            StudentDob = req.StudentDob,
            StudentGrade = string.IsNullOrWhiteSpace(req.StudentGrade) ? null : req.StudentGrade.Trim(),
            StudentGender = normalizedGender,
            CourseId = course.Id,
            BranchId = branch.Id,
            Note = string.IsNullOrWhiteSpace(req.Note) ? null : req.Note.Trim(),
            Status = "New",
            CreatedAt = nowUtc
        };

        db.CourseRegistrationRequests.Add(entity);
        await db.SaveChangesAsync();

        // Gửi thông báo đến SuperAdmin và BranchManager của cơ sở đã chọn
        try
        {
            var recipientIds = await db.Users
                .AsNoTracking()
                .Where(u => u.IsActive && (u.Role == "SuperAdmin" || (u.Role == "BranchManager" && u.BranchId == branch.Id)))
                .Select(u => u.Id)
                .Distinct()
                .ToListAsync();

            if (recipientIds.Count > 0)
            {
                var body = $"Phụ huynh {entity.ParentName} ({entity.ParentPhone}) đăng ký khóa học \"{course.CourseName}\" cho học viên {entity.StudentName} tại {branch.BranchName}.";
                if (body.Length > 1000)
                {
                    body = body[..997] + "...";
                }

                var notifications = recipientIds.Select(recipientId => new Notification
                {
                    UserId = recipientId,
                    Title = "Yêu cầu đăng ký khóa học mới",
                    Body = body,
                    Type = "CourseRegistration",
                    RefId = entity.Id,
                    IsRead = false,
                    CreatedAt = nowUtc
                });

                db.Notifications.AddRange(notifications);
                await db.SaveChangesAsync();
            }
        }
        catch
        {
            // Notification lỗi không làm ảnh hưởng việc lưu yêu cầu đăng ký thành công
        }

        var dto = new CourseRegistrationDto(
            entity.Id,
            entity.ParentUserId,
            entity.ParentName,
            entity.ParentPhone,
            entity.StudentName,
            entity.StudentDob,
            entity.CourseId,
            course.CourseName,
            entity.BranchId,
            branch.BranchName,
            entity.Note,
            entity.Status,
            DateTime.SpecifyKind(entity.CreatedAt, DateTimeKind.Utc),
            course.ImageUrl,
            course.Introduction,
            course.Content,
            entity.StudentGrade,
            entity.StudentGender
        );

        return CreatedAtAction(nameof(GetCourseRegistration), new { id = entity.Id }, dto);
    }

    [HttpGet]
    [Authorize(Roles = "SuperAdmin,BranchManager")]
    public async Task<ActionResult<IEnumerable<CourseRegistrationDto>>> GetCourseRegistrations(
        [FromQuery] string? status,
        [FromQuery] int? branchId)
    {
        var query = db.CourseRegistrationRequests
            .AsNoTracking()
            .Include(x => x.Course)
            .Include(x => x.Branch)
            .AsQueryable();

        if (Role == "BranchManager")
        {
            var userBranchId = User.GetBranchId() ?? -1;
            if (branchId.HasValue && branchId.Value != userBranchId)
            {
                return Ok(Array.Empty<CourseRegistrationDto>());
            }
            query = query.Where(x => x.BranchId == userBranchId);
        }
        else if (branchId.HasValue)
        {
            query = query.Where(x => x.BranchId == branchId.Value);
        }

        if (!string.IsNullOrWhiteSpace(status))
        {
            var trimmedStatus = status.Trim();
            query = query.Where(x => x.Status == trimmedStatus);
        }

        var rawItems = await query
            .OrderByDescending(x => x.CreatedAt)
            .ThenByDescending(x => x.Id)
            .ToListAsync();

        var items = rawItems.Select(x => ToDto(x)).ToList();
        return Ok(items);
    }

    [HttpGet("{id:int}")]
    [Authorize(Roles = "SuperAdmin,BranchManager")]
    public async Task<ActionResult<CourseRegistrationDto>> GetCourseRegistration(int id)
    {
        var item = await db.CourseRegistrationRequests
            .AsNoTracking()
            .Include(x => x.Course)
            .Include(x => x.Branch)
            .FirstOrDefaultAsync(x => x.Id == id);

        if (item == null)
            return NotFound(new { message = "Không tìm thấy yêu cầu đăng ký khóa học này." });

        if (Role == "BranchManager" && item.BranchId != (User.GetBranchId() ?? -1))
            return StatusCode(StatusCodes.Status403Forbidden, new { message = "Bạn không có quyền xem yêu cầu đăng ký của cơ sở khác." });

        return Ok(ToDto(item));
    }

    [HttpPatch("{id:int}/status")]
    [Authorize(Roles = "SuperAdmin,BranchManager")]
    public async Task<ActionResult<CourseRegistrationDto>> UpdateStatus(int id, [FromBody] UpdateCourseRegistrationStatusRequest req)
    {
        var item = await db.CourseRegistrationRequests
            .Include(x => x.Course)
            .Include(x => x.Branch)
            .FirstOrDefaultAsync(x => x.Id == id);

        if (item == null)
            return NotFound(new { message = "Không tìm thấy yêu cầu đăng ký khóa học này." });

        if (Role == "BranchManager" && item.BranchId != (User.GetBranchId() ?? -1))
            return StatusCode(StatusCodes.Status403Forbidden, new { message = "Bạn không có quyền cập nhật yêu cầu đăng ký của cơ sở khác." });

        var normalizedStatus = req.Status?.Trim() ?? string.Empty;
        if (!ValidStatuses.Contains(normalizedStatus))
            return BadRequest(new { message = "Trạng thái không hợp lệ. Chỉ chấp nhận: New, Contacted, Registered." });

        if (!string.Equals(normalizedStatus, "Registered", StringComparison.Ordinal))
        {
            item.Status = normalizedStatus;
            await db.SaveChangesAsync();
            return Ok(ToDto(item));
        }

        var parentPhone = item.ParentPhone?.Trim() ?? string.Empty;
        if (string.IsNullOrWhiteSpace(parentPhone))
            return BadRequest(new { message = "Đơn đăng ký thiếu số điện thoại phụ huynh." });

        if (parentPhone.Length > 15)
            return BadRequest(new { message = "Số điện thoại phụ huynh vượt quá 15 ký tự, không thể tạo tài khoản phụ huynh." });

        var studentName = item.StudentName?.Trim() ?? string.Empty;
        if (string.IsNullOrWhiteSpace(studentName))
            return BadRequest(new { message = "Đơn đăng ký thiếu họ tên học viên." });

        await using var tx = await db.Database.BeginTransactionAsync();
        try
        {
            var parentUser = await db.Users.FirstOrDefaultAsync(u => u.PhoneNumber == parentPhone);
            if (parentUser != null)
            {
                if (parentUser.Role != "Parent")
                {
                    await tx.RollbackAsync();
                    return BadRequest(new
                    {
                        message = $"Số điện thoại {parentPhone} đang thuộc tài khoản vai trò {parentUser.Role}, không thể liên kết làm phụ huynh."
                    });
                }
            }
            else
            {
                var parentName = string.IsNullOrWhiteSpace(item.ParentName) ? parentPhone : item.ParentName.Trim();
                parentUser = new User
                {
                    PhoneNumber = parentPhone,
                    FullName = parentName,
                    Role = "Parent",
                    BranchId = item.BranchId,
                    PreferredLanguage = "vi",
                    IsActive = true,
                    CreatedAt = DateTime.UtcNow
                };
                db.Users.Add(parentUser);
                await db.SaveChangesAsync();
            }

            var parentStudents = await db.Students
                .Where(s => s.ParentId == parentUser.Id && s.Status != "Dropped")
                .ToListAsync();

            var existingStudent = parentStudents.FirstOrDefault(s =>
                string.Equals(s.FullName.Trim(), studentName, StringComparison.OrdinalIgnoreCase) &&
                s.Dob == item.StudentDob);

            int studentId;
            bool studentCreated;
            if (existingStudent != null)
            {
                studentId = existingStudent.Id;
                studentCreated = false;
            }
            else
            {
                var (studentGender, _) = ValidateAndNormalizeGender(item.StudentGender);
                var newStudent = new Student
                {
                    FullName = studentName,
                    Dob = item.StudentDob,
                    Gender = studentGender,
                    ParentId = parentUser.Id,
                    BranchId = item.BranchId,
                    Grade = string.IsNullOrWhiteSpace(item.StudentGrade) ? null : item.StudentGrade.Trim(),
                    Status = "Active",
                    CreatedAt = DateTime.UtcNow
                };
                db.Students.Add(newStudent);
                await db.SaveChangesAsync();
                studentId = newStudent.Id;
                studentCreated = true;
            }

            item.Status = normalizedStatus;
            await db.SaveChangesAsync();
            await tx.CommitAsync();

            return Ok(ToDto(item, studentId, studentCreated));
        }
        catch (Exception ex)
        {
            await tx.RollbackAsync();
            return StatusCode(StatusCodes.Status500InternalServerError, new
            {
                message = "Không thể chuyển trạng thái sang Đã đăng ký và tạo hồ sơ học viên.",
                detail = ex.Message
            });
        }
    }

    private static string? ValidateStudentDob(DateOnly? dob)
    {
        if (dob == null) return null;
        var today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));
        if (dob > today) return "Ngày sinh không được ở tương lai.";
        if (dob.Value.Year < 1990) return "Ngày sinh không hợp lệ.";
        var age = today.Year - dob.Value.Year;
        if (dob.Value > today.AddYears(-age)) age--;
        if (age < 5) return "Trung tâm chỉ nhận học viên từ 5 tuổi.";
        if (age > 17) return "Trung tâm chỉ nhận học viên đến 17 tuổi.";
        return null;
    }

    private static (string? Gender, string? Error) ValidateAndNormalizeGender(string? rawGender)
    {
        if (string.IsNullOrWhiteSpace(rawGender))
            return (null, null);

        var normalized = rawGender.Trim().ToLowerInvariant();
        return normalized switch
        {
            "male" or "nam" => ("Male", null),
            "female" or "nữ" or "nu" => ("Female", null),
            "other" or "khác" or "khac" => ("Other", null),
            _ => (null, "Giới tính học viên không hợp lệ (chỉ nhận Male, Female, Other hoặc Nam, Nữ, Khác).")
        };
    }

    private static CourseRegistrationDto ToDto(
        CourseRegistrationRequest x,
        int? studentId = null,
        bool studentCreated = false) => new(
        x.Id,
        x.ParentUserId,
        x.ParentName,
        x.ParentPhone,
        x.StudentName,
        x.StudentDob,
        x.CourseId,
        x.Course.CourseName,
        x.BranchId,
        x.Branch.BranchName,
        x.Note,
        x.Status,
        DateTime.SpecifyKind(x.CreatedAt, DateTimeKind.Utc),
        x.Course.ImageUrl,
        x.Course.Introduction,
        x.Course.Content,
        x.StudentGrade,
        x.StudentGender,
        studentId,
        studentCreated
    );
}
