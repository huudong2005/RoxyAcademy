using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using RoxyAcademy.Api.Data;
using RoxyAcademy.Api.Dtos;
using RoxyAcademy.Api.Extensions;
using RoxyAcademy.Api.Models;
using RoxyAcademy.Api.Services;

namespace RoxyAcademy.Api.Controllers;

[Route("api/session-evaluations")]
[ApiController]
[Authorize]
public class SessionEvaluationsController(RoxyDbContext db) : ControllerBase
{
    private static readonly HashSet<string> AbsentStatuses = new(StringComparer.Ordinal)
    {
        "ExcusedAbsent",
        "UnexcusedAbsent"
    };

    private string Role => User.GetRole();
    private int CurrentUserId => User.GetUserId();
    private static DateTime VnNow => DateTime.UtcNow.AddHours(7);

    [HttpGet("schedule/{scheduleId:int}")]
    [Authorize(Roles = "SuperAdmin,BranchManager,Teacher")]
    public async Task<ActionResult<IEnumerable<ScheduleStudentEvaluationDto>>> GetBySchedule(int scheduleId)
    {
        var schedule = await db.Schedules
            .AsNoTracking()
            .Include(s => s.Class)
            .FirstOrDefaultAsync(s => s.Id == scheduleId);

        if (schedule == null)
            return NotFound(new { message = "Buổi học không tồn tại." });

        var scopeError = CheckScheduleAccess(schedule);
        if (scopeError != null) return scopeError;

        var enrollmentCutoffUtc = EnrollmentDateHelper.GetEnrollmentCutoffUtc(schedule.StudyDate);
        var activeEnrollments = await db.StudentClasses
            .AsNoTracking()
            .Include(sc => sc.Student)
            .Where(sc => sc.ClassId == schedule.ClassId
                && sc.Status == "Active"
                && sc.RegisteredAt < enrollmentCutoffUtc)
            .ToListAsync();

        var attendances = await db.Attendances
            .AsNoTracking()
            .Include(a => a.StudentClass).ThenInclude(sc => sc.Student)
            .Where(a => a.ScheduleId == scheduleId)
            .ToListAsync();

        var evaluations = await db.SessionEvaluations
            .AsNoTracking()
            .Include(e => e.Student)
            .Include(e => e.Teacher)
            .Where(e => e.ScheduleId == scheduleId)
            .ToListAsync();

        var attendanceMap = attendances.ToDictionary(a => a.StudentId);
        var evalMap = evaluations.ToDictionary(e => e.StudentId);

        // Gộp danh sách học viên Active của lớp + học viên đã có điểm danh / sao buổi này
        var studentsById = new Dictionary<int, string>();
        foreach (var sc in activeEnrollments)
            studentsById[sc.StudentId] = sc.Student.FullName;
        foreach (var a in attendances)
            studentsById.TryAdd(a.StudentId, a.StudentClass.Student.FullName);
        foreach (var e in evaluations)
            studentsById.TryAdd(e.StudentId, e.Student.FullName);

        var result = studentsById
            .OrderBy(kv => kv.Value)
            .ThenBy(kv => kv.Key)
            .Select(kv =>
            {
                attendanceMap.TryGetValue(kv.Key, out var att);
                evalMap.TryGetValue(kv.Key, out var ev);
                return new ScheduleStudentEvaluationDto(
                    kv.Key,
                    kv.Value,
                    att?.Status,
                    ev?.Stars,
                    ev?.Comment,
                    ev?.TeacherId,
                    ev?.Teacher?.FullName,
                    ev != null ? DateTime.SpecifyKind(ev.UpdatedAt, DateTimeKind.Utc) : null
                );
            })
            .ToList();

        return Ok(result);
    }

