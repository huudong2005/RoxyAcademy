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
public class StudentClassesController(RoxyDbContext db) : ControllerBase
{
	private string Role => User.GetRole();
	private int UserId => User.GetUserId();
	private bool IsStaff => Role is "SuperAdmin" or "BranchManager";

	private static DateTime NormalizeToUtc(DateTime value) => value.Kind switch
	{
		DateTimeKind.Utc => value,
		DateTimeKind.Local => value.ToUniversalTime(),
		_ => DateTime.SpecifyKind(value, DateTimeKind.Utc)
	};

	[HttpGet]
	public async Task<ActionResult<IEnumerable<StudentClassDto>>> GetStudentClasses([FromQuery] int? studentId, [FromQuery] int? classId)
	{
		var q = db.StudentClasses
			.Include(sc => sc.Student)
			.Include(sc => sc.Class)
			.Include(sc => sc.ApprovedByNavigation)
			.AsQueryable();

		// Phân quyền dữ liệu
		if (Role == "Parent")
			q = q.Where(sc => sc.Student.ParentId == UserId);
		else if (Role == "Student")
			q = q.Where(sc => sc.Student.UserId == UserId);
		else if (Role == "Teacher")
		{
			var branchId = User.GetBranchId() ?? -1;
			q = q.Where(sc => sc.Class.BranchId == branchId && (sc.Class.TeacherId == UserId || sc.Class.AssistantTeacherId == UserId));
		}
		else if (Role == "BranchManager")
		{
			var branchId = User.GetBranchId();
			q = q.Where(sc => sc.Class.BranchId == branchId);
		}

		if (studentId.HasValue) q = q.Where(sc => sc.StudentId == studentId);
		if (classId.HasValue) q = q.Where(sc => sc.ClassId == classId);

		var list = await q.OrderByDescending(sc => sc.RegisteredAt)
			.Select(sc => new StudentClassDto(
				sc.Id, sc.StudentId, sc.Student.FullName,
				sc.ClassId, sc.Class.ClassName,
				sc.Status, sc.RegisteredAt,
				sc.ApprovedBy, sc.ApprovedByNavigation != null ? sc.ApprovedByNavigation.FullName : null,
				sc.ApprovedAt, sc.Note))
			.ToListAsync();

		return Ok(list);
	}

	[HttpPost]
	[Authorize(Roles = "SuperAdmin,BranchManager,Parent")]
	public async Task<ActionResult<StudentClassDto>> RegisterClass(CreateStudentClassRequest req)
	{
		var student = await db.Students.FindAsync(req.StudentId);
		if (student == null || student.Status == "Dropped" || student.Status == "Reserved")
			return BadRequest(new { message = student?.Status == "Reserved"
				? "Học viên đang ở trạng thái Bảo lưu (Reserved). Vui lòng chuyển học viên về Đang học trước khi đăng ký lớp mới."
				: "Học viên không tồn tại hoặc đã ngừng học." });

		var parent = await db.Users.FindAsync(student.ParentId);
		if (parent == null || !parent.IsActive)
			return StatusCode(StatusCodes.Status403Forbidden, new { message = "Tài khoản phụ huynh đã bị khóa, không thể đăng ký lớp hoặc thanh toán mới." });

		if (Role == "Parent" && student.ParentId != UserId)
			return StatusCode(StatusCodes.Status403Forbidden, new { message = "Bạn chỉ có thể đăng ký lớp cho con của mình." });

		var cls = await db.Classes.FindAsync(req.ClassId);
		if (cls == null) return BadRequest(new { message = "Lớp học không tồn tại." });
		if (!cls.IsOpenForRegistration) return BadRequest(new { message = "Lớp học này hiện không mở đăng ký." });

		if (Role == "BranchManager")
		{
			var branchId = User.GetBranchId();
			if (cls.BranchId != branchId || student.BranchId != branchId)
				return StatusCode(StatusCodes.Status403Forbidden, new { message = "Chỉ được ghi danh học viên thuộc cơ sở của bạn vào lớp thuộc cơ sở của bạn." });
		}

		if (student.BranchId != cls.BranchId)
			return BadRequest(new { message = "Học viên và lớp học phải thuộc cùng một cơ sở." });

		var existing = await db.StudentClasses.FirstOrDefaultAsync(sc =>
			sc.StudentId == req.StudentId && sc.ClassId == req.ClassId);
		if (existing != null)
		{
			if (existing.Status is "Dropped" or "Rejected")
				return Conflict(new { message = $"Học viên đã có bản ghi danh ở trạng thái {existing.Status}. Vui lòng duyệt lại bản ghi danh hiện có." });

			return Conflict(new { message = "Học viên đã ghi danh lớp học này rồi." });
		}

		// Phụ huynh đăng ký thì chờ duyệt, Nhân viên đăng ký thì duyệt luôn
		var isApproved = IsStaff;
		var registeredAt = DateTime.UtcNow;
		if (IsStaff && req.RegisteredAt.HasValue)
		{
			registeredAt = NormalizeToUtc(req.RegisteredAt.Value);
			if (registeredAt > DateTime.UtcNow)
				return BadRequest(new { message = "Ngày đăng ký không được ở tương lai." });
		}

		var studentClass = new StudentClass
		{
			StudentId = req.StudentId,
			ClassId = req.ClassId,
			Status = isApproved ? "Active" : "Pending",
			RegisteredAt = registeredAt,
			ApprovedBy = isApproved ? UserId : null,
			ApprovedAt = isApproved ? DateTime.UtcNow : null,
			Note = req.Note
		};

		db.StudentClasses.Add(studentClass);
		try
		{
			await db.SaveChangesAsync();
		}
		catch (DbUpdateException)
		{
			if (await db.StudentClasses.AnyAsync(sc => sc.StudentId == req.StudentId && sc.ClassId == req.ClassId))
				return Conflict(new { message = "Học viên đã ghi danh lớp học này rồi." });
			throw;
		}

		if (isApproved)
		{
			await AssignOpenHomeworksAsync(studentClass.ClassId, studentClass.StudentId, studentClass.RegisteredAt);
			await db.SaveChangesAsync();
		}

		return Ok(new { message = "Đăng ký thành công!", id = studentClass.Id });
	}

