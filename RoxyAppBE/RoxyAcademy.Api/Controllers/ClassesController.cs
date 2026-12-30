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
public class ClassesController(RoxyDbContext db) : ControllerBase
{
    private string Role => User.GetRole();
    private int UserId => User.GetUserId();

    private static string NormalizeClassTypeForWrite(string? value)
        => string.IsNullOrWhiteSpace(value) ? "Lớp nhóm" : value.Trim();

    private static string FormatClassTypeForRead(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return "Lớp nhóm";
        var trimmed = value.Trim();
        if (string.Equals(trimmed, "Group", StringComparison.OrdinalIgnoreCase)) return "Lớp nhóm";
        if (string.Equals(trimmed, "OneToOne", StringComparison.OrdinalIgnoreCase)) return "Kèm 1-1";
        return trimmed;
    }

    private IQueryable<Class> VisibleClasses()
    {
        var q = db.Classes.AsQueryable();

        switch (Role)
        {
            case "SuperAdmin":
                return q;
            case "BranchManager":
                var branchId = User.GetBranchId() ?? -1;
                return q.Where(c => c.BranchId == branchId);
            case "Teacher":
                var teacherBranchId = User.GetBranchId() ?? -1;
                return q.Where(c => c.BranchId == teacherBranchId && (c.TeacherId == UserId || c.AssistantTeacherId == UserId));
            case "Parent":
                return q.Where(c => db.StudentClasses.Any(sc => sc.ClassId == c.Id && sc.Student!.ParentId == UserId));
            case "Student":
                return q.Where(c => db.StudentClasses.Any(sc => sc.ClassId == c.Id && sc.Student!.UserId == UserId));
            default:
                return q.Where(_ => false);
        }
    }

    private async Task<List<ClassDto>> ToClassDtosAsync(IQueryable<Class> query)
    {
        var rows = await query
            .Include(c => c.Course)
            .Include(c => c.Branch)
            .Include(c => c.User)
            .Include(c => c.AssistantTeacher)
            .Select(c => new
            {
                c.Id,
                c.ClassName,
                c.CourseId,
                c.Course.CourseName,
                c.TeacherId,
                TeacherName = c.User != null ? c.User.FullName : null,
                c.BranchId,
                c.Branch.BranchName,
                ClassType = c.ClassType == "Group" ? "Lớp nhóm" :
                    c.ClassType == "OneToOne" ? "Kèm 1-1" :
                    (c.ClassType == null || c.ClassType.Trim() == "" ? "Lớp nhóm" : c.ClassType),
                c.MaxStudents,
                c.StartDate,
                c.EndDate,
                c.TuitionFee,
                c.IsOpenForRegistration,
                c.Status,
                c.Note,
                c.CreatedAt,
                ActiveStudentsCount = db.StudentClasses.Count(sc => sc.ClassId == c.Id && sc.Status == "Active"),
                c.ScheduleDays,
                c.ScheduleShift,
                c.Room,
                c.WeekendShift,
                c.AssistantTeacherId,
                AssistantTeacherName = c.AssistantTeacher != null ? c.AssistantTeacher.FullName : null,
                c.BlockCode
            })
            .ToListAsync();

        var blockNames = await BlockCatalog.GetNameMapAsync(db);

        return rows.Select(c => new ClassDto(
                c.Id, c.ClassName,
                c.CourseId, c.CourseName,
                c.TeacherId, c.TeacherName,
                c.BranchId, c.BranchName,
                c.ClassType,
                c.MaxStudents, c.StartDate, c.EndDate,
                c.TuitionFee, c.IsOpenForRegistration, c.Status, c.Note, c.CreatedAt,
                c.ActiveStudentsCount,
                c.ScheduleDays, c.ScheduleShift, c.Room, c.WeekendShift,
                c.AssistantTeacherId, c.AssistantTeacherName,
                c.BlockCode,
                BlockCatalog.GetName(c.BlockCode, blockNames)))
            .ToList();
    }

    [HttpGet]
    public async Task<ActionResult<IEnumerable<ClassDto>>> GetClasses(
        [FromQuery] string? blockCode = null,
        [FromQuery] string? block = null)
    {
        var rawBlock = !string.IsNullOrWhiteSpace(blockCode) ? blockCode : block;
        if (!BlockCatalog.TryParseFilter(rawBlock, out var filterCode, out var isUnassigned, out var filterError))
            return BadRequest(new { message = filterError });

        await ClassStatusSyncHelper.SyncClassStatusesAsync(db);
        var q = VisibleClasses();

        if (isUnassigned)
            q = q.Where(c => c.BlockCode == null || c.BlockCode == "");
        else if (filterCode != null)
            q = q.Where(c => c.BlockCode == filterCode);

        var classes = await ToClassDtosAsync(q);
        return Ok(classes);
    }