    [HttpPost("bulk")]
    [Authorize(Roles = "Teacher")]
    public async Task<IActionResult> BulkSave([FromBody] BulkSessionEvaluationRequest req)
    {
        if (req.Items == null)
            return BadRequest(new { message = "Danh sách đánh giá sao là bắt buộc." });

        var schedule = await db.Schedules
            .AsNoTracking()
            .Include(s => s.Class)
            .FirstOrDefaultAsync(s => s.Id == req.ScheduleId);

        if (schedule == null)
            return NotFound(new { message = "Buổi học không tồn tại." });

        var scopeError = CheckScheduleAccess(schedule);
        if (scopeError != null) return scopeError;

        // Deduplicate by StudentId (last item wins)
        var deduped = new Dictionary<int, BulkSessionEvaluationItemRequest>();
        foreach (var item in req.Items)
        {
            deduped[item.StudentId] = item;
        }

        if (deduped.Count == 0)
        {
            return Ok(new
            {
                message = "Không có thay đổi nào cần lưu.",
                savedCount = 0,
                deletedCount = 0
            });
        }

        // Chặn chấm sao mới/sửa sao cho buổi học trong tương lai (theo giờ Việt Nam UTC+7),
        // nhưng vẫn cho phép xóa sao (Stars == null) để dọn dữ liệu đã lỡ chấm trước đây.
        var todayVn = DateOnly.FromDateTime(VnNow);
        if (schedule.StudyDate > todayVn && deduped.Values.Any(item => item.Stars.HasValue))
        {
            return BadRequest(new { message = "Không thể chấm sao cho buổi học trong tương lai." });
        }

        var studentIds = deduped.Keys.ToList();
        var enrollmentCutoffUtc = EnrollmentDateHelper.GetEnrollmentCutoffUtc(schedule.StudyDate);

        var enrollmentsByStudent = await db.StudentClasses
            .AsNoTracking()
            .Where(sc => sc.ClassId == schedule.ClassId && studentIds.Contains(sc.StudentId))
            .ToDictionaryAsync(sc => sc.StudentId, sc => new { sc.Status, sc.RegisteredAt });

        var attendanceStatuses = await db.Attendances
            .AsNoTracking()
            .Where(a => a.ScheduleId == req.ScheduleId && studentIds.Contains(a.StudentId))
            .ToDictionaryAsync(a => a.StudentId, a => a.Status);

        // Validate toàn bộ trước khi ghi DB
        foreach (var (studentId, item) in deduped)
        {
            if (!enrollmentsByStudent.TryGetValue(studentId, out var enrollment))
            {
                return BadRequest(new { message = $"Học viên (ID: {studentId}) không thuộc lớp của buổi học này." });
            }

            if (item.Stars.HasValue)
            {
                if (enrollment.RegisteredAt >= enrollmentCutoffUtc)
                {
                    return BadRequest(new { message = $"Học viên (ID: {studentId}) ghi danh sau ngày buổi học, không thể chấm sao cho buổi này." });
                }

                if (item.Stars.Value is < 1 or > 5)
                {
                    return BadRequest(new { message = "Số sao đánh giá phải nằm trong khoảng từ 1 đến 5." });
                }

                if (attendanceStatuses.TryGetValue(studentId, out var attStatus) && AbsentStatuses.Contains(attStatus))
                {
                    return BadRequest(new { message = "Không thể chấm sao cho học viên vắng mặt trong buổi học này." });
                }

                if (!string.IsNullOrWhiteSpace(item.Comment) && item.Comment.Trim().Length > 1000)
                {
                    return BadRequest(new { message = "Nhận xét không vượt quá 1000 ký tự." });
                }
            }
        }

        var existingByStudent = await db.SessionEvaluations
            .Where(e => e.ScheduleId == req.ScheduleId && studentIds.Contains(e.StudentId))
            .ToDictionaryAsync(e => e.StudentId);

        var nowUtc = DateTime.UtcNow;
        var savedCount = 0;
        var deletedCount = 0;

        foreach (var (studentId, item) in deduped)
        {
            existingByStudent.TryGetValue(studentId, out var existing);

            if (!item.Stars.HasValue)
            {
                if (existing != null)
                {
                    db.SessionEvaluations.Remove(existing);
                    deletedCount++;
                }
                continue;
            }

            var comment = string.IsNullOrWhiteSpace(item.Comment) ? null : item.Comment.Trim();
            if (existing != null)
            {
                existing.Stars = item.Stars.Value;
                existing.Comment = comment;
                existing.TeacherId = CurrentUserId;
                existing.UpdatedAt = nowUtc;
            }
            else
            {
                db.SessionEvaluations.Add(new SessionEvaluation
                {
                    ScheduleId = req.ScheduleId,
                    StudentId = studentId,
                    Stars = item.Stars.Value,
                    Comment = comment,
                    TeacherId = CurrentUserId,
                    CreatedAt = nowUtc,
                    UpdatedAt = nowUtc
                });
            }

            savedCount++;
        }

        await db.SaveChangesAsync();

        // KHÔNG gửi thông báo cho phụ huynh khi chấm sao từng buổi
        return Ok(new
        {
            message = "Đã lưu đánh giá sao thành công.",
            savedCount,
            deletedCount
        });
    }

