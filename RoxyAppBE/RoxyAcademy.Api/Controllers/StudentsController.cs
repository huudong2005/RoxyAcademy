using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using RoxyAcademy.Api.Data;
using RoxyAcademy.Api.Dtos;
using RoxyAcademy.Api.Extensions;
using RoxyAcademy.Api.Services;
using AppUser = RoxyAcademy.Api.Models.User;
using AppStudent = RoxyAcademy.Api.Models.Student;

namespace RoxyAcademy.Api.Controllers;

[Route("api/[controller]")]
[ApiController]
[Authorize]
public class StudentsController(RoxyDbContext db, IPasswordHasher<AppUser> hasher) : ControllerBase
{
    private string Role => User.GetRole();
    private bool IsStaff => Role is "SuperAdmin" or "BranchManager";
    private bool CanSeeNote => Role is "SuperAdmin" or "BranchManager" or "Teacher";

    private static string? Clean(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();

    private static string? ValidateDob(DateOnly? dob, bool checkMinAge = false, bool checkMaxAge = false)
    {
        if (dob == null) return null;
        var today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));
        if (dob > today) return "Ngày sinh không được ở tương lai.";
        if (dob.Value.Year < 1990) return "Ngày sinh không hợp lệ.";
        if (checkMinAge || checkMaxAge)
        {
            var age = today.Year - dob.Value.Year;
            if (dob.Value > today.AddYears(-age)) age--;
            if (checkMinAge && age < 5) return "Trung tâm chỉ nhận học viên từ 5 tuổi.";
            if (checkMaxAge && age > 17) return "Trung tâm chỉ nhận học viên đến 17 tuổi.";
        }
        return null;
    }

    private IQueryable<AppStudent> VisibleStudents()
    {
        var q = db.Students.AsQueryable();
        var userId = User.GetUserId();

        switch (Role)
        {
            case "SuperAdmin":
                return q;
            case "BranchManager":
                {
                    var branchId = User.GetBranchId() ?? -1;
                    return q.Where(s => s.BranchId == branchId);
                }
            case "Teacher":
                {
                    var branchId = User.GetBranchId() ?? -1;
                    return q.Where(s => s.BranchId == branchId && db.StudentClasses.Any(sc =>
                        sc.StudentId == s.Id && sc.Status == "Active" &&
                        db.Classes.Any(c => c.Id == sc.ClassId && c.BranchId == branchId &&
                            (c.TeacherId == userId || c.AssistantTeacherId == userId))));
                }
            case "Parent":
                return q.Where(s => s.ParentId == userId);
            case "Student":
                return q.Where(s => s.UserId == userId);
            default:
                return q.Where(_ => false);
        }
    }

    private IQueryable<StudentDto> ProjectToDto(IQueryable<AppStudent> q) =>
        q.Select(s => new StudentDto(
            s.Id, s.FullName, s.Dob, s.Gender, // Đã sửa thành s.Dob
            s.ParentId,
            db.Users.Where(u => u.Id == s.ParentId).Select(u => u.FullName).FirstOrDefault(),
            db.Users.Where(u => u.Id == s.ParentId).Select(u => u.PhoneNumber).FirstOrDefault(),
            s.UserId,
            s.BranchId,
            db.Branches.Where(b => b.Id == s.BranchId).Select(b => b.BranchName).FirstOrDefault(),
            s.School, s.Grade, s.Note, s.AvatarUrl, s.Status, s.CreatedAt,
            s.TrialStartDate, s.OfficialStartDate, s.ReservedDate, s.DroppedDate));

    private StudentDto Mask(StudentDto d) => CanSeeNote ? d : d with { Note = null };

    private async Task<(int? ParentId, string? Error)> ResolveParentAsync(int? requested)
    {
        if (Role == "Parent") return (User.GetUserId(), null);
        if (requested == null) return (null, "Vui lòng chọn phụ huynh.");

        var parents = db.Users.Where(u => u.Id == requested && u.Role == "Parent" && u.IsActive);
        if (Role == "BranchManager")
        {
            var b = User.GetBranchId() ?? -1;
            parents = parents.Where(u => u.BranchId == null || u.BranchId == b ||
                db.Students.Any(s => s.ParentId == u.Id && s.BranchId == b));
        }

        return await parents.AnyAsync()
            ? (requested, null)
            : (null, "Không tìm thấy phụ huynh hợp lệ.");
    }

    private async Task<(int? BranchId, string? Error)> ResolveBranchAsync(int? requested)
    {
        var branchId = Role == "BranchManager" ? User.GetBranchId() : requested;
        if (branchId == null) return (null, "Vui lòng chọn cơ sở.");

        if (!await db.Branches.AnyAsync(b => b.Id == branchId && b.IsActive))
            return (null, "Cơ sở không tồn tại hoặc đã ngừng hoạt động.");

        return (branchId, null);
    }

    private async Task ApplyStatusAsync(
        AppStudent student,
        string newStatus,
        DateOnly? trialStartDate = null,
        DateOnly? officialStartDate = null,
        DateOnly? reservedDate = null,
        DateOnly? droppedDate = null)
    {
        var todayVn = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));
        var previousStatus = student.Status;

        if (newStatus == "Dropped")
        {
            await db.StudentClasses
                .Where(sc => sc.StudentId == student.Id && (sc.Status == "Active" || sc.Status == "Pending"))
                .ExecuteUpdateAsync(set => set.SetProperty(sc => sc.Status, "Dropped"));

            student.DroppedDate = droppedDate ?? todayVn;
        }
        else if (newStatus == "Reserved")
        {
            // Bảo lưu: giữ nguyên bản ghi lớp StudentClasses, chỉ ghi mốc ngày bảo lưu
            student.ReservedDate = reservedDate ?? todayVn;
        }
        else if (newStatus == "Trial")
        {
            student.TrialStartDate = trialStartDate ?? student.TrialStartDate ?? todayVn;
        }
        else if (newStatus == "Active")
        {
            if (officialStartDate.HasValue)
            {
                student.OfficialStartDate = officialStartDate.Value;
            }
            else if (previousStatus == "Trial" || !student.OfficialStartDate.HasValue)
            {
                student.OfficialStartDate = todayVn;
            }
        }

        if (student.UserId != null)
        {
            var accountActive = newStatus != "Dropped";
            await db.Users
                .Where(u => u.Id == student.UserId)
                .ExecuteUpdateAsync(set => set
                    .SetProperty(u => u.IsActive, accountActive)
                    .SetProperty(u => u.UpdatedAt, (DateTime?)DateTime.UtcNow));
        }

        student.Status = newStatus;
    }

    [HttpGet]
    public async Task<ActionResult<PagedResult<StudentDto>>> GetStudents([FromQuery] StudentQuery query)
    {
        var rawBlock = !string.IsNullOrWhiteSpace(query.BlockCode) ? query.BlockCode : query.Block;
        if (!BlockCatalog.TryParseFilter(rawBlock, out var filterCode, out var isUnassigned, out var filterError))
            return BadRequest(new { message = filterError });

        string? normalizedShift = null;
        if (!string.IsNullOrWhiteSpace(query.ShiftCode))
        {
            if (!ScheduleShifts.TryNormalizeShift(query.ShiftCode, out normalizedShift, out var shiftError))
                return BadRequest(new { message = shiftError });
        }

        string? normalizedMissingField = null;
        if (!string.IsNullOrWhiteSpace(query.MissingField))
        {
            normalizedMissingField = query.MissingField.Trim().ToLowerInvariant() switch
            {
                "parentphone" => "parentPhone",
                "dateofbirth" => "dateOfBirth",
                "registrationdate" => "registrationDate",
                "any" => "any",
                _ => null
            };
            if (normalizedMissingField == null)
                return BadRequest(new { message = "Tham số missingField chỉ nhận parentPhone, dateOfBirth, registrationDate hoặc any." });
        }

        string? normalizedTuitionStatus = null;
        if (!string.IsNullOrWhiteSpace(query.TuitionStatus))
        {
            if (Role == "Teacher")
                return Forbid();

            normalizedTuitionStatus = query.TuitionStatus.Trim().ToLowerInvariant() switch
            {
                "paid" => "paid",
                "unpaid" => "unpaid",
                _ => null
            };
            if (normalizedTuitionStatus == null)
                return BadRequest(new { message = "Tham số tuitionStatus chỉ nhận paid hoặc unpaid." });
        }

        string? normalizedMovementType = null;
        if (!string.IsNullOrWhiteSpace(query.MovementType))
        {
            normalizedMovementType = query.MovementType.Trim().ToLowerInvariant() switch
            {
                "newregistration" => "newRegistration",
                "newtrial" => "newTrial",
                "convertedtoofficial" => "convertedToOfficial",
                "reserved" => "reserved",
                "dropped" => "dropped",
                "endofmonthactive" => "endOfMonthActive",
                _ => null
            };
            if (normalizedMovementType == null)
                return BadRequest(new { message = "Tham số movementType không hợp lệ." });
        }

        DateOnly? monthStart = null;
        if (!string.IsNullOrWhiteSpace(query.Month))
        {
            if (!DateOnly.TryParseExact(
                    query.Month.Trim() + "-01",
                    "yyyy-MM-dd",
                    System.Globalization.CultureInfo.InvariantCulture,
                    System.Globalization.DateTimeStyles.None,
                    out var parsedMonthStart))
            {
                return BadRequest(new { message = "Tham số month phải có định dạng YYYY-MM (VD: 2026-12)." });
            }
            monthStart = parsedMonthStart;
        }
        else if (normalizedTuitionStatus != null || normalizedMovementType != null)
        {
            var vnNow = DateTime.UtcNow.AddHours(7);
            monthStart = new DateOnly(vnNow.Year, vnNow.Month, 1);
        }

        var q = VisibleStudents();

        if (query.BranchId.HasValue && Role != "Teacher" && Role != "BranchManager") q = q.Where(s => s.BranchId == query.BranchId);
        if (query.ParentId.HasValue) q = q.Where(s => s.ParentId == query.ParentId);
        if (!string.IsNullOrWhiteSpace(query.Status))
        {
            var statusFilter = query.Status.Trim();
            q = q.Where(s => s.Status == statusFilter);
        }
        if (query.ClassId.HasValue)
            q = q.Where(s => db.StudentClasses.Any(sc =>
                sc.StudentId == s.Id && sc.ClassId == query.ClassId && sc.Status == "Active"));

        if (monthStart.HasValue)
        {
            var monthEnd = monthStart.Value.AddMonths(1).AddDays(-1);
            var monthStartUtc = EnrollmentDateHelper.GetVnDateStartUtc(monthStart.Value);
            var monthEndCutoffUtc = EnrollmentDateHelper.GetEnrollmentCutoffUtc(monthEnd);

            if (isUnassigned)
            {
                q = q.Where(s => (s.Status == "Active" || s.Status == "Trial") && db.StudentClasses.Any(sc =>
                    sc.StudentId == s.Id && sc.Status == "Active" && sc.RegisteredAt < monthEndCutoffUtc &&
                    db.Classes.Any(c => c.Id == sc.ClassId
                        && c.Status != "Cancelled"
                        && (c.StartDate == null || c.StartDate <= monthEnd)
                        && (c.EndDate == null || c.EndDate >= monthStart.Value)
                        && (c.BlockCode == null || c.BlockCode == ""))));
            }
            else if (filterCode != null)
            {
                q = q.Where(s => (s.Status == "Active" || s.Status == "Trial") && db.StudentClasses.Any(sc =>
                    sc.StudentId == s.Id && sc.Status == "Active" && sc.RegisteredAt < monthEndCutoffUtc &&
                    db.Classes.Any(c => c.Id == sc.ClassId
                        && c.Status != "Cancelled"
                        && (c.StartDate == null || c.StartDate <= monthEnd)
                        && (c.EndDate == null || c.EndDate >= monthStart.Value)
                        && c.BlockCode == filterCode)));
            }

            if (query.TeacherId.HasValue)
            {
                var teacherId = query.TeacherId.Value;
                q = q.Where(s => (s.Status == "Active" || s.Status == "Trial") && db.StudentClasses.Any(sc =>
                    sc.StudentId == s.Id && sc.Status == "Active" && sc.RegisteredAt < monthEndCutoffUtc &&
                    db.Classes.Any(c => c.Id == sc.ClassId
                        && c.Status != "Cancelled"
                        && (c.StartDate == null || c.StartDate <= monthEnd)
                        && (c.EndDate == null || c.EndDate >= monthStart.Value)
                        && c.TeacherId == teacherId)));
            }

            if (normalizedShift != null)
            {
                q = q.Where(s => (s.Status == "Active" || s.Status == "Trial") && db.StudentClasses.Any(sc =>
                    sc.StudentId == s.Id && sc.Status == "Active" && sc.RegisteredAt < monthEndCutoffUtc &&
                    db.Classes.Any(c => c.Id == sc.ClassId
                        && c.Status != "Cancelled"
                        && (c.StartDate == null || c.StartDate <= monthEnd)
                        && (c.EndDate == null || c.EndDate >= monthStart.Value)
                        && (c.ScheduleShift == normalizedShift || c.WeekendShift == normalizedShift))));
            }

            if (normalizedTuitionStatus != null)
            {
                var targetMonth = monthStart.Value.Month;
                var targetYear = monthStart.Value.Year;
                var branchFilter = Role == "BranchManager" ? (User.GetBranchId() ?? -1) : query.BranchId;

                if (normalizedTuitionStatus == "unpaid")
                {
                    q = q.Where(s => db.Tuitions.Any(t =>
                        t.StudentId == s.Id
                        && !t.IsCancelled
                        && (!branchFilter.HasValue || t.BranchId == branchFilter.Value)
                        && t.DueDate.Month == targetMonth
                        && t.DueDate.Year == targetYear
                        && (t.Payments.Where(p => p.Status == "Confirmed").Sum(p => (decimal?)p.Amount) ?? 0m) < (t.Amount - t.Discount)));
                }
                else
                {
                    q = q.Where(s =>
                        db.Tuitions.Any(t =>
                            t.StudentId == s.Id
                            && !t.IsCancelled
                            && (!branchFilter.HasValue || t.BranchId == branchFilter.Value)
                            && t.DueDate.Month == targetMonth
                            && t.DueDate.Year == targetYear)
                        && !db.Tuitions.Any(t =>
                            t.StudentId == s.Id
                            && !t.IsCancelled
                            && (!branchFilter.HasValue || t.BranchId == branchFilter.Value)
                            && t.DueDate.Month == targetMonth
                            && t.DueDate.Year == targetYear
                            && (t.Payments.Where(p => p.Status == "Confirmed").Sum(p => (decimal?)p.Amount) ?? 0m) < (t.Amount - t.Discount)));
                }
            }

            if (normalizedMovementType != null)
            {
                q = normalizedMovementType switch
                {
                    "newRegistration" => q.Where(s => s.CreatedAt >= monthStartUtc && s.CreatedAt < monthEndCutoffUtc),
                    "newTrial" => q.Where(s => s.TrialStartDate != null && s.TrialStartDate >= monthStart.Value && s.TrialStartDate <= monthEnd),
                    "convertedToOfficial" => q.Where(s => s.TrialStartDate != null && s.OfficialStartDate != null && s.OfficialStartDate >= monthStart.Value && s.OfficialStartDate <= monthEnd),
                    "reserved" => q.Where(s => s.ReservedDate != null && s.ReservedDate >= monthStart.Value && s.ReservedDate <= monthEnd),
                    "dropped" => q.Where(s => s.DroppedDate != null && s.DroppedDate >= monthStart.Value && s.DroppedDate <= monthEnd),
                    "endOfMonthActive" => q.Where(s =>
                        s.CreatedAt < monthEndCutoffUtc &&
                        s.Status != "NotEnrolled" &&
                        (s.DroppedDate == null || s.DroppedDate > monthEnd) &&
                        (s.ReservedDate == null || s.ReservedDate > monthEnd)),
                    _ => q
                };
            }
        }
        else
        {
            if (isUnassigned)
            {
                q = q.Where(s => db.StudentClasses.Any(sc =>
                    sc.StudentId == s.Id && sc.Status == "Active" &&
                    db.Classes.Any(c => c.Id == sc.ClassId
                        && c.Status != "Completed" && c.Status != "Cancelled" && c.Status != "Finished"
                        && (c.BlockCode == null || c.BlockCode == ""))));
            }
            else if (filterCode != null)
            {
                q = q.Where(s => db.StudentClasses.Any(sc =>
                    sc.StudentId == s.Id && sc.Status == "Active" &&
                    db.Classes.Any(c => c.Id == sc.ClassId
                        && c.Status != "Completed" && c.Status != "Cancelled" && c.Status != "Finished"
                        && c.BlockCode == filterCode)));
            }

            if (query.TeacherId.HasValue)
            {
                var teacherId = query.TeacherId.Value;
                q = q.Where(s => db.StudentClasses.Any(sc =>
                    sc.StudentId == s.Id && sc.Status == "Active" &&
                    db.Classes.Any(c => c.Id == sc.ClassId
                        && c.Status != "Completed" && c.Status != "Cancelled" && c.Status != "Finished"
                        && c.TeacherId == teacherId)));
            }

            if (normalizedShift != null)
            {
                q = q.Where(s => db.StudentClasses.Any(sc =>
                    sc.StudentId == s.Id && sc.Status == "Active" &&
                    db.Classes.Any(c => c.Id == sc.ClassId
                        && c.Status != "Completed" && c.Status != "Cancelled" && c.Status != "Finished"
                        && (c.ScheduleShift == normalizedShift || c.WeekendShift == normalizedShift))));
            }
        }

        if (normalizedMissingField != null)
        {
            q = q.Where(s => s.Status != "Dropped");
            q = normalizedMissingField switch
            {
                "parentPhone" => q.Where(s => db.Users.Any(u => u.Id == s.ParentId && (u.PhoneNumber == null || u.PhoneNumber.Trim() == ""))
                    || !db.Users.Any(u => u.Id == s.ParentId)),
                "dateOfBirth" => q.Where(s => s.Dob == null),
                "registrationDate" => q.Where(s => s.OfficialStartDate == null && s.TrialStartDate == null),
                "any" => q.Where(s =>
                    s.Dob == null ||
                    (s.OfficialStartDate == null && s.TrialStartDate == null) ||
                    db.Users.Any(u => u.Id == s.ParentId && (u.PhoneNumber == null || u.PhoneNumber.Trim() == "")) ||
                    !db.Users.Any(u => u.Id == s.ParentId)),
                _ => q
            };
        }

        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var kw = query.Search.Trim();
            q = q.Where(s => s.FullName.Contains(kw));
        }

        var total = await q.CountAsync();
        var items = await ProjectToDto(
                q.OrderBy(s => s.FullName).ThenBy(s => s.Id)
                 .Skip((query.Page - 1) * query.PageSize)
                 .Take(query.PageSize))
            .ToListAsync();

        var classesByStudent = await LoadActiveClassesByStudentAsync(items.Select(x => x.Id).ToList());

        var result = items
            .Select(item =>
            {
                var activeClasses = classesByStudent.GetValueOrDefault(item.Id) ?? [];
                var blockCodes = activeClasses
                    .Where(ac => !string.IsNullOrWhiteSpace(ac.BlockCode))
                    .Select(ac => ac.BlockCode!)
                    .Distinct(StringComparer.OrdinalIgnoreCase)
                    .OrderBy(x => x)
                    .ToList();

                return Mask(item) with
                {
                    ActiveClasses = activeClasses,
                    BlockCodes = blockCodes
                };
            })
            .ToList();

        return Ok(new PagedResult<StudentDto>(result, total, query.Page, query.PageSize));
    }

    private async Task<Dictionary<int, IReadOnlyList<StudentActiveClassDto>>> LoadActiveClassesByStudentAsync(
        IReadOnlyCollection<int> studentIds)
    {
        if (studentIds.Count == 0)
            return new();

        var isParent = Role == "Parent";
        var activeClasses = await (
            from sc in db.StudentClasses
            join c in db.Classes on sc.ClassId equals c.Id
            join course in db.Courses on c.CourseId equals course.Id
            join branch in db.Branches on c.BranchId equals branch.Id
            where studentIds.Contains(sc.StudentId)
                  && sc.Status == "Active"
                  && c.Status != "Completed"
                  && c.Status != "Cancelled"
                  && c.Status != "Finished"
            orderby c.ClassName
            select new
            {
                sc.StudentId,
                c.Id,
                c.ClassName,
                course.CourseName,
                TeacherName = db.Users.Where(u => u.Id == c.TeacherId).Select(u => u.FullName).FirstOrDefault(),
                branch.BranchName,
                c.BlockCode
            }
        ).ToListAsync();

        var blockNames = await BlockCatalog.GetNameMapAsync(db);

        return activeClasses
            .GroupBy(x => x.StudentId)
            .ToDictionary(
                g => g.Key,
                g => (IReadOnlyList<StudentActiveClassDto>)g
                    .GroupBy(x => x.Id)
                    .Select(cg => cg.First())
                    .Select(x => new StudentActiveClassDto(
                        x.Id,
                        x.ClassName,
                        x.CourseName,
                        x.TeacherName ?? (isParent ? "Đang sắp xếp" : null),
                        x.BranchName,
                        x.BlockCode,
                        BlockCatalog.GetName(x.BlockCode, blockNames)
                    ))
                    .ToList()
            );
    }

    [HttpGet("{id}")]
    public async Task<ActionResult<StudentDto>> GetStudent(int id)
    {
        var dto = await ProjectToDto(VisibleStudents().Where(s => s.Id == id)).FirstOrDefaultAsync();
        if (dto == null) return NotFound(new { message = "Không tìm thấy học viên này." });
        var classesByStudent = await LoadActiveClassesByStudentAsync([id]);
        var activeClasses = classesByStudent.GetValueOrDefault(id) ?? [];
        var blockCodes = activeClasses
            .Where(ac => !string.IsNullOrWhiteSpace(ac.BlockCode))
            .Select(ac => ac.BlockCode!)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .OrderBy(x => x)
            .ToList();

        return Ok(Mask(dto) with
        {
            ActiveClasses = activeClasses,
            BlockCodes = blockCodes
        });
    }

    [HttpGet("{id:int}/classes")]
    public async Task<ActionResult<List<StudentEnrolledClassDto>>> GetStudentClasses(int id)
    {
        if (!await VisibleStudents().AnyAsync(s => s.Id == id))
            return NotFound(new { message = "Không tìm thấy học viên này." });

        var classes = await (
            from sc in db.StudentClasses
            join c in db.Classes on sc.ClassId equals c.Id
            where sc.StudentId == id && sc.Status == "Active"
            orderby c.ClassName, sc.RegisteredAt, sc.Id
            select new StudentEnrolledClassDto(
                c.Id,
                c.ClassName,
                db.Branches.Where(b => b.Id == c.BranchId).Select(b => b.BranchName).FirstOrDefault(),
                db.Users.Where(u => u.Id == c.TeacherId).Select(u => u.FullName).FirstOrDefault(),
                c.StartDate,
                c.EndDate,
                sc.RegisteredAt
            )
        ).ToListAsync();

        var deduped = classes
            .GroupBy(c => c.ClassId)
            .Select(g => g.First())
            .ToList();

        return Ok(deduped);
    }

    [HttpPost]
    [Authorize(Roles = "SuperAdmin,BranchManager,Parent")]
    public async Task<ActionResult<StudentDto>> CreateStudent(CreateStudentRequest req)
    {
        var dobError = ValidateDob(req.DOB, checkMinAge: true, checkMaxAge: true);
        if (dobError != null) return BadRequest(new { message = dobError });

        var (parentId, parentError) = await ResolveParentAsync(req.ParentId);
        if (parentError != null) return BadRequest(new { message = parentError });

        var (branchId, branchError) = await ResolveBranchAsync(req.BranchId);
        if (branchError != null) return BadRequest(new { message = branchError });

        var name = req.FullName.Trim();
        if (await db.Students.AnyAsync(s =>
                s.ParentId == parentId && s.FullName == name && s.Dob == req.DOB && s.Status != "Dropped")) // Đã sửa s.Dob
            return Conflict(new { message = "Phụ huynh này đã có hồ sơ học viên trùng tên và ngày sinh." });

        var todayVn = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));
        var initialStatus = IsStaff && !string.IsNullOrWhiteSpace(req.Status) ? req.Status.Trim() : "Active";

        var student = new AppStudent
        {
            FullName = name,
            Dob = req.DOB, // Đã sửa thành Dob
            Gender = req.Gender,
            ParentId = parentId!.Value,
            BranchId = branchId!.Value,
            School = Clean(req.School),
            Grade = Clean(req.Grade),
            Note = IsStaff ? Clean(req.Note) : null,
            AvatarUrl = Clean(req.AvatarUrl),
            Status = initialStatus,
            TrialStartDate = IsStaff ? (req.TrialStartDate ?? (initialStatus == "Trial" ? todayVn : null)) : null,
            OfficialStartDate = IsStaff ? (req.OfficialStartDate ?? (initialStatus == "Active" ? todayVn : null)) : null,
            ReservedDate = IsStaff ? (req.ReservedDate ?? (initialStatus == "Reserved" ? todayVn : null)) : null,
            DroppedDate = IsStaff ? (req.DroppedDate ?? (initialStatus == "Dropped" ? todayVn : null)) : null,
            CreatedAt = DateTime.UtcNow
        };

        db.Students.Add(student);
        await db.SaveChangesAsync();

        var dto = await ProjectToDto(db.Students.Where(s => s.Id == student.Id)).FirstAsync();
        return CreatedAtAction(nameof(GetStudent), new { id = student.Id }, Mask(dto));
    }

    [HttpPut("{id}")]
    [Authorize(Roles = "SuperAdmin,BranchManager,Parent")]
    public async Task<IActionResult> UpdateStudent(int id, UpdateStudentRequest req)
    {
        if (Role == "Parent")
        {
            var ownStudent = await db.Students.FirstOrDefaultAsync(s => s.Id == id);
            if (ownStudent == null) return NotFound(new { message = "Không tìm thấy học viên này." });
            if (ownStudent.ParentId != User.GetUserId())
                return StatusCode(StatusCodes.Status403Forbidden,
                    new { message = "Bạn không có quyền chỉnh sửa thông tin học viên này." });

            // Parent chỉ được phép cập nhật School, Grade, AvatarUrl; mọi trường khác đều bị bỏ qua
            ownStudent.School = Clean(req.School);
            ownStudent.Grade = Clean(req.Grade);
            ownStudent.AvatarUrl = Clean(req.AvatarUrl);
            ownStudent.UpdatedAt = DateTime.UtcNow;

            await db.SaveChangesAsync();
            return NoContent();
        }

        var student = await VisibleStudents().FirstOrDefaultAsync(s => s.Id == id);
        if (student == null) return NotFound(new { message = "Không tìm thấy học viên này." });

        if (string.IsNullOrWhiteSpace(req.FullName))
            return BadRequest(new { message = "Họ tên học viên là bắt buộc." });

        var dobChanged = req.DOB != student.Dob;
        var dobError = ValidateDob(req.DOB, checkMinAge: dobChanged, checkMaxAge: dobChanged);
        if (dobError != null) return BadRequest(new { message = dobError });

        AppUser? parentUser = null;
        string? trimmedParentName = null;
        string? trimmedParentPhone = null;

        if (IsStaff && (req.ParentFullName != null || req.ParentPhone != null))
        {
            if (req.ParentFullName != null)
            {
                if (string.IsNullOrWhiteSpace(req.ParentFullName))
                    return BadRequest(new { message = "Họ tên phụ huynh không được để trống." });
                trimmedParentName = req.ParentFullName.Trim();
            }

            if (req.ParentPhone != null)
            {
                trimmedParentPhone = req.ParentPhone.Trim();
                if (!Regex.IsMatch(trimmedParentPhone, @"^0\d{9}$"))
                    return BadRequest(new { message = "Số điện thoại phụ huynh phải gồm 10 chữ số và bắt đầu bằng 0." });
            }

            parentUser = student.ParentId > 0
                ? await db.Users.FirstOrDefaultAsync(u => u.Id == student.ParentId)
                : null;
            if (parentUser == null)
                return NotFound(new { message = "Không tìm thấy tài khoản phụ huynh của học viên này." });

            if (trimmedParentPhone != null &&
                await db.Users.AnyAsync(u => u.PhoneNumber == trimmedParentPhone && u.Id != parentUser.Id))
            {
                return Conflict(new { message = "Số điện thoại này đã được sử dụng bởi tài khoản khác." });
            }
        }

        await using var tx = await db.Database.BeginTransactionAsync();

        student.FullName = req.FullName.Trim();
        student.Dob = req.DOB; // Đã sửa thành student.Dob
        student.Gender = req.Gender;
        student.School = Clean(req.School);
        student.Grade = Clean(req.Grade);
        student.AvatarUrl = Clean(req.AvatarUrl);

        if (IsStaff)
        {
            student.Note = Clean(req.Note);

            if (Role == "SuperAdmin" && req.BranchId.HasValue && req.BranchId != student.BranchId)
            {
                var (branchId, branchError) = await ResolveBranchAsync(req.BranchId);
                if (branchError != null) return BadRequest(new { message = branchError });

                var enrolled = await db.StudentClasses.AnyAsync(sc =>
                    sc.StudentId == id && (sc.Status == "Active" || sc.Status == "Pending"));
                if (enrolled)
                    return Conflict(new { message = "Học viên đang đăng ký lớp, hãy hủy đăng ký trước khi chuyển cơ sở." });

                student.BranchId = branchId!.Value;

                if (student.UserId.HasValue)
                {
                    await db.Users
                        .Where(u => u.Id == student.UserId.Value)
                        .ExecuteUpdateAsync(set => set
                            .SetProperty(u => u.BranchId, branchId.Value)
                            .SetProperty(u => u.UpdatedAt, (DateTime?)DateTime.UtcNow));
                }

                var unpaidTuitions = await db.Tuitions
                    .Where(t => t.StudentId == id
                        && !t.IsCancelled
                        && (t.Payments.Where(p => p.Status == "Confirmed").Sum(p => (decimal?)p.Amount) ?? 0m) < (t.Amount - t.Discount))
                    .ToListAsync();

                foreach (var tuition in unpaidTuitions)
                {
                    tuition.BranchId = branchId.Value;
                }
            }

            if (req.TrialStartDate.HasValue) student.TrialStartDate = req.TrialStartDate.Value;
            if (req.OfficialStartDate.HasValue) student.OfficialStartDate = req.OfficialStartDate.Value;
            if (req.ReservedDate.HasValue) student.ReservedDate = req.ReservedDate.Value;
            if (req.DroppedDate.HasValue) student.DroppedDate = req.DroppedDate.Value;

            if (req.Status != null && req.Status != student.Status)
                await ApplyStatusAsync(
                    student,
                    req.Status,
                    req.TrialStartDate,
                    req.OfficialStartDate,
                    req.ReservedDate,
                    req.DroppedDate);
        }

        if (parentUser != null)
        {
            if (trimmedParentName != null)
                parentUser.FullName = trimmedParentName;

            if (trimmedParentPhone != null && parentUser.PhoneNumber != trimmedParentPhone)
            {
                parentUser.PhoneNumber = trimmedParentPhone;
                parentUser.ZaloId = null;
            }

            parentUser.UpdatedAt = DateTime.UtcNow;
        }

        student.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync();
        await tx.CommitAsync();

        return NoContent();
    }

    [HttpDelete("{id}")]
    [Authorize(Roles = "SuperAdmin,BranchManager")]
    public async Task<IActionResult> DeleteStudent(int id)
    {
        var student = await VisibleStudents().FirstOrDefaultAsync(s => s.Id == id);
        if (student == null) return NotFound(new { message = "Không tìm thấy học viên này." });

        if (student.Status != "Dropped")
        {
            await using var tx = await db.Database.BeginTransactionAsync();
            await ApplyStatusAsync(student, "Dropped");
            student.UpdatedAt = DateTime.UtcNow;
            await db.SaveChangesAsync();
            await tx.CommitAsync();
        }

        return NoContent();
    }
}