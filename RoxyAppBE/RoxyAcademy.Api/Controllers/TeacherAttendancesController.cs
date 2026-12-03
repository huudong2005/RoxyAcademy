using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using RoxyAcademy.Api.Data;
using RoxyAcademy.Api.Dtos;
using RoxyAcademy.Api.Extensions;
using RoxyAcademy.Api.Models;

namespace RoxyAcademy.Api.Controllers;

[Route("api/teacher-attendances")]
[ApiController]
[Authorize(Roles = "SuperAdmin,BranchManager")]
public class TeacherAttendancesController(RoxyDbContext db) : ControllerBase
{
    private static readonly HashSet<string> ValidStatuses = new(StringComparer.Ordinal)
    {
        "Present",
        "AbsentSubstitute",
        "Absent"
    };

    private string Role => User.GetRole();
    private int UserId => User.GetUserId();
    private static DateTime VnNow => DateTime.UtcNow.AddHours(7);

    [HttpPost("mark")]
    public async Task<ActionResult<TeacherAttendanceDto>> Mark([FromBody] MarkTeacherAttendanceRequest req)
    {
        if (!ValidStatuses.Contains(req.Status))
        {
            return BadRequest(new { message = "Trạng thái chấm công không hợp lệ. Chỉ chấp nhận: Present, AbsentSubstitute, Absent." });
        }

        var schedule = await db.Schedules
            .Include(s => s.Class)
            .FirstOrDefaultAsync(s => s.Id == req.ScheduleId);

        if (schedule == null)
        {
            return NotFound(new { message = "Không tìm thấy buổi học này." });
        }

        if (Role == "BranchManager")
        {
            var userBranchId = User.GetBranchId() ?? -1;
            if (schedule.Class.BranchId != userBranchId)
            {
                return Forbid();
            }
        }

        var todayVn = DateOnly.FromDateTime(VnNow);
        if (schedule.StudyDate > todayVn)
        {
            return BadRequest(new { message = "Chỉ chấm công buổi học đã diễn ra hoặc trong hôm nay." });
        }

        if (req.Status == "AbsentSubstitute")
        {
            if (!req.SubstituteTeacherId.HasValue)
            {
                return BadRequest(new { message = "Vui lòng chọn giáo viên dạy thay." });
            }

            var subTeacherId = req.SubstituteTeacherId.Value;

            if (subTeacherId == schedule.Class.TeacherId)
            {
                return BadRequest(new { message = "Giáo viên dạy thay phải khác giáo viên chính của lớp." });
            }

            var subTeacher = await db.Users.FirstOrDefaultAsync(u => u.Id == subTeacherId);
            if (subTeacher == null || subTeacher.Role != "Teacher")
            {
                return BadRequest(new { message = "Giáo viên dạy thay không tồn tại hoặc không có vai trò Giáo viên." });
            }

            if (subTeacher.BranchId != schedule.Class.BranchId)
            {
                return BadRequest(new { message = "Giáo viên dạy thay phải thuộc cùng chi nhánh với lớp học." });
            }

            var hasConflict = await db.Schedules.AnyAsync(s =>
                s.Id != schedule.Id &&
                s.StudyDate == schedule.StudyDate &&
                s.Status != "Cancelled" &&
                s.StartTime < schedule.EndTime &&
                s.EndTime > schedule.StartTime &&
                (s.Class.TeacherId == subTeacherId || s.SubstituteTeacherId == subTeacherId));

            if (hasConflict)
            {
                return Conflict(new { message = "Giáo viên dạy thay đã có lịch dạy trùng giờ." });
            }
        }

        var nowUtc = DateTime.UtcNow;
        var trimmedNote = string.IsNullOrWhiteSpace(req.Note) ? null : req.Note.Trim();
        int? finalSubstituteId = req.Status == "AbsentSubstitute" ? req.SubstituteTeacherId : null;

        var attendance = await db.TeacherAttendances
            .FirstOrDefaultAsync(ta => ta.ScheduleId == schedule.Id);

        if (attendance == null)
        {
            attendance = new TeacherAttendance
            {
                ScheduleId = schedule.Id,
                TeacherId = schedule.Class.TeacherId,
                SubstituteTeacherId = finalSubstituteId,
                Status = req.Status,
                MarkedBy = UserId,
                MarkedAt = nowUtc,
                Note = trimmedNote
            };
            db.TeacherAttendances.Add(attendance);
        }
        else
        {
            attendance.TeacherId = schedule.Class.TeacherId;
            attendance.SubstituteTeacherId = finalSubstituteId;
            attendance.Status = req.Status;
            attendance.MarkedBy = UserId;
            attendance.MarkedAt = nowUtc;
            attendance.Note = trimmedNote;
        }

        // Tác dụng phụ lên buổi học
        if (req.Status == "Present")
        {
            schedule.SubstituteTeacherId = null;
            if (schedule.Status == "Cancelled")
            {
                schedule.Status = "Scheduled";
            }
        }
        else if (req.Status == "AbsentSubstitute")
        {
            schedule.SubstituteTeacherId = finalSubstituteId;
            if (schedule.Status == "Cancelled")
            {
                schedule.Status = "Scheduled";
            }
        }
        else if (req.Status == "Absent")
        {
            schedule.Status = "Cancelled";
            schedule.SubstituteTeacherId = null;
        }

        await db.SaveChangesAsync();

        var saved = await db.TeacherAttendances
            .AsNoTracking()
            .Include(ta => ta.Teacher)
            .Include(ta => ta.SubstituteTeacher)
            .Include(ta => ta.MarkedByUser)
            .FirstAsync(ta => ta.Id == attendance.Id);

        return Ok(MapToDto(saved));
    }