    [HttpGet("monthly-overview")]
    [Authorize(Roles = "SuperAdmin,BranchManager,Teacher")]
    public async Task<ActionResult<MonthlyEvaluationOverviewDto>> GetMonthlyOverview(
        [FromQuery] int? branchId,
        [FromQuery] int? year,
        [FromQuery] int? month)
    {
        var vnNow = VnNow;
        var targetYear = year ?? vnNow.Year;
        var targetMonth = month ?? vnNow.Month;

        if (targetMonth < 1 || targetMonth > 12 || targetYear < 2000 || targetYear > 2100)
            return BadRequest(new { message = "Tháng hoặc năm không hợp lệ." });

        var classQuery = db.Classes.AsNoTracking();

        if (Role == "SuperAdmin")
        {
            if (branchId.HasValue)
                classQuery = classQuery.Where(c => c.BranchId == branchId.Value);
        }
        else if (Role == "BranchManager")
        {
            var userBranchId = User.GetBranchId() ?? -1;
            classQuery = classQuery.Where(c => c.BranchId == userBranchId);
        }
        else if (Role == "Teacher")
        {
            var userBranchId = User.GetBranchId() ?? -1;
            classQuery = classQuery.Where(c =>
                c.BranchId == userBranchId &&
                (c.TeacherId == CurrentUserId ||
                 c.AssistantTeacherId == CurrentUserId ||
                 c.Schedules.Any(s => s.SubstituteTeacherId == CurrentUserId)));
        }
        else
        {
            return Forbid();
        }

        var classes = await classQuery
            .Select(c => new
            {
                c.Id,
                c.ClassName,
                c.BranchId,
                BranchName = c.Branch.BranchName,
                c.TeacherId,
                TeacherName = c.User != null ? c.User.FullName : null,
                StudentCount = db.StudentClasses.Count(sc => sc.ClassId == c.Id && sc.Status == "Active")
            })
            .ToListAsync();

        if (classes.Count == 0)
            return Ok(new MonthlyEvaluationOverviewDto(targetYear, targetMonth, []));

        var classIds = classes.Select(c => c.Id).ToList();
        var startDate = new DateOnly(targetYear, targetMonth, 1);
        var endDate = startDate.AddMonths(1).AddDays(-1);

        var rawEvaluations = await db.SessionEvaluations
            .AsNoTracking()
            .Where(e =>
                classIds.Contains(e.Schedule.ClassId) &&
                e.Schedule.StudyDate >= startDate &&
                e.Schedule.StudyDate <= endDate)
            .Select(e => new
            {
                e.Schedule.ClassId,
                e.ScheduleId,
                e.Schedule.StudyDate,
                e.StudentId,
                StudentName = e.Student.FullName,
                e.Stars
            })
            .ToListAsync();

        var evalStudentIds = rawEvaluations.Select(e => e.StudentId).Distinct().ToList();
        var enrollmentWindows = await EnrollmentDateHelper.GetEnrollmentWindowsForStudentsAsync(db, evalStudentIds);
        var evaluations = rawEvaluations
            .Where(e => enrollmentWindows.Any(w =>
                w.StudentId == e.StudentId &&
                w.ClassId == e.ClassId &&
                w.ContainsDate(e.StudyDate)))
            .ToList();

        var evalsByClass = evaluations
            .GroupBy(e => e.ClassId)
            .ToDictionary(g => g.Key, g => g.ToList());

        var items = classes
            .Select(c =>
            {
                evalsByClass.TryGetValue(c.Id, out var classEvals);

                var totalStars = classEvals?.Sum(e => e.Stars) ?? 0;
                var evaluatedSessionCount = classEvals != null
                    ? classEvals.Select(e => e.ScheduleId).Distinct().Count()
                    : 0;
                var averageStars = classEvals != null && classEvals.Count > 0
                    ? Math.Round((double)totalStars / classEvals.Count, 2)
                    : 0;

                var topStudent = classEvals?
                    .GroupBy(e => new { e.StudentId, e.StudentName })
                    .Select(g => new
                    {
                        g.Key.StudentId,
                        g.Key.StudentName,
                        TotalStars = g.Sum(x => x.Stars)
                    })
                    .OrderByDescending(x => x.TotalStars)
                    .ThenBy(x => x.StudentName)
                    .ThenBy(x => x.StudentId)
                    .FirstOrDefault();

                return new MonthlyClassEvaluationOverviewItemDto(
                    c.Id,
                    c.ClassName,
                    c.BranchId,
                    c.BranchName,
                    c.TeacherId,
                    c.TeacherName,
                    c.StudentCount,
                    totalStars,
                    evaluatedSessionCount,
                    averageStars,
                    topStudent?.StudentId,
                    topStudent?.StudentName,
                    topStudent?.TotalStars ?? 0
                );
            })
            .OrderByDescending(x => x.TotalStars)
            .ThenBy(x => x.ClassName)
            .ThenBy(x => x.ClassId)
            .ToList();

        return Ok(new MonthlyEvaluationOverviewDto(targetYear, targetMonth, items));
    }