	// API dành cho Admin/BranchManager duyệt hoặc từ chối đăng ký
	[HttpPut("{id}/status")]
	[Authorize(Roles = "SuperAdmin,BranchManager")]
	public async Task<IActionResult> UpdateStatus(int id, UpdateStudentClassStatusRequest req)
	{
		var sc = await db.StudentClasses
			.Include(s => s.Class)
			.Include(s => s.Student)
			.FirstOrDefaultAsync(s => s.Id == id);
		if (sc == null) return NotFound(new { message = "Không tìm thấy thông tin đăng ký." });

		if (Role == "BranchManager" && sc.Class.BranchId != User.GetBranchId())
			return StatusCode(StatusCodes.Status403Forbidden, new { message = "Không có quyền thao tác trên lớp của cơ sở khác." });

		if (req.Status == "Active" && (sc.Student.Status == "Dropped" || sc.Student.Status == "Reserved"))
			return BadRequest(new { message = sc.Student.Status == "Reserved"
				? "Học viên đang ở trạng thái Bảo lưu (Reserved). Vui lòng chuyển học viên về Đang học trước khi duyệt ghi danh."
				: "Học viên đang ở trạng thái Ngừng học (Dropped). Vui lòng chuyển học viên về Đang học trước khi duyệt ghi danh." });

		if (req.RegisteredAt.HasValue)
		{
			var registeredAt = NormalizeToUtc(req.RegisteredAt.Value);
			if (registeredAt > DateTime.UtcNow)
				return BadRequest(new { message = "Ngày đăng ký không được ở tương lai." });
			sc.RegisteredAt = registeredAt;
		}

		if (req.Status is "Active" or "Pending")
		{
			var hasActiveOrPendingDuplicate = await db.StudentClasses.AnyAsync(other =>
				other.Id != sc.Id &&
				other.StudentId == sc.StudentId &&
				other.ClassId == sc.ClassId &&
				(other.Status == "Active" || other.Status == "Pending"));

			if (hasActiveOrPendingDuplicate)
				return Conflict(new { message = "Học viên đã có bản ghi danh đang hoạt động hoặc chờ duyệt ở lớp học này rồi." });
		}

		sc.Status = req.Status;
		sc.Note = req.Note;

		// Nếu chuyển sang Active (Duyệt)
		if (req.Status == "Active")
		{
			sc.ApprovedBy = UserId;
			sc.ApprovedAt = DateTime.UtcNow;
			await AssignOpenHomeworksAsync(sc.ClassId, sc.StudentId, sc.RegisteredAt);
		}

		await db.SaveChangesAsync();
		return NoContent();
	}

	private async Task AssignOpenHomeworksAsync(int classId, int studentId, DateTime registeredAt)
	{
		var now = DateTime.UtcNow;
		var minHomeworkCreatedUtc = EnrollmentDateHelper.GetVnDateStartUtc(EnrollmentDateHelper.GetVnDate(registeredAt));
		var openHomeworkIds = await db.Homeworks
			.Where(h => h.ClassId == classId
				&& h.CreatedAt >= minHomeworkCreatedUtc
				&& (h.DueDate == null || h.DueDate >= now))
			.Select(h => h.Id)
			.ToListAsync();

		if (openHomeworkIds.Count == 0) return;

		var existingHomeworkIds = await db.HomeworkSubmissions
			.Where(hs => hs.ClassId == classId && hs.StudentId == studentId && openHomeworkIds.Contains(hs.HomeworkId))
			.Select(hs => hs.HomeworkId)
			.ToListAsync();

		foreach (var homeworkId in openHomeworkIds.Except(existingHomeworkIds))
		{
			db.HomeworkSubmissions.Add(new HomeworkSubmission
			{
				HomeworkId = homeworkId,
				ClassId = classId,
				StudentId = studentId,
				Status = "Pending"
			});
		}
	}
}