    [HttpGet("schedule/{scheduleId:int}")]
    public async Task<ActionResult<TeacherAttendanceDto>> GetBySchedule(int scheduleId)
    {
        var schedule = await db.Schedules
            .AsNoTracking()
            .Include(s => s.Class)
            .FirstOrDefaultAsync(s => s.Id == scheduleId);

        if (schedule == null)
        {
            return NotFound(new { message = "Không tìm thấy buổi học này." });
        }

        if (Role == "BranchManager")
        {
            var userBranchId = User.GetBranchId() ?? -1;
            if (schedule.Class.BranchId != userBranchId)
            {
                return Forbid();
            }
        }

        var attendance = await db.TeacherAttendances
            .AsNoTracking()
            .Include(ta => ta.Teacher)
            .Include(ta => ta.SubstituteTeacher)
            .Include(ta => ta.MarkedByUser)
            .FirstOrDefaultAsync(ta => ta.ScheduleId == scheduleId);

        if (attendance == null)
        {
            return NotFound(new { message = "Buổi học này chưa được chấm công." });
        }

        return Ok(MapToDto(attendance));
    }

    [HttpGet("summary")]
    public async Task<ActionResult<IEnumerable<TeacherAttendanceSummaryDto>>> GetSummary(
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

        var startDate = new DateOnly(targetYear, targetMonth, 1);
        var endDate = startDate.AddMonths(1).AddDays(-1);
        var userBranchId = User.GetBranchId() ?? -1;

        var schedulesQuery = db.Schedules
            .AsNoTracking()
            .Where(s => s.StudyDate >= startDate && s.StudyDate <= endDate);

        if (Role == "BranchManager")
        {
            schedulesQuery = schedulesQuery.Where(s => s.Class.BranchId == userBranchId);
        }

        var schedules = await schedulesQuery
            .Select(s => new
            {
                MainTeacherId = s.Class.TeacherId,
                Attendance = s.TeacherAttendance == null
                    ? null
                    : new
                    {
                        s.TeacherAttendance.TeacherId,
                        s.TeacherAttendance.SubstituteTeacherId,
                        s.TeacherAttendance.Status
                    }
            })
            .ToListAsync();

        var statsByTeacher = new Dictionary<int, TeacherStats>();

        TeacherStats GetOrCreate(int teacherId)
        {
            if (!statsByTeacher.TryGetValue(teacherId, out var stats))
            {
                stats = new TeacherStats();
                statsByTeacher[teacherId] = stats;
            }
            return stats;
        }

        foreach (var s in schedules)
        {
            var mainTeacherId = s.Attendance != null ? s.Attendance.TeacherId : s.MainTeacherId;
            var mainStats = GetOrCreate(mainTeacherId);

            if (s.Attendance == null)
            {
                mainStats.Unmarked++;
            }
            else if (s.Attendance.Status == "Present")
            {
                mainStats.TaughtMain++;
            }
            else
            {
                // Absent hoặc AbsentSubstitute đều tính là nghỉ với vai trò giáo viên chính
                mainStats.Absent++;
            }

            if (s.Attendance != null &&
                s.Attendance.Status == "AbsentSubstitute" &&
                s.Attendance.SubstituteTeacherId.HasValue)
            {
                var subStats = GetOrCreate(s.Attendance.SubstituteTeacherId.Value);
                subStats.TaughtSubstitute++;
            }
        }

        var teacherIds = statsByTeacher.Keys.ToList();
        if (teacherIds.Count == 0)
        {
            return Ok(Array.Empty<TeacherAttendanceSummaryDto>());
        }

        var teachersQuery = db.Users
            .AsNoTracking()
            .Include(u => u.Branch)
            .Where(u => teacherIds.Contains(u.Id));

        if (Role == "BranchManager")
        {
            teachersQuery = teachersQuery.Where(u => u.BranchId == userBranchId);
        }

        var teachers = await teachersQuery.ToListAsync();

        var result = teachers
            .Select(t =>
            {
                var st = statsByTeacher[t.Id];
                var totalScheduled = st.TaughtMain + st.Absent + st.Unmarked;
                return new TeacherAttendanceSummaryDto(
                    t.Id,
                    t.FullName,
                    t.Branch?.BranchName ?? "",
                    st.TaughtMain,
                    st.TaughtSubstitute,
                    st.Absent,
                    st.Unmarked,
                    totalScheduled
                );
            })
            .Where(dto => dto.TotalScheduled > 0 || dto.TaughtSubstitute > 0)
            .OrderBy(dto => dto.TeacherName)
            .ToList();

        return Ok(result);
    }

    private static TeacherAttendanceDto MapToDto(TeacherAttendance ta) => new(
        ta.Id,
        ta.ScheduleId,
        ta.TeacherId,
        ta.Teacher.FullName,
        ta.SubstituteTeacherId,
        ta.SubstituteTeacher?.FullName,
        ta.Status,
        ta.MarkedBy,
        ta.MarkedByUser.FullName,
        ta.MarkedAt,
        ta.Note
    );

    private sealed class TeacherStats
    {
        public int TaughtMain { get; set; }
        public int TaughtSubstitute { get; set; }
        public int Absent { get; set; }
        public int Unmarked { get; set; }
    }
}