    [HttpGet("class/{classId:int}/monthly")]
    [Authorize(Roles = "SuperAdmin,BranchManager,Teacher")]
    public async Task<ActionResult<ClassMonthlyEvaluationDto>> GetClassMonthly(
        int classId,
        [FromQuery] int? year,
        [FromQuery] int? month)
    {
        var vnNow = VnNow;
        var targetYear = year ?? vnNow.Year;
        var targetMonth = month ?? vnNow.Month;

        if (targetMonth < 1 || targetMonth > 12 || targetYear < 2000 || targetYear > 2100)
            return BadRequest(new { message = "Tháng hoặc năm không hợp lệ." });

        var cls = await db.Classes
            .AsNoTracking()
            .FirstOrDefaultAsync(c => c.Id == classId);

        if (cls == null)
            return NotFound(new { message = "Lớp học không tồn tại." });

        if (Role == "BranchManager")
        {
            var userBranchId = User.GetBranchId() ?? -1;
            if (cls.BranchId != userBranchId)
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Bạn không có quyền xem đánh giá của lớp thuộc cơ sở khác." });
        }
        else if (Role == "Teacher")
        {
            var userBranchId = User.GetBranchId() ?? -1;
            var isClassTeacher = cls.BranchId == userBranchId &&
                (cls.TeacherId == CurrentUserId ||
                 cls.AssistantTeacherId == CurrentUserId ||
                 await db.Schedules.AnyAsync(s => s.ClassId == classId && s.SubstituteTeacherId == CurrentUserId));
            if (!isClassTeacher)
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Bạn không phụ trách giảng dạy lớp học này." });
        }

        var startDate = new DateOnly(targetYear, targetMonth, 1);
        var endDate = startDate.AddMonths(1).AddDays(-1);
        var monthEndCutoffUtc = EnrollmentDateHelper.GetEnrollmentCutoffUtc(endDate);

        var activeEnrollments = await db.StudentClasses
            .AsNoTracking()
            .Include(sc => sc.Student)
            .Where(sc => sc.ClassId == classId
                && sc.Status == "Active"
                && sc.RegisteredAt < monthEndCutoffUtc)
            .ToListAsync();

        var rawMonthEvaluations = await db.SessionEvaluations
            .AsNoTracking()
            .Include(e => e.Student)
            .Where(e => e.Schedule.ClassId == classId && e.Schedule.StudyDate >= startDate && e.Schedule.StudyDate <= endDate)
            .Select(e => new { e.StudentId, StudentName = e.Student.FullName, e.Stars, e.Schedule.StudyDate })
            .ToListAsync();

        var evalStudentIds = rawMonthEvaluations.Select(e => e.StudentId).Distinct().ToList();
        var enrollmentWindows = await EnrollmentDateHelper.GetEnrollmentWindowsForStudentsAsync(db, evalStudentIds, classId);
        var monthEvaluations = rawMonthEvaluations
            .Where(e => enrollmentWindows.Any(w => w.StudentId == e.StudentId && w.ContainsDate(e.StudyDate)))
            .ToList();

        var studentsById = new Dictionary<int, string>();
        foreach (var sc in activeEnrollments)
            studentsById[sc.StudentId] = sc.Student.FullName;
        foreach (var e in monthEvaluations)
            studentsById.TryAdd(e.StudentId, e.StudentName);

        var statsByStudent = monthEvaluations
            .GroupBy(e => e.StudentId)
            .ToDictionary(
                g => g.Key,
                g => (Total: g.Sum(x => x.Stars), Count: g.Count()));

        var students = studentsById
            .OrderBy(kv => kv.Value)
            .ThenBy(kv => kv.Key)
            .Select(kv =>
            {
                statsByStudent.TryGetValue(kv.Key, out var st);
                var avg = st.Count > 0 ? Math.Round((double)st.Total / st.Count, 2) : 0;
                return new ClassMonthlyStudentEvaluationDto(
                    kv.Key,
                    kv.Value,
                    st.Total,
                    st.Count,
                    avg
                );
            })
            .ToList();

        return Ok(new ClassMonthlyEvaluationDto(
            cls.Id,
            cls.ClassName,
            targetYear,
            targetMonth,
            students
        ));
    }