    [HttpGet("open-for-registration")]
    [Authorize(Roles = "SuperAdmin,BranchManager,Parent")]
    public async Task<ActionResult<IEnumerable<ClassDto>>> GetOpenForRegistrationClasses()
    {
        await ClassStatusSyncHelper.SyncClassStatusesAsync(db);
        var q = db.Classes.Where(c => c.IsOpenForRegistration && c.Status != "Finished");

        if (Role == "BranchManager")
        {
            var branchId = User.GetBranchId() ?? -1;
            q = q.Where(c => c.BranchId == branchId);
        }
        else if (Role == "Parent")
        {
            q = q.Where(c => db.Students.Any(s =>
                s.ParentId == UserId && s.Status != "Dropped" && s.BranchId == c.BranchId));
        }

        var classes = await ToClassDtosAsync(q);
        return Ok(classes);
    }

    [HttpGet("{id}")]
    public async Task<ActionResult<ClassDto>> GetClass(int id)
    {
        await ClassStatusSyncHelper.SyncClassStatusesAsync(db);
        var c = await VisibleClasses()
            .Include(cls => cls.Course)
            .Include(cls => cls.Branch)
            .Include(cls => cls.User)
            .Include(cls => cls.AssistantTeacher)
            .FirstOrDefaultAsync(cls => cls.Id == id);

        if (c == null) return NotFound(new { message = "Không tìm thấy lớp học này." });

        var activeStudentsCount = await db.StudentClasses
            .CountAsync(sc => sc.ClassId == c.Id && sc.Status == "Active");

        var blockNames = await BlockCatalog.GetNameMapAsync(db);

        return Ok(new ClassDto(
            c.Id, c.ClassName,
            c.CourseId, c.Course.CourseName,
            c.TeacherId, c.User != null ? c.User.FullName : null,
            c.BranchId, c.Branch.BranchName,
            FormatClassTypeForRead(c.ClassType), c.MaxStudents, c.StartDate, c.EndDate,
            c.TuitionFee, c.IsOpenForRegistration, c.Status, c.Note, c.CreatedAt,
            activeStudentsCount,
            c.ScheduleDays, c.ScheduleShift, c.Room, c.WeekendShift,
            c.AssistantTeacherId, c.AssistantTeacher != null ? c.AssistantTeacher.FullName : null,
            c.BlockCode,
            BlockCatalog.GetName(c.BlockCode, blockNames)));
    }

