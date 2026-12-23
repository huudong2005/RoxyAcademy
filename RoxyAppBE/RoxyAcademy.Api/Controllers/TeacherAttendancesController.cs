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
    private static readonly HashSet<string> ValidLegacyStatuses = new(StringComparer.Ordinal)
    {
        "Present",
        "AbsentSubstitute",
        "Absent"
    };

    private static readonly HashSet<string> ValidBulkStatuses = new(StringComparer.Ordinal)
    {
        "Present",
        "Absent"
    };

    private static readonly HashSet<string> ValidRolesInSession = new(StringComparer.Ordinal)
    {
        "Main",
        "Assistant",
        "Substitute"
    };

    private string Role => User.GetRole();
    private int UserId => User.GetUserId();
    private static DateTime VnNow => DateTime.UtcNow.AddHours(7);

    private static string NormalizeDisplayStatus(string status) =>
        string.Equals(status, "AbsentSubstitute", StringComparison.Ordinal) ? "Absent" : status;

    private static int RoleOrder(string roleInSession) => roleInSession switch
    {
        "Main" => 0,
        "Assistant" => 1,
        "Substitute" => 2,
        _ => 3
    };

    /// <summary>
    /// Lấy danh sách buổi học trong 1 ngày kèm giáo viên dự kiến (Main + Assistant) và các giáo viên đã chấm (kể cả Substitute).
    /// SuperAdmin chỉ xem (canMark = false); BranchManager xem và chấm buổi thuộc chi nhánh mình (ngày &lt;= hôm nay).
    /// </summary>
    [HttpGet("daily")]
    public async Task<ActionResult<DailyTeacherAttendanceResponseDto>> GetDaily(
        [FromQuery] DateOnly? date = null,
        [FromQuery] int? branchId = null)
    {
        var todayVn = DateOnly.FromDateTime(VnNow);
        var targetDate = date ?? todayVn;

        var q = db.Schedules
            .AsNoTracking()
            .Include(s => s.Class).ThenInclude(c => c.Branch)
            .Include(s => s.Class).ThenInclude(c => c.User)
            .Include(s => s.Class).ThenInclude(c => c.AssistantTeacher)
            .Include(s => s.User)
            .Include(s => s.TeacherAttendances).ThenInclude(ta => ta.Teacher)
            .Include(s => s.TeacherAttendances).ThenInclude(ta => ta.MarkedByUser)
            .Where(s => s.StudyDate == targetDate && s.Status != "Cancelled");

        if (Role == "BranchManager")
        {
            var userBranchId = User.GetBranchId() ?? -1;
            if (branchId.HasValue && branchId.Value != userBranchId)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new
                {
                    message = "Bạn chỉ có quyền xem điểm danh giáo viên thuộc chi nhánh của mình."
                });
            }
            q = q.Where(s => s.Class.BranchId == userBranchId);
        }
        else if (branchId.HasValue)
        {
            q = q.Where(s => s.Class.BranchId == branchId.Value);
        }

        var schedules = await q
            .OrderBy(s => s.StartTime)
            .ThenBy(s => s.Class.ClassName)
            .ThenBy(s => s.Id)
            .ToListAsync();

        var canMarkDay = Role == "BranchManager" && targetDate <= todayVn;
        var sessions = schedules
            .Select(s => BuildDailySessionDto(s, todayVn))
            .ToList();

        return Ok(new DailyTeacherAttendanceResponseDto(
            targetDate,
            todayVn,
            canMarkDay,
            sessions
        ));
    }

    /// <summary>
    /// Lưu điểm danh hàng loạt giáo viên cho 1 buổi học (chính + phụ giảng + dạy thay/hỗ trợ đột xuất).
    /// CHỈ BranchManager được phép gọi cho buổi học thuộc chi nhánh mình và ngày học &lt;= hôm nay.
    /// </summary>
    [HttpPost("bulk")]
    [Authorize(Roles = "BranchManager")]
    public async Task<ActionResult<DailyTeacherAttendanceSessionDto>> SaveBulk([FromBody] BulkTeacherAttendanceRequest req)
    {
        if (req.Items == null || req.Items.Count == 0)
        {
            return BadRequest(new { message = "Danh sách giáo viên điểm danh không được để trống." });
        }

        var schedule = await db.Schedules
            .Include(s => s.Class)
            .FirstOrDefaultAsync(s => s.Id == req.ScheduleId);

        if (schedule == null)
        {
            return NotFound(new { message = "Không tìm thấy buổi học này." });
        }

        var userBranchId = User.GetBranchId() ?? -1;
        if (schedule.Class.BranchId != userBranchId)
        {
            return StatusCode(StatusCodes.Status403Forbidden, new
            {
                message = "Bạn chỉ có quyền điểm danh giáo viên cho buổi học thuộc chi nhánh của mình."
            });
        }

        if (schedule.Status == "Cancelled")
        {
            return BadRequest(new { message = "Không thể điểm danh buổi học đã bị hủy." });
        }

        var todayVn = DateOnly.FromDateTime(VnNow);
        if (schedule.StudyDate > todayVn)
        {
            return BadRequest(new { message = "Chỉ được điểm danh giáo viên cho buổi học hôm nay hoặc đã qua." });
        }

        // Validate từng item và kiểm tra trùng TeacherId
        var seenTeacherIds = new HashSet<int>();
        var normalizedItems = new List<(int TeacherId, string RoleInSession, string Status, string? Note)>();

        foreach (var item in req.Items)
        {
            if (!seenTeacherIds.Add(item.TeacherId))
            {
                return BadRequest(new { message = "Danh sách điểm danh có giáo viên bị trùng lặp trong cùng một buổi học." });
            }

            var roleInSession = item.RoleInSession?.Trim() ?? "";
            if (!ValidRolesInSession.Contains(roleInSession))
            {
                return BadRequest(new { message = "Vai trò trong buổi học không hợp lệ. Chỉ chấp nhận: Main, Assistant, Substitute." });
            }

            var status = item.Status?.Trim() ?? "";
            if (!ValidBulkStatuses.Contains(status))
            {
                return BadRequest(new { message = "Trạng thái điểm danh không hợp lệ. Chỉ chấp nhận: Present, Absent." });
            }

            var note = string.IsNullOrWhiteSpace(item.Note) ? null : item.Note.Trim();
            if (note != null && note.Length > 500)
            {
                return BadRequest(new { message = "Ghi chú không vượt quá 500 ký tự." });
            }

            normalizedItems.Add((item.TeacherId, roleInSession, status, note));
        }

        var existingRecords = await db.TeacherAttendances
            .Where(ta => ta.ScheduleId == schedule.Id)
            .ToListAsync();
        var existingByTeacher = existingRecords.ToDictionary(ta => ta.TeacherId);

        var requestedTeacherIds = normalizedItems.Select(x => x.TeacherId).ToList();
        var teachersById = await db.Users
            .AsNoTracking()
            .Where(u => requestedTeacherIds.Contains(u.Id))
            .ToDictionaryAsync(u => u.Id);

        foreach (var item in normalizedItems)
        {
            if (!teachersById.TryGetValue(item.TeacherId, out var teacher) || teacher.Role != "Teacher")
            {
                return BadRequest(new { message = $"Giáo viên (ID {item.TeacherId}) không tồn tại hoặc không có vai trò Giáo viên." });
            }

            if (teacher.BranchId != schedule.Class.BranchId)
            {
                return BadRequest(new { message = $"Giáo viên \"{teacher.FullName}\" không thuộc cùng chi nhánh với lớp học." });
            }

            var isExpectedTeacher =
                item.TeacherId == schedule.Class.TeacherId ||
                (schedule.Class.AssistantTeacherId.HasValue && item.TeacherId == schedule.Class.AssistantTeacherId.Value);
            var alreadyRecorded = existingByTeacher.ContainsKey(item.TeacherId);

            if (!isExpectedTeacher && !alreadyRecorded && !teacher.IsActive)
            {
                return BadRequest(new { message = $"Giáo viên \"{teacher.FullName}\" đang bị khóa tài khoản, không thể thêm vào buổi học." });
            }
        }

        var nowUtc = DateTime.UtcNow;

        // Upsert các dòng có trong request
        foreach (var item in normalizedItems)
        {
            if (existingByTeacher.TryGetValue(item.TeacherId, out var existing))
            {
                existing.RoleInSession = item.RoleInSession;
                existing.Status = item.Status;
                existing.SubstituteTeacherId = null;
                existing.Note = item.Note;
                existing.MarkedBy = UserId;
                existing.MarkedAt = nowUtc;
            }
            else
            {
                db.TeacherAttendances.Add(new TeacherAttendance
                {
                    ScheduleId = schedule.Id,
                    TeacherId = item.TeacherId,
                    RoleInSession = item.RoleInSession,
                    SubstituteTeacherId = null,
                    Status = item.Status,
                    Note = item.Note,
                    MarkedBy = UserId,
                    MarkedAt = nowUtc
                });
            }
        }

        // Xóa các dòng cũ không còn trong danh sách gửi lên
        var toRemove = existingRecords
            .Where(ta => !seenTeacherIds.Contains(ta.TeacherId))
            .ToList();
        if (toRemove.Count > 0)
        {
            db.TeacherAttendances.RemoveRange(toRemove);
        }

        // Đồng bộ SubstituteTeacherId trên Schedule nếu có giáo viên dạy thay có mặt
        var presentSubstitute = normalizedItems
            .FirstOrDefault(x => x.RoleInSession == "Substitute" && x.Status == "Present");
        schedule.SubstituteTeacherId = presentSubstitute.TeacherId > 0 ? presentSubstitute.TeacherId : null;

        await db.SaveChangesAsync();

        var reloaded = await db.Schedules
            .AsNoTracking()
            .Include(s => s.Class).ThenInclude(c => c.Branch)
            .Include(s => s.Class).ThenInclude(c => c.User)
            .Include(s => s.Class).ThenInclude(c => c.AssistantTeacher)
            .Include(s => s.User)
            .Include(s => s.TeacherAttendances).ThenInclude(ta => ta.Teacher)
            .Include(s => s.TeacherAttendances).ThenInclude(ta => ta.MarkedByUser)
            .FirstAsync(s => s.Id == schedule.Id);

        return Ok(BuildDailySessionDto(reloaded, todayVn));
    }

    /// <summary>
    /// Endpoint cũ chấm 1 giáo viên chính cho buổi học — giữ tương thích ngược nhưng khóa chặt chỉ BranchManager được gọi.
    /// </summary>
    [HttpPost("mark")]
    [Authorize(Roles = "BranchManager")]
    public async Task<ActionResult<TeacherAttendanceDto>> Mark([FromBody] MarkTeacherAttendanceRequest req)
    {
        if (!ValidLegacyStatuses.Contains(req.Status))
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

        var userBranchId = User.GetBranchId() ?? -1;
        if (schedule.Class.BranchId != userBranchId)
        {
            return Forbid();
        }

        var todayVn = DateOnly.FromDateTime(VnNow);
        if (schedule.StudyDate > todayVn)
        {
            return BadRequest(new { message = "Chỉ chấm công buổi học đã diễn ra hoặc trong hôm nay." });
        }

        if (!schedule.Class.TeacherId.HasValue)
        {
            return BadRequest(new { message = "Lớp học chưa có giáo viên chính. Vui lòng chấm công phụ giảng hoặc giáo viên dạy thay theo buổi." });
        }

        var mainTeacherId = schedule.Class.TeacherId.Value;

        if (req.Status == "AbsentSubstitute")
        {
            if (!req.SubstituteTeacherId.HasValue)
            {
                return BadRequest(new { message = "Vui lòng chọn giáo viên dạy thay." });
            }

            var subTeacherId = req.SubstituteTeacherId.Value;

            if (subTeacherId == mainTeacherId)
            {
                return BadRequest(new { message = "Giáo viên dạy thay phải khác giáo viên chính của lớp." });
            }

            var subTeacher = await db.Users.FirstOrDefaultAsync(u => u.Id == subTeacherId);
            if (subTeacher == null || subTeacher.Role != "Teacher")
            {
                return BadRequest(new { message = "Giáo viên dạy thay không tồn tại hoặc không có vai trò Giáo viên." });
            }

            if (!subTeacher.IsActive)
            {
                return BadRequest(new { message = "Giáo viên dạy thay đang bị khóa tài khoản." });
            }

            if (subTeacher.BranchId != schedule.Class.BranchId)
            {
                return BadRequest(new { message = "Giáo viên dạy thay phải thuộc cùng chi nhánh với lớp học." });
            }
        }

        var nowUtc = DateTime.UtcNow;
        var trimmedNote = string.IsNullOrWhiteSpace(req.Note) ? null : req.Note.Trim();
        int? finalSubstituteId = req.Status == "AbsentSubstitute" ? req.SubstituteTeacherId : null;
        var mainStatus = req.Status == "AbsentSubstitute" ? "Absent" : req.Status;

        var mainAttendance = await db.TeacherAttendances
            .FirstOrDefaultAsync(ta => ta.ScheduleId == schedule.Id && ta.TeacherId == mainTeacherId);

        if (mainAttendance == null)
        {
            mainAttendance = new TeacherAttendance
            {
                ScheduleId = schedule.Id,
                TeacherId = mainTeacherId,
                RoleInSession = "Main",
                SubstituteTeacherId = finalSubstituteId,
                Status = mainStatus,
                MarkedBy = UserId,
                MarkedAt = nowUtc,
                Note = trimmedNote
            };
            db.TeacherAttendances.Add(mainAttendance);
        }
        else
        {
            mainAttendance.RoleInSession = "Main";
            mainAttendance.SubstituteTeacherId = finalSubstituteId;
            mainAttendance.Status = mainStatus;
            mainAttendance.MarkedBy = UserId;
            mainAttendance.MarkedAt = nowUtc;
            mainAttendance.Note = trimmedNote;
        }

        if (finalSubstituteId.HasValue)
        {
            var subAttendance = await db.TeacherAttendances
                .FirstOrDefaultAsync(ta => ta.ScheduleId == schedule.Id && ta.TeacherId == finalSubstituteId.Value);

            if (subAttendance == null)
            {
                db.TeacherAttendances.Add(new TeacherAttendance
                {
                    ScheduleId = schedule.Id,
                    TeacherId = finalSubstituteId.Value,
                    RoleInSession = "Substitute",
                    SubstituteTeacherId = null,
                    Status = "Present",
                    MarkedBy = UserId,
                    MarkedAt = nowUtc,
                    Note = trimmedNote
                });
            }
            else
            {
                subAttendance.RoleInSession = "Substitute";
                subAttendance.Status = "Present";
                subAttendance.MarkedBy = UserId;
                subAttendance.MarkedAt = nowUtc;
                subAttendance.Note = trimmedNote;
            }
        }

        schedule.SubstituteTeacherId = finalSubstituteId;

        await db.SaveChangesAsync();

        var saved = await db.TeacherAttendances
            .AsNoTracking()
            .Include(ta => ta.Teacher)
            .Include(ta => ta.SubstituteTeacher)
            .Include(ta => ta.MarkedByUser)
            .FirstAsync(ta => ta.Id == mainAttendance.Id);

        return Ok(MapToDto(saved));
    }

    [HttpGet("schedule/{scheduleId:int}")]
    public async Task<ActionResult<IEnumerable<TeacherAttendanceDto>>> GetBySchedule(int scheduleId)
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

        var attendances = await db.TeacherAttendances
            .AsNoTracking()
            .Include(ta => ta.Teacher)
            .Include(ta => ta.SubstituteTeacher)
            .Include(ta => ta.MarkedByUser)
            .Where(ta => ta.ScheduleId == scheduleId)
            .ToListAsync();

        var ordered = attendances
            .OrderBy(ta => RoleOrder(ta.RoleInSession))
            .ThenBy(ta => ta.Teacher.FullName)
            .Select(MapToDto)
            .ToList();

        return Ok(ordered);
    }

    [HttpGet("summary")]
    public async Task<ActionResult<IEnumerable<TeacherAttendanceSummaryDto>>> GetSummary(
        [FromQuery] int? year = null,
        [FromQuery] int? month = null,
        [FromQuery] int? branchId = null)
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
            .Where(s => s.StudyDate >= startDate && s.StudyDate <= endDate && s.Status != "Cancelled");

        if (Role == "BranchManager")
        {
            if (branchId.HasValue && branchId.Value != userBranchId)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new
                {
                    message = "Bạn chỉ có quyền xem tổng hợp chấm công thuộc chi nhánh của mình."
                });
            }
            schedulesQuery = schedulesQuery.Where(s => s.Class.BranchId == userBranchId);
        }
        else if (branchId.HasValue)
        {
            schedulesQuery = schedulesQuery.Where(s => s.Class.BranchId == branchId.Value);
        }

        var schedules = await schedulesQuery
            .Select(s => new
            {
                MainTeacherId = s.Class.TeacherId,
                AssistantTeacherId = s.Class.AssistantTeacherId,
                Attendances = s.TeacherAttendances.Select(ta => new
                {
                    ta.TeacherId,
                    ta.SubstituteTeacherId,
                    ta.Status,
                    ta.RoleInSession
                }).ToList()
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
            var recordedIds = new HashSet<int>();

            foreach (var ta in s.Attendances)
            {
                recordedIds.Add(ta.TeacherId);
                var st = GetOrCreate(ta.TeacherId);

                if (ta.Status == "Present")
                {
                    st.TotalPresent++;
                    if (ta.RoleInSession == "Assistant")
                    {
                        st.AssistantSessions++;
                    }
                    else if (ta.RoleInSession == "Substitute")
                    {
                        st.SubstituteSessions++;
                    }
                    else
                    {
                        st.MainSessions++;
                    }
                }
                else
                {
                    st.Absent++;
                }

                // Fallback an toàn nếu còn dữ liệu cũ AbsentSubstitute chưa tách dòng cho SubstituteTeacherId
                if (ta.Status == "AbsentSubstitute" &&
                    ta.SubstituteTeacherId.HasValue &&
                    ta.SubstituteTeacherId.Value != ta.TeacherId &&
                    !s.Attendances.Any(x => x.TeacherId == ta.SubstituteTeacherId.Value))
                {
                    recordedIds.Add(ta.SubstituteTeacherId.Value);
                    var subSt = GetOrCreate(ta.SubstituteTeacherId.Value);
                    subSt.SubstituteSessions++;
                    subSt.TotalPresent++;
                }
            }

            if (s.MainTeacherId.HasValue && !recordedIds.Contains(s.MainTeacherId.Value))
            {
                GetOrCreate(s.MainTeacherId.Value).Unmarked++;
            }

            if (s.AssistantTeacherId.HasValue && !recordedIds.Contains(s.AssistantTeacherId.Value))
            {
                GetOrCreate(s.AssistantTeacherId.Value).Unmarked++;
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
        else if (branchId.HasValue)
        {
            teachersQuery = teachersQuery.Where(u => u.BranchId == branchId.Value);
        }

        var teachers = await teachersQuery.ToListAsync();

        var result = teachers
            .Select(t =>
            {
                var st = statsByTeacher[t.Id];
                var totalScheduled = st.TotalPresent + st.Absent + st.Unmarked;
                return new TeacherAttendanceSummaryDto(
                    t.Id,
                    t.FullName,
                    t.BranchId,
                    t.Branch?.BranchName ?? "",
                    st.MainSessions,
                    st.AssistantSessions,
                    st.SubstituteSessions,
                    st.TotalPresent,
                    st.Absent,
                    st.Unmarked,
                    totalScheduled,
                    st.MainSessions,
                    st.SubstituteSessions
                );
            })
            .Where(dto => dto.TotalScheduled > 0)
            .OrderBy(dto => dto.TeacherName)
            .ToList();

        return Ok(result);
    }

    /// <summary>
    /// Xem chi tiết từng buổi dạy/vắng/chưa chấm theo vai trò (Main / Assistant / Substitute) của 1 giáo viên trong tháng.
    /// </summary>
    [HttpGet("teacher/{teacherId:int}")]
    public async Task<ActionResult<TeacherAttendanceDetailResponseDto>> GetTeacherDetail(
        int teacherId,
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

        var teacher = await db.Users
            .AsNoTracking()
            .Include(u => u.Branch)
            .FirstOrDefaultAsync(u => u.Id == teacherId && u.Role == "Teacher");

        if (teacher == null)
        {
            return NotFound(new { message = "Không tìm thấy giáo viên này." });
        }

        if (Role == "BranchManager")
        {
            var userBranchId = User.GetBranchId() ?? -1;
            if (teacher.BranchId != userBranchId)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new
                {
                    message = "Bạn chỉ có quyền xem chi tiết chấm công giáo viên thuộc chi nhánh của mình."
                });
            }
        }

        var startDate = new DateOnly(targetYear, targetMonth, 1);
        var endDate = startDate.AddMonths(1).AddDays(-1);

        var schedules = await db.Schedules
            .AsNoTracking()
            .Include(s => s.Class)
            .Include(s => s.TeacherAttendances).ThenInclude(ta => ta.MarkedByUser)
            .Where(s =>
                s.StudyDate >= startDate &&
                s.StudyDate <= endDate &&
                s.Status != "Cancelled" &&
                (s.Class.TeacherId == teacherId ||
                 s.Class.AssistantTeacherId == teacherId ||
                 s.TeacherAttendances.Any(ta => ta.TeacherId == teacherId)))
            .OrderBy(s => s.StudyDate)
            .ThenBy(s => s.StartTime)
            .ToListAsync();

        int mainSessions = 0;
        int assistantSessions = 0;
        int substituteSessions = 0;
        int totalPresent = 0;
        int absent = 0;
        int unmarked = 0;

        var sessionDtos = new List<TeacherAttendanceSessionDetailDto>();

        foreach (var s in schedules)
        {
            var rec = s.TeacherAttendances.FirstOrDefault(ta => ta.TeacherId == teacherId);
            string roleInSession;
            string? status = null;
            string? note = null;
            string? markedByName = null;
            DateTime? markedAt = null;

            if (rec != null)
            {
                roleInSession = rec.RoleInSession;
                status = NormalizeDisplayStatus(rec.Status);
                note = rec.Note;
                markedByName = rec.MarkedByUser?.FullName;
                markedAt = DateTime.SpecifyKind(rec.MarkedAt, DateTimeKind.Utc);

                if (status == "Present")
                {
                    totalPresent++;
                    if (roleInSession == "Assistant") assistantSessions++;
                    else if (roleInSession == "Substitute") substituteSessions++;
                    else mainSessions++;
                }
                else
                {
                    absent++;
                }
            }
            else
            {
                roleInSession = s.Class.TeacherId == teacherId
                    ? "Main"
                    : (s.Class.AssistantTeacherId == teacherId ? "Assistant" : "Substitute");
                unmarked++;
            }

            sessionDtos.Add(new TeacherAttendanceSessionDetailDto(
                s.Id,
                s.ClassId,
                s.Class.ClassName,
                s.Room,
                s.StudyDate,
                s.StartTime,
                s.EndTime,
                roleInSession,
                status,
                note,
                markedByName,
                markedAt
            ));
        }

        return Ok(new TeacherAttendanceDetailResponseDto(
            teacher.Id,
            teacher.FullName,
            teacher.BranchId,
            teacher.Branch?.BranchName ?? "",
            targetYear,
            targetMonth,
            mainSessions,
            assistantSessions,
            substituteSessions,
            totalPresent,
            absent,
            unmarked,
            totalPresent + absent + unmarked,
            sessionDtos
        ));
    }

    private DailyTeacherAttendanceSessionDto BuildDailySessionDto(Schedule s, DateOnly todayVn)
    {
        var attByTeacher = s.TeacherAttendances.ToDictionary(ta => ta.TeacherId);
        var items = new List<DailyTeacherAttendanceItemDto>();
        var addedIds = new HashSet<int>();

        void AddExpected(int teacherId, string teacherName, string defaultRole)
        {
            if (!addedIds.Add(teacherId)) return;

            if (attByTeacher.TryGetValue(teacherId, out var rec))
            {
                items.Add(new DailyTeacherAttendanceItemDto(
                    teacherId,
                    rec.Teacher?.FullName ?? teacherName,
                    rec.RoleInSession,
                    NormalizeDisplayStatus(rec.Status),
                    rec.Note,
                    IsExpected: true,
                    rec.MarkedBy,
                    rec.MarkedByUser?.FullName,
                    DateTime.SpecifyKind(rec.MarkedAt, DateTimeKind.Utc)
                ));
            }
            else
            {
                items.Add(new DailyTeacherAttendanceItemDto(
                    teacherId,
                    teacherName,
                    defaultRole,
                    Status: null,
                    Note: null,
                    IsExpected: true,
                    MarkedBy: null,
                    MarkedByName: null,
                    MarkedAt: null
                ));
            }
        }

        // 1. Giáo viên chính của lớp (nếu đã phân công)
        if (s.Class.TeacherId.HasValue)
        {
            AddExpected(s.Class.TeacherId.Value, s.Class.User?.FullName ?? "", "Main");
        }

        // 2. Phụ giảng của lớp (nếu có)
        if (s.Class.AssistantTeacherId.HasValue)
        {
            AddExpected(
                s.Class.AssistantTeacherId.Value,
                s.Class.AssistantTeacher?.FullName ?? "",
                "Assistant");
        }

        // 3. Giáo viên dạy thay đã gán sẵn trên buổi học (nếu có)
        if (s.SubstituteTeacherId.HasValue)
        {
            AddExpected(
                s.SubstituteTeacherId.Value,
                s.User?.FullName ?? "",
                "Substitute");
        }

        // 4. Các giáo viên khác đã được chấm trong buổi (dạy thay / hỗ trợ đột xuất)
        foreach (var rec in s.TeacherAttendances
            .Where(ta => !addedIds.Contains(ta.TeacherId))
            .OrderBy(ta => RoleOrder(ta.RoleInSession))
            .ThenBy(ta => ta.Teacher?.FullName))
        {
            addedIds.Add(rec.TeacherId);
            items.Add(new DailyTeacherAttendanceItemDto(
                rec.TeacherId,
                rec.Teacher?.FullName ?? "",
                rec.RoleInSession,
                NormalizeDisplayStatus(rec.Status),
                rec.Note,
                IsExpected: false,
                rec.MarkedBy,
                rec.MarkedByUser?.FullName,
                DateTime.SpecifyKind(rec.MarkedAt, DateTimeKind.Utc)
            ));
        }

        var latestMark = s.TeacherAttendances
            .OrderByDescending(ta => ta.MarkedAt)
            .FirstOrDefault();

        return new DailyTeacherAttendanceSessionDto(
            s.Id,
            s.ClassId,
            s.Class.ClassName,
            s.Class.BranchId,
            s.Class.Branch?.BranchName ?? "",
            s.Room,
            s.StudyDate,
            s.StartTime,
            s.EndTime,
            s.Status,
            IsMarked: s.TeacherAttendances.Count > 0,
            CanMark: Role == "BranchManager" && s.StudyDate <= todayVn,
            MarkedByName: latestMark?.MarkedByUser?.FullName,
            MarkedAt: latestMark != null ? DateTime.SpecifyKind(latestMark.MarkedAt, DateTimeKind.Utc) : null,
            Teachers: items
        );
    }

    private static TeacherAttendanceDto MapToDto(TeacherAttendance ta) => new(
        ta.Id,
        ta.ScheduleId,
        ta.TeacherId,
        ta.Teacher.FullName,
        ta.RoleInSession,
        ta.SubstituteTeacherId,
        ta.SubstituteTeacher?.FullName,
        NormalizeDisplayStatus(ta.Status),
        ta.MarkedBy,
        ta.MarkedByUser.FullName,
        DateTime.SpecifyKind(ta.MarkedAt, DateTimeKind.Utc),
        ta.Note
    );

    private sealed class TeacherStats
    {
        public int MainSessions { get; set; }
        public int AssistantSessions { get; set; }
        public int SubstituteSessions { get; set; }
        public int TotalPresent { get; set; }
        public int Absent { get; set; }
        public int Unmarked { get; set; }
    }
}