    [HttpGet("student/{studentId:int}")]
    [Authorize(Roles = "SuperAdmin,BranchManager,Teacher,Parent,Student")]
    public async Task<ActionResult<StudentMonthlyEvaluationDto>> GetByStudent(
        int studentId,
        [FromQuery] int? year,
        [FromQuery] int? month)
    {
        var vnNow = VnNow;
        var targetYear = year ?? vnNow.Year;
        var targetMonth = month ?? vnNow.Month;

        if (targetMonth < 1 || targetMonth > 12 || targetYear < 2000 || targetYear > 2100)
            return BadRequest(new { message = "Tháng hoặc năm không hợp lệ." });

        var student = await db.Students
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.Id == studentId);

        if (student == null)
            return NotFound(new { message = "Không tìm thấy học viên này." });

        // Phân quyền cứng theo GEMINI.md
        if (Role == "Parent")
        {
            if (student.ParentId != CurrentUserId)
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Bạn chỉ có quyền xem đánh giá sao của con mình." });
        }
        else if (Role == "Student")
        {
            if (student.UserId != CurrentUserId)
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Bạn chỉ có quyền xem đánh giá sao của chính mình." });
        }
        else if (Role == "BranchManager")
        {
            var userBranchId = User.GetBranchId() ?? -1;
            if (student.BranchId != userBranchId)
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Bạn không có quyền xem đánh giá sao của học viên cơ sở khác." });
        }
        else if (Role == "Teacher")
        {
            var userBranchId = User.GetBranchId() ?? -1;
            var teachesStudent = student.BranchId == userBranchId &&
                await db.StudentClasses.AnyAsync(sc =>
                    sc.StudentId == studentId &&
                    sc.Class.BranchId == userBranchId &&
                    (sc.Class.TeacherId == CurrentUserId ||
                     sc.Class.AssistantTeacherId == CurrentUserId ||
                     db.Schedules.Any(s => s.ClassId == sc.ClassId && s.SubstituteTeacherId == CurrentUserId)));
            if (!teachesStudent)
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Bạn chỉ có quyền xem đánh giá sao của học viên thuộc lớp mình giảng dạy." });
        }
        else if (Role != "SuperAdmin")
        {
            return Forbid();
        }