    [HttpPost]
    [Authorize(Roles = "SuperAdmin,BranchManager")]
    public async Task<ActionResult<ClassDto>> CreateClass(CreateClassRequest req)
    {
        if (Role == "BranchManager")
        {
            var currentBranchId = User.GetBranchId();
            if (!currentBranchId.HasValue || req.BranchId != currentBranchId.Value)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new
                {
                    message = "Bạn chỉ có quyền tạo lớp học thuộc cơ sở của mình."
                });
            }
        }

        var trimmedClassName = req.ClassName.Trim();
        if (await db.Classes.AnyAsync(c => c.BranchId == req.BranchId && c.ClassName == trimmedClassName))
            return Conflict(new { message = "Chi nhánh này đã có lớp trùng tên." });

        var course = await db.Courses.FindAsync(req.CourseId);
        if (course == null)
            return BadRequest(new { message = "Khóa học không tồn tại." });
        if (!course.IsActive)
            return BadRequest(new { message = "Khóa học đã ngừng hoạt động, không thể tạo lớp mới." });

        var branch = await db.Branches.FindAsync(req.BranchId);
        if (branch == null)
            return BadRequest(new { message = "Cơ sở không tồn tại." });
        if (!branch.IsActive)
            return BadRequest(new { message = "Cơ sở đã ngừng hoạt động, không thể tạo lớp mới." });

        // Kiểm tra đúng Role là Teacher, đang hoạt động và thuộc cùng cơ sở với lớp (nếu có chọn giáo viên chính)
        if (req.TeacherId.HasValue)
        {
            var teacher = await db.Users.FirstOrDefaultAsync(u => u.Id == req.TeacherId.Value && u.Role == "Teacher");
            if (teacher == null)
                return BadRequest(new { message = "Giáo viên không tồn tại hoặc tài khoản không có quyền Giáo viên." });
            if (!teacher.IsActive)
                return BadRequest(new { message = "Không thể phân công giáo viên đang bị khóa tài khoản (IsActive = false)." });
            if (teacher.BranchId != req.BranchId)
                return BadRequest(new { message = "Giáo viên được phân công phải thuộc cùng cơ sở với lớp học." });
        }

        // Validate phụ giảng (nếu có)
        if (req.AssistantTeacherId.HasValue)
        {
            if (req.TeacherId.HasValue && req.AssistantTeacherId.Value == req.TeacherId.Value)
                return BadRequest(new { message = "Phụ giảng không được trùng với giáo viên chính." });

            var assistantTeacher = await db.Users.FirstOrDefaultAsync(u => u.Id == req.AssistantTeacherId.Value && u.Role == "Teacher");
            if (assistantTeacher == null)
                return BadRequest(new { message = "Phụ giảng không tồn tại hoặc tài khoản không có quyền Giáo viên." });
            if (!assistantTeacher.IsActive)
                return BadRequest(new { message = "Không thể phân công phụ giảng đang bị khóa tài khoản (IsActive = false)." });
            if (assistantTeacher.BranchId != req.BranchId)
                return BadRequest(new { message = "Phụ giảng được phân công phải thuộc cùng cơ sở với lớp học." });
        }

        if (req.StartDate.HasValue && req.EndDate.HasValue && req.EndDate.Value < req.StartDate.Value)
            return BadRequest(new { message = "Ngày kết thúc không được trước ngày bắt đầu." });

        if (!ScheduleShifts.TryValidateTemplate(
                req.ScheduleDays,
                req.ScheduleShift,
                req.WeekendShift,
                req.StartDate,
                req.EndDate,
                out var templateDays,
                out var normalizedDays,
                out var normalizedWeekdayShift,
                out var normalizedWeekendShift,
                out var templateError))
        {
            return BadRequest(new { message = templateError });
        }

        var trimmedRoom = string.IsNullOrWhiteSpace(req.Room) ? null : req.Room.Trim();
        var classType = NormalizeClassTypeForWrite(req.ClassType);
        if (classType.Length > 100)
            return BadRequest(new { message = "Hình thức lớp không được vượt quá 100 ký tự." });

        var (blockValid, requestedBlockCode, blockError) = await BlockCatalog.ValidateForWriteAsync(db, req.BlockCode);
        if (!blockValid)
            return BadRequest(new { message = blockError });

        var effectiveBlockCode = requestedBlockCode ?? BlockCatalog.NormalizeOrNull(course.BlockCode);

        var newClass = new Class
        {
            ClassName = trimmedClassName,
            CourseId = req.CourseId,
            TeacherId = req.TeacherId,
            AssistantTeacherId = req.AssistantTeacherId,
            BranchId = req.BranchId,
            ClassType = classType,
            BlockCode = effectiveBlockCode,
            MaxStudents = req.MaxStudents,
            StartDate = req.StartDate,
            EndDate = req.EndDate,
            TuitionFee = req.TuitionFee,
            ScheduleDays = normalizedDays,
            ScheduleShift = normalizedWeekdayShift,
            WeekendShift = normalizedWeekendShift,
            Room = trimmedRoom,
            Note = req.Note?.Trim(),
            IsOpenForRegistration = true,
            Status = "Upcoming", // Khớp với ràng buộc CK_Classes_Status
            CreatedAt = DateTime.UtcNow
        };

        if (templateDays.Count > 0)
        {
            var today = ScheduleShifts.GetVietnamToday();
            var effectiveEndDate = ScheduleShifts.GetEffectiveEndDate(req.StartDate!.Value, req.EndDate, today);
            var holidayDates = await RollingScheduleHelper.GetHolidayDatesAsync(db, req.StartDate!.Value, effectiveEndDate);
            var generatedSchedules = ScheduleShifts.BuildTemplateSchedules(
                classId: 0,
                req.StartDate!.Value,
                effectiveEndDate,
                templateDays,
                normalizedWeekdayShift,
                normalizedWeekendShift,
                trimmedRoom,
                holidayDates);

            var conflictMsg = await CheckRoomConflictAsync(req.BranchId, null, trimmedRoom, generatedSchedules);
            if (conflictMsg != null)
                return Conflict(new { message = conflictMsg });

            var teacherConflictMsg = await CheckTeacherConflictAsync(req.TeacherId, req.AssistantTeacherId, null, generatedSchedules);
            if (teacherConflictMsg != null)
                return Conflict(new { message = teacherConflictMsg });

            await using var tx = await db.Database.BeginTransactionAsync();
            try
            {
                foreach (var s in generatedSchedules)
                    newClass.Schedules.Add(s);

                db.Classes.Add(newClass);
                await db.SaveChangesAsync();
                await tx.CommitAsync();
            }
            catch
            {
                await tx.RollbackAsync();
                throw;
            }
        }
        else
        {
            db.Classes.Add(newClass);
            await db.SaveChangesAsync();
        }

        return CreatedAtAction(nameof(GetClass), new { id = newClass.Id }, null);
    }

    [HttpPut("{id}")]
    [Authorize(Roles = "SuperAdmin,BranchManager")]
    public async Task<IActionResult> UpdateClass(int id, UpdateClassRequest req)
    {
        var cls = await db.Classes.FindAsync(id);
        if (cls == null) return NotFound(new { message = "Không tìm thấy lớp học này." });

        if (Role == "BranchManager")
        {
            var currentBranchId = User.GetBranchId();
            if (!currentBranchId.HasValue || cls.BranchId != currentBranchId.Value)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new
                {
                    message = "Bạn không có quyền chỉnh sửa lớp học của cơ sở khác."
                });
            }

            if (req.BranchId != currentBranchId.Value || req.BranchId != cls.BranchId)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new
                {
                    message = "Quản lý cơ sở không được chuyển lớp học sang cơ sở khác."
                });
            }
        }

        var trimmedClassName = req.ClassName.Trim();
        if (await db.Classes.AnyAsync(c => c.BranchId == req.BranchId && c.ClassName == trimmedClassName && c.Id != id))
            return Conflict(new { message = "Chi nhánh này đã có lớp trùng tên." });

        var course = await db.Courses.FindAsync(req.CourseId);
        if (course == null)
            return BadRequest(new { message = "Khóa học không tồn tại." });
        if (req.CourseId != cls.CourseId && !course.IsActive)
            return BadRequest(new { message = "Khóa học đã ngừng hoạt động, không thể chuyển lớp sang khóa học này." });

        var branch = await db.Branches.FindAsync(req.BranchId);
        if (branch == null)
            return BadRequest(new { message = "Cơ sở không tồn tại." });
        if (req.BranchId != cls.BranchId && !branch.IsActive)
            return BadRequest(new { message = "Cơ sở đã ngừng hoạt động, không thể chuyển lớp sang cơ sở này." });

        // Không gán giáo viên đã khóa (IsActive == false) hoặc khác cơ sở với lớp (nếu có chọn giáo viên chính)
        if (req.TeacherId.HasValue)
        {
            var teacher = await db.Users.FirstOrDefaultAsync(u => u.Id == req.TeacherId.Value && u.Role == "Teacher");
            if (teacher == null)
                return BadRequest(new { message = "Giáo viên không tồn tại hoặc tài khoản không có quyền Giáo viên." });
            if (!teacher.IsActive)
                return BadRequest(new { message = "Không thể gán giáo viên đã bị khóa tài khoản (IsActive = false)." });
            if (teacher.BranchId != req.BranchId)
                return BadRequest(new { message = "Giáo viên được phân công phải thuộc cùng cơ sở với lớp học." });
        }

        // Validate phụ giảng (nếu có)
        if (req.AssistantTeacherId.HasValue)
        {
            if (req.TeacherId.HasValue && req.AssistantTeacherId.Value == req.TeacherId.Value)
                return BadRequest(new { message = "Phụ giảng không được trùng với giáo viên chính." });

            var assistantTeacher = await db.Users.FirstOrDefaultAsync(u => u.Id == req.AssistantTeacherId.Value && u.Role == "Teacher");
            if (assistantTeacher == null)
                return BadRequest(new { message = "Phụ giảng không tồn tại hoặc tài khoản không có quyền Giáo viên." });
            if (!assistantTeacher.IsActive)
                return BadRequest(new { message = "Không thể gán phụ giảng đã bị khóa tài khoản (IsActive = false)." });
            if (assistantTeacher.BranchId != req.BranchId)
                return BadRequest(new { message = "Phụ giảng được phân công phải thuộc cùng cơ sở với lớp học." });
        }

        // Không cho hạ MaxStudents xuống dưới sĩ số hiện tại
        var activeStudentsCount = await db.StudentClasses
            .CountAsync(sc => sc.ClassId == id && sc.Status == "Active");
        if (req.MaxStudents.HasValue && req.MaxStudents.Value < activeStudentsCount)
        {
            return BadRequest(new
            {
                message = $"Không thể hạ sĩ số tối đa ({req.MaxStudents.Value}) xuống dưới sĩ số học viên đang theo học hiện tại ({activeStudentsCount} học viên)."
            });
        }

        // Không đổi Status từ Finished sang Ongoing (hoặc mở lại Upcoming)
        if (cls.Status == "Finished" && req.Status != "Finished")
        {
            return BadRequest(new
            {
                message = "Lớp học đã kết thúc (Finished), không thể chuyển trạng thái quay lại Đang học (Ongoing)."
            });
        }

        var today = ScheduleShifts.GetVietnamToday();

        if (req.Status == "Upcoming" &&
            ((req.StartDate.HasValue && today >= req.StartDate.Value) ||
             await db.Schedules.AnyAsync(s => s.ClassId == id && s.StudyDate <= today)))
        {
            return BadRequest(new { message = "Lớp đã bắt đầu, không thể chuyển về Sắp mở." });
        }

        if (req.Status == "Ongoing" && req.StartDate.HasValue && today < req.StartDate.Value)
        {
            return BadRequest(new { message = "Lớp chưa tới ngày khai giảng." });
        }

        if (cls.Status != "Finished" && req.Status == "Finished" && req.EndDate.HasValue && today <= req.EndDate.Value)
        {
            return BadRequest(new
            {
                message = "Lớp chưa tới ngày kết thúc; nếu lớp kết thúc sớm, đổi ngày kết thúc trước rồi mới đổi trạng thái."
            });
        }

        // Không đổi học phí của lớp (TuitionFee) khi đã có học phí phát sinh
        if (req.TuitionFee != cls.TuitionFee && await db.Tuitions.AnyAsync(t => t.ClassId == id && !t.IsCancelled))
        {
            return BadRequest(new
            {
                message = "Không thể thay đổi học phí của lớp khi đã có khoản thu học phí phát sinh cho lớp này."
            });
        }

        if (req.StartDate.HasValue && req.EndDate.HasValue && req.EndDate.Value < req.StartDate.Value)
            return BadRequest(new { message = "Ngày kết thúc không được trước ngày bắt đầu." });

        if (!ScheduleShifts.TryValidateTemplate(
                req.ScheduleDays,
                req.ScheduleShift,
                req.WeekendShift,
                req.StartDate,
                req.EndDate,
                out var newDays,
                out var normalizedDays,
                out var normalizedWeekdayShift,
                out var normalizedWeekendShift,
                out var templateError))
        {
            return BadRequest(new { message = templateError });
        }

        var trimmedRoom = string.IsNullOrWhiteSpace(req.Room) ? null : req.Room.Trim();
        var oldNormalizedDays = cls.ScheduleDays;
        var oldNormalizedShift = cls.ScheduleShift;
        var oldNormalizedWeekendShift = cls.WeekendShift;
        var oldTrimmedRoom = string.IsNullOrWhiteSpace(cls.Room) ? null : cls.Room.Trim();

        bool scheduleConfigChanged =
            !string.Equals(oldNormalizedDays, normalizedDays, StringComparison.Ordinal) ||
            !string.Equals(oldNormalizedShift, normalizedWeekdayShift, StringComparison.Ordinal) ||
            !string.Equals(oldNormalizedWeekendShift, normalizedWeekendShift, StringComparison.Ordinal) ||
            !string.Equals(oldTrimmedRoom, trimmedRoom, StringComparison.OrdinalIgnoreCase) ||
            cls.StartDate != req.StartDate ||
            cls.EndDate != req.EndDate ||
            cls.BranchId != req.BranchId;

        var classType = NormalizeClassTypeForWrite(req.ClassType);
        if (classType.Length > 100)
            return BadRequest(new { message = "Hình thức lớp không được vượt quá 100 ký tự." });

        var (blockValid, requestedBlockCode, blockError) = await BlockCatalog.ValidateForWriteAsync(db, req.BlockCode, cls.BlockCode);
        if (!blockValid)
            return BadRequest(new { message = blockError });

        void ApplyClassUpdates()
        {
            cls.ClassName = trimmedClassName;
            cls.CourseId = req.CourseId;
            cls.TeacherId = req.TeacherId;
            cls.AssistantTeacherId = req.AssistantTeacherId;
            cls.BranchId = req.BranchId;
            cls.ClassType = classType;
            cls.BlockCode = requestedBlockCode;
            cls.MaxStudents = req.MaxStudents;
            cls.StartDate = req.StartDate;
            cls.EndDate = req.EndDate;
            cls.TuitionFee = req.TuitionFee;
            cls.ScheduleDays = normalizedDays;
            cls.ScheduleShift = normalizedWeekdayShift;
            cls.WeekendShift = normalizedWeekendShift;
            cls.Room = trimmedRoom;
            cls.Note = req.Note?.Trim();
            cls.IsOpenForRegistration = req.IsOpenForRegistration;
            cls.Status = req.Status;
            cls.UpdatedAt = DateTime.UtcNow;
        }

        if (!scheduleConfigChanged)
        {
            if (cls.TeacherId != req.TeacherId || cls.AssistantTeacherId != req.AssistantTeacherId)
            {
                var existingFutureSchedules = await db.Schedules
                    .AsNoTracking()
                    .Where(s => s.ClassId == id && s.StudyDate > today && s.Status != "Cancelled")
                    .ToListAsync();
                var teacherConflictMsg = await CheckTeacherConflictAsync(req.TeacherId, req.AssistantTeacherId, id, existingFutureSchedules);
                if (teacherConflictMsg != null)
                    return Conflict(new { message = teacherConflictMsg });
            }

            ApplyClassUpdates();
            await db.SaveChangesAsync();
            return NoContent();
        }

        var futureSchedules = await db.Schedules
            .Where(s => s.ClassId == id && s.StudyDate > today)
            .ToListAsync();

        var futureIds = futureSchedules.Select(s => s.Id).ToList();
        var linkedIds = new HashSet<int>();
        if (futureIds.Count > 0)
        {
            var attIds = await db.Attendances.Where(a => futureIds.Contains(a.ScheduleId)).Select(a => a.ScheduleId).ToListAsync();
            var taIds = await db.TeacherAttendances.Where(ta => futureIds.Contains(ta.ScheduleId)).Select(ta => ta.ScheduleId).ToListAsync();
            var lpIds = await db.LessonProgresses.Where(lp => lp.ScheduleId.HasValue && futureIds.Contains(lp.ScheduleId.Value)).Select(lp => lp.ScheduleId!.Value).ToListAsync();
            var hwIds = await db.Homeworks.Where(h => h.ScheduleId.HasValue && futureIds.Contains(h.ScheduleId.Value)).Select(h => h.ScheduleId!.Value).ToListAsync();
            var lrIds = await db.LeaveRequests.Where(lr => lr.ScheduleId.HasValue && futureIds.Contains(lr.ScheduleId.Value)).Select(lr => lr.ScheduleId!.Value).ToListAsync();
            linkedIds.UnionWith(attIds);
            linkedIds.UnionWith(taIds);
            linkedIds.UnionWith(lpIds);
            linkedIds.UnionWith(hwIds);
            linkedIds.UnionWith(lrIds);
        }

        ScheduleShifts.TryParseDays(oldNormalizedDays, out var oldDays, out _, out _);
        var toDelete = new List<Schedule>();
        var keptDates = new HashSet<DateOnly>();

        foreach (var s in futureSchedules)
        {
            if (linkedIds.Contains(s.Id) || !IsUnmodifiedFromOldTemplate(s, oldDays, oldNormalizedShift, oldNormalizedWeekendShift, oldTrimmedRoom))
            {
                keptDates.Add(s.StudyDate);
            }
            else
            {
                toDelete.Add(s);
            }
        }

        var newSchedules = new List<Schedule>();
        if (newDays.Count > 0)
        {
            var tomorrow = today.AddDays(1);
            var genStart = req.StartDate!.Value > tomorrow ? req.StartDate!.Value : tomorrow;
            var effectiveEndDate = ScheduleShifts.GetEffectiveEndDate(req.StartDate!.Value, req.EndDate, today);
            if (genStart <= effectiveEndDate)
            {
                var holidayDates = await RollingScheduleHelper.GetHolidayDatesAsync(db, genStart, effectiveEndDate);
                if (holidayDates.Count > 0)
                    keptDates.UnionWith(holidayDates);

                newSchedules = ScheduleShifts.BuildTemplateSchedules(
                    id,
                    genStart,
                    effectiveEndDate,
                    newDays,
                    normalizedWeekdayShift,
                    normalizedWeekendShift,
                    trimmedRoom,
                    keptDates);

                var conflictMsg = await CheckRoomConflictAsync(req.BranchId, id, trimmedRoom, newSchedules);
                if (conflictMsg != null)
                    return Conflict(new { message = conflictMsg });

                var teacherConflictMsg = await CheckTeacherConflictAsync(req.TeacherId, req.AssistantTeacherId, id, newSchedules);
                if (teacherConflictMsg != null)
                    return Conflict(new { message = teacherConflictMsg });
            }
        }

        await using var tx = await db.Database.BeginTransactionAsync();
        try
        {
            ApplyClassUpdates();
            if (toDelete.Count > 0)
                db.Schedules.RemoveRange(toDelete);
            if (newSchedules.Count > 0)
                db.Schedules.AddRange(newSchedules);

            await db.SaveChangesAsync();
            await tx.CommitAsync();
        }
        catch
        {
            await tx.RollbackAsync();
            throw;
        }

        return NoContent();
    }

    [HttpDelete("{id}")]
    [Authorize(Roles = "SuperAdmin,BranchManager")]
    public async Task<IActionResult> DeleteClass(int id)
    {
        var cls = await db.Classes.FindAsync(id);
        if (cls == null) return NotFound(new { message = "Không tìm thấy lớp học này." });

        if (Role == "BranchManager")
        {
            var currentBranchId = User.GetBranchId();
            if (!currentBranchId.HasValue || cls.BranchId != currentBranchId.Value)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new
                {
                    message = "Bạn không có quyền xóa/đóng lớp học của cơ sở khác."
                });
            }
        }

        var reasons = new List<string>();

        // 1. Còn ghi danh Active
        var activeEnrollmentsCount = await db.StudentClasses
            .CountAsync(sc => sc.ClassId == id && sc.Status == "Active");
        if (activeEnrollmentsCount > 0)
        {
            reasons.Add($"còn {activeEnrollmentsCount} học viên đang theo học (Active)");
        }

        // 2. Còn lịch học tương lai chưa diễn ra
        var today = ScheduleShifts.GetVietnamToday();
        var futureSchedulesCount = await db.Schedules
            .CountAsync(s => s.ClassId == id && s.Status == "Scheduled" && s.StudyDate >= today);
        if (futureSchedulesCount > 0)
        {
            reasons.Add($"còn {futureSchedulesCount} lịch học tương lai chưa diễn ra");
        }

        // 3. Còn bài tập chưa kết thúc hoặc chưa chấm xong
        var nowUtc = DateTime.UtcNow;
        var unfinishedHomeworksCount = await db.Homeworks
            .CountAsync(h => h.ClassId == id && (
                (h.DueDate != null && h.DueDate > nowUtc) ||
                db.HomeworkSubmissions.Any(sub => sub.ClassId == id && sub.HomeworkId == h.Id && sub.Status != "Reviewed")
            ));
        if (unfinishedHomeworksCount > 0)
        {
            reasons.Add($"còn {unfinishedHomeworksCount} bài tập chưa kết thúc hoặc chưa chấm xong");
        }

        // 4. Còn học phí chưa thu đủ
        var unpaidTuitionsCount = await db.Tuitions
            .CountAsync(t => t.ClassId == id && !t.IsCancelled &&
                (t.Payments.Where(p => p.Status == "Confirmed").Sum(p => (decimal?)p.Amount) ?? 0m) < (t.Amount - t.Discount));
        if (unpaidTuitionsCount > 0)
        {
            reasons.Add($"còn {unpaidTuitionsCount} khoản học phí chưa thu đủ");
        }

        if (reasons.Count > 0)
        {
            return BadRequest(new
            {
                message = $"Không thể xóa/đóng lớp học \"{cls.ClassName}\" vì: {string.Join("; ", reasons)}. Vui lòng xử lý hoàn tất trước khi đóng lớp.",
                reasons
            });
        }

        // Xóa mềm: đóng đăng ký, cập nhật trạng thái 'Finished' và ghi nhận UpdatedAt.
        cls.IsOpenForRegistration = false;
        cls.Status = "Finished";
        cls.UpdatedAt = DateTime.UtcNow;

        await db.SaveChangesAsync();
        return NoContent();
    }

    private static bool IsUnmodifiedFromOldTemplate(
        Schedule s,
        IReadOnlyCollection<int> oldDays,
        string? oldWeekdayShift,
        string? oldWeekendShift,
        string? oldRoom)
    {
        if (oldDays.Count == 0 || (string.IsNullOrWhiteSpace(oldWeekdayShift) && string.IsNullOrWhiteSpace(oldWeekendShift)))
            return false;

        var isoDay = ScheduleShifts.ToIsoDayOfWeek(s.StudyDate.DayOfWeek);
        if (!oldDays.Contains(isoDay))
            return false;

        var slot = ScheduleShifts.GetSlotForDayIncludingLegacy(oldWeekdayShift, oldWeekendShift, isoDay);
        if (slot == null)
            return false;

        var sessionRoom = string.IsNullOrWhiteSpace(s.Room) ? null : s.Room.Trim();
        return s.StartTime == slot.Start
            && s.EndTime == slot.End
            && string.Equals(sessionRoom, oldRoom, StringComparison.OrdinalIgnoreCase)
            && s.SubstituteTeacherId == null
            && s.Status == "Scheduled"
            && string.IsNullOrEmpty(s.Note);
    }

    private async Task<string?> CheckRoomConflictAsync(
        int branchId,
        int? excludeClassId,
        string? trimmedRoom,
        IReadOnlyList<Schedule> sessionsToCreate)
    {
        if (string.IsNullOrWhiteSpace(trimmedRoom) || sessionsToCreate.Count == 0)
            return null;

        var minDate = sessionsToCreate.Min(s => s.StudyDate);
        var maxDate = sessionsToCreate.Max(s => s.StudyDate);
        var normalizedRoom = trimmedRoom.ToLowerInvariant();

        var existing = await db.Schedules
            .Include(s => s.Class)
            .Where(s => s.Class.BranchId == branchId
                && (!excludeClassId.HasValue || s.ClassId != excludeClassId.Value)
                && s.Status != "Cancelled"
                && s.Room != null
                && s.Room != ""
                && s.StudyDate >= minDate
                && s.StudyDate <= maxDate)
            .Select(s => new
            {
                s.StudyDate,
                s.StartTime,
                s.EndTime,
                s.Room,
                s.Class.ClassName
            })
            .ToListAsync();

        var byDate = existing
            .Where(e => e.Room!.Trim().ToLowerInvariant() == normalizedRoom)
            .GroupBy(e => e.StudyDate)
            .ToDictionary(g => g.Key, g => g.ToList());

        foreach (var session in sessionsToCreate)
        {
            if (!byDate.TryGetValue(session.StudyDate, out var sameDay))
                continue;

            var conflict = sameDay.FirstOrDefault(other =>
                session.StartTime < other.EndTime && other.StartTime < session.EndTime);

            if (conflict != null)
            {
                return $"Phòng \"{trimmedRoom}\" đã có lịch học trùng vào ngày {session.StudyDate:dd/MM/yyyy} ({conflict.StartTime:HH:mm}-{conflict.EndTime:HH:mm}) với lớp \"{conflict.ClassName}\".";
            }
        }

        return null;
    }

    private async Task<string?> CheckTeacherConflictAsync(
        int? teacherId,
        int? assistantTeacherId,
        int? excludeClassId,
        IReadOnlyList<Schedule> sessionsToCheck)
    {
        var targetTeacherIds = new[] { teacherId, assistantTeacherId }
            .Where(id => id.HasValue)
            .Select(id => id!.Value)
            .Distinct()
            .ToList();

        if (targetTeacherIds.Count == 0 || sessionsToCheck.Count == 0)
            return null;

        var minDate = sessionsToCheck.Min(s => s.StudyDate);
        var maxDate = sessionsToCheck.Max(s => s.StudyDate);

        var existing = await db.Schedules
            .AsNoTracking()
            .Include(s => s.Class)
            .Where(s => (!excludeClassId.HasValue || s.ClassId != excludeClassId.Value)
                && s.Status != "Cancelled"
                && s.StudyDate >= minDate
                && s.StudyDate <= maxDate
                && (
                    (s.SubstituteTeacherId.HasValue && targetTeacherIds.Contains(s.SubstituteTeacherId.Value)) ||
                    (!s.SubstituteTeacherId.HasValue && s.Class.TeacherId.HasValue && targetTeacherIds.Contains(s.Class.TeacherId.Value)) ||
                    (s.Class.AssistantTeacherId.HasValue && targetTeacherIds.Contains(s.Class.AssistantTeacherId.Value))
                ))
            .Select(s => new
            {
                s.StudyDate,
                s.StartTime,
                s.EndTime,
                s.Class.ClassName,
                EffectiveTeacherId = s.SubstituteTeacherId ?? s.Class.TeacherId,
                s.Class.AssistantTeacherId
            })
            .ToListAsync();

        if (existing.Count == 0)
            return null;

        var teacherNames = await db.Users
            .AsNoTracking()
            .Where(u => targetTeacherIds.Contains(u.Id))
            .ToDictionaryAsync(u => u.Id, u => u.FullName);

        var byDate = existing
            .GroupBy(e => e.StudyDate)
            .ToDictionary(g => g.Key, g => g.ToList());

        foreach (var session in sessionsToCheck)
        {
            if (!byDate.TryGetValue(session.StudyDate, out var sameDay))
                continue;

            var conflict = sameDay.FirstOrDefault(other =>
                session.StartTime < other.EndTime && other.StartTime < session.EndTime);

            if (conflict != null)
            {
                var conflictedTeacherId = targetTeacherIds.FirstOrDefault(tid =>
                    conflict.EffectiveTeacherId == tid || conflict.AssistantTeacherId == tid);
                var teacherLabel = teacherNames.TryGetValue(conflictedTeacherId, out var name)
                    ? $"\"{name}\""
                    : $"ID {conflictedTeacherId}";

                return $"Giáo viên {teacherLabel} đã có lịch dạy trùng vào ngày {session.StudyDate:dd/MM/yyyy} ({conflict.StartTime:HH:mm}-{conflict.EndTime:HH:mm}) với lớp \"{conflict.ClassName}\".";
            }
        }

        return null;
    }
}