        var startDate = new DateOnly(targetYear, targetMonth, 1);
        var endDate = startDate.AddMonths(1).AddDays(-1);

        var rawSessions = await db.SessionEvaluations
            .AsNoTracking()
            .Include(e => e.Schedule).ThenInclude(s => s.Class)
            .Include(e => e.Teacher)
            .Where(e => e.StudentId == studentId && e.Schedule.StudyDate >= startDate && e.Schedule.StudyDate <= endDate)
            .OrderByDescending(e => e.Schedule.StudyDate)
            .ThenByDescending(e => e.Schedule.StartTime)
            .ToListAsync();

        var enrollmentWindows = await EnrollmentDateHelper.GetEnrollmentWindowsForStudentsAsync(db, [studentId]);
        rawSessions = rawSessions
            .Where(e => enrollmentWindows.Any(w => w.ClassId == e.Schedule.ClassId && w.ContainsDate(e.Schedule.StudyDate)))
            .ToList();

        var sessions = rawSessions.Select(e => new StudentSessionEvaluationItemDto(
            e.Id,
            e.ScheduleId,
            e.Schedule.StudyDate,
            e.Schedule.StartTime,
            e.Schedule.EndTime,
            e.Schedule.ClassId,
            e.Schedule.Class.ClassName,
            e.Stars,
            e.Comment,
            e.TeacherId,
            e.Teacher?.FullName,
            DateTime.SpecifyKind(e.UpdatedAt, DateTimeKind.Utc)
        )).ToList();

        var totalStars = sessions.Sum(s => s.Stars);
        var evaluatedSessions = sessions.Count;
        var averageStars = evaluatedSessions > 0 ? Math.Round((double)totalStars / evaluatedSessions, 2) : 0;

        return Ok(new StudentMonthlyEvaluationDto(
            student.Id,
            student.FullName,
            targetYear,
            targetMonth,
            totalStars,
            evaluatedSessions,
            averageStars,
            sessions
        ));
    }

    private ActionResult? CheckScheduleAccess(Schedule schedule)
    {
        if (Role == "SuperAdmin") return null;

        if (Role == "BranchManager")
        {
            var userBranchId = User.GetBranchId() ?? -1;
            if (schedule.Class.BranchId != userBranchId)
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Bạn không có quyền thao tác trên buổi học của cơ sở khác." });
            return null;
        }

        if (Role == "Teacher")
        {
            var userBranchId = User.GetBranchId() ?? -1;
            if (schedule.Class.BranchId != userBranchId ||
                (schedule.Class.TeacherId != CurrentUserId && schedule.Class.AssistantTeacherId != CurrentUserId && schedule.SubstituteTeacherId != CurrentUserId))
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Bạn không phụ trách giảng dạy buổi học này." });
            return null;
        }

        return Forbid();
    }
}
