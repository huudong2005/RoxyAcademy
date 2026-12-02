using ClosedXML.Excel;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using RoxyAcademy.Api.Data;
using RoxyAcademy.Api.Dtos;
using RoxyAcademy.Api.Extensions;
using RoxyAcademy.Api.Models;

namespace RoxyAcademy.Api.Controllers;

[Route("api/[controller]")]
[ApiController]
[Authorize]
public class EvaluationsController(RoxyDbContext db) : ControllerBase
{
    private string Role => User.GetRole();
    private int UserId => User.GetUserId();
    private int? BranchId => User.GetBranchId();
    private static DateTime VnNow => DateTime.UtcNow.AddHours(7);

    private static EvaluationDto MapToDto(MonthlyEvaluation e) => new(
        e.Id,
        e.StudentClassId,
        e.StudentClass.StudentId,
        e.StudentClass.Student.FullName,
        e.StudentClass.ClassId,
        e.StudentClass.Class.ClassName,
        e.TeacherId,
        e.Teacher.FullName,
        e.Year,
        e.Month,
        e.Achievements,
        e.Improvements,
        e.Status,
        e.CreatedAt,
        e.UpdatedAt
    );

    private static string? NormalizeText(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static string? ValidateYearMonth(int year, int month)
    {
        if (month is < 1 or > 12)
            return "Tháng phải nằm trong khoảng từ 1 đến 12.";

        var vnNow = VnNow;
        if (year > vnNow.Year || (year == vnNow.Year && month > vnNow.Month))
            return "Không thể đánh giá cho tháng trong tương lai.";

        return null;
    }

    private static string SanitizeFileSegment(string raw)
    {
        var invalid = Path.GetInvalidFileNameChars();
        var cleaned = new string(raw.Trim().Select(c => invalid.Contains(c) || char.IsWhiteSpace(c) ? '_' : c).ToArray());
        while (cleaned.Contains("__", StringComparison.Ordinal))
            cleaned = cleaned.Replace("__", "_", StringComparison.Ordinal);
        return string.IsNullOrWhiteSpace(cleaned.Trim('_')) ? "Lop" : cleaned.Trim('_');
    }

    private async Task SendSubmittedNotificationsAsync(MonthlyEvaluation eval, Student student)
    {
        try
        {
            var nowUtc = DateTime.UtcNow;
            var title = $"Đánh giá tháng {eval.Month}/{eval.Year} cho {student.FullName}";
            var body = $"Giáo viên đã gửi nhận xét tình hình học tập tháng {eval.Month}/{eval.Year} của học viên {student.FullName}.";

            var notifications = new List<Notification>();

            if (student.ParentId > 0)
            {
                notifications.Add(new Notification
                {
                    UserId = student.ParentId,
                    Title = title,
                    Body = body,
                    Type = "Evaluation",
                    RefId = eval.Id,
                    IsRead = false,
                    CreatedAt = nowUtc
                });
            }

            var staffRecipientIds = await db.Users
                .AsNoTracking()
                .Where(u => u.IsActive && (u.Role == "SuperAdmin" || (u.Role == "BranchManager" && u.BranchId == student.BranchId)))
                .Select(u => u.Id)
                .Distinct()
                .ToListAsync();

            foreach (var staffId in staffRecipientIds)
            {
                if (staffId == student.ParentId) continue;
                notifications.Add(new Notification
                {
                    UserId = staffId,
                    Title = title,
                    Body = body,
                    Type = "Evaluation",
                    RefId = eval.Id,
                    IsRead = false,
                    CreatedAt = nowUtc
                });
            }

            if (notifications.Count > 0)
            {
                db.Notifications.AddRange(notifications);
                await db.SaveChangesAsync();
            }
        }
        catch
        {
            // Notification lỗi không làm ảnh hưởng việc lưu đánh giá thành công
        }
    }

    [HttpPost]
    [Authorize(Roles = "Teacher")]
    public async Task<ActionResult<EvaluationDto>> CreateOrUpsertDraft([FromBody] CreateEvaluationRequest req)
    {
        var dateError = ValidateYearMonth(req.Year, req.Month);
        if (dateError != null)
            return BadRequest(new { message = dateError });

        var studentClass = await db.StudentClasses
            .Include(sc => sc.Class)
            .Include(sc => sc.Student)
            .FirstOrDefaultAsync(sc => sc.Id == req.StudentClassId);

        if (studentClass == null || studentClass.Class == null || studentClass.Student == null)
            return NotFound(new { message = "Không tìm thấy thông tin ghi danh học viên vào lớp." });

        if (studentClass.Class.TeacherId != UserId)
            return Forbid();

        if (studentClass.Status != "Active")
            return BadRequest(new { message = "Học viên không ở trạng thái đang học trong lớp này." });

        var achievements = NormalizeText(req.Achievements);
        var improvements = NormalizeText(req.Improvements);

        if (req.Submit && achievements == null && improvements == null)
            return BadRequest(new { message = "Vui lòng nhập ít nhất Thành tựu hoặc Cần cải thiện trước khi gửi đánh giá." });

        var existing = await db.MonthlyEvaluations
            .Include(e => e.Teacher)
            .FirstOrDefaultAsync(e =>
                e.StudentClassId == req.StudentClassId &&
                e.Year == req.Year &&
                e.Month == req.Month);

        var nowUtc = DateTime.UtcNow;

        if (existing != null)
        {
            if (existing.Status == "Submitted")
                return Conflict(new { message = "Đánh giá tháng này cho học viên đã được gửi và không thể tạo lại." });

            existing.TeacherId = UserId;
            existing.Achievements = achievements;
            existing.Improvements = improvements;
            existing.UpdatedAt = nowUtc;
            if (req.Submit)
                existing.Status = "Submitted";

            await db.SaveChangesAsync();

            if (req.Submit)
                await SendSubmittedNotificationsAsync(existing, studentClass.Student);

            await db.Entry(existing).Reference(e => e.Teacher).LoadAsync();
            return Ok(MapToDto(existing));
        }

        var eval = new MonthlyEvaluation
        {
            StudentClassId = req.StudentClassId,
            TeacherId = UserId,
            Year = req.Year,
            Month = req.Month,
            Achievements = achievements,
            Improvements = improvements,
            Status = req.Submit ? "Submitted" : "Draft",
            CreatedAt = nowUtc,
            UpdatedAt = nowUtc
        };

        db.MonthlyEvaluations.Add(eval);
        await db.SaveChangesAsync();

        if (req.Submit)
            await SendSubmittedNotificationsAsync(eval, studentClass.Student);

        await db.Entry(eval).Reference(e => e.Teacher).LoadAsync();
        eval.StudentClass = studentClass;

        return StatusCode(StatusCodes.Status201Created, MapToDto(eval));
    }

    [HttpPut("{id:int}")]
    [Authorize(Roles = "Teacher")]
    public async Task<ActionResult<EvaluationDto>> UpdateDraft(int id, [FromBody] UpdateEvaluationRequest req)
    {
        var eval = await db.MonthlyEvaluations
            .Include(e => e.StudentClass).ThenInclude(sc => sc.Class)
            .Include(e => e.StudentClass).ThenInclude(sc => sc.Student)
            .Include(e => e.Teacher)
            .FirstOrDefaultAsync(e => e.Id == id);

        if (eval == null)
            return NotFound(new { message = "Không tìm thấy đánh giá." });

        if (eval.TeacherId != UserId || eval.StudentClass.Class.TeacherId != UserId)
            return Forbid();

        if (eval.Status == "Submitted")
            return BadRequest(new { message = "Đánh giá đã gửi không thể chỉnh sửa." });

        var achievements = NormalizeText(req.Achievements);
        var improvements = NormalizeText(req.Improvements);
        var shouldSubmit = req.Submit ?? false;

        if (shouldSubmit && achievements == null && improvements == null)
            return BadRequest(new { message = "Vui lòng nhập ít nhất Thành tựu hoặc Cần cải thiện trước khi gửi đánh giá." });

        eval.Achievements = achievements;
        eval.Improvements = improvements;
        eval.UpdatedAt = DateTime.UtcNow;
        if (shouldSubmit)
            eval.Status = "Submitted";

        await db.SaveChangesAsync();

        if (shouldSubmit)
            await SendSubmittedNotificationsAsync(eval, eval.StudentClass.Student);

        return Ok(MapToDto(eval));
    }

    [HttpGet("class/{classId:int}")]
    [Authorize(Roles = "Teacher,SuperAdmin,BranchManager")]
    public async Task<ActionResult<IEnumerable<ClassStudentEvaluationDto>>> GetByClass(
        int classId,
        [FromQuery] int? year,
        [FromQuery] int? month)
    {
        var cls = await db.Classes.AsNoTracking().FirstOrDefaultAsync(c => c.Id == classId);
        if (cls == null)
            return NotFound(new { message = "Không tìm thấy lớp học." });

        if (Role == "Teacher" && cls.TeacherId != UserId)
            return Forbid();

        if (Role == "BranchManager" && cls.BranchId != (BranchId ?? -1))
            return Forbid();

        var vnNow = VnNow;
        var targetYear = year ?? vnNow.Year;
        var targetMonth = month ?? vnNow.Month;

        if (targetMonth is < 1 or > 12)
            return BadRequest(new { message = "Tháng phải nằm trong khoảng từ 1 đến 12." });

        var activeEnrollments = await db.StudentClasses
            .AsNoTracking()
            .Where(sc => sc.ClassId == classId && sc.Status == "Active")
            .Include(sc => sc.Student)
            .OrderBy(sc => sc.Student.FullName)
            .Select(sc => new
            {
                sc.Id,
                sc.StudentId,
                StudentName = sc.Student.FullName
            })
            .ToListAsync();

        var scIds = activeEnrollments.Select(x => x.Id).ToList();

        var evalsByScId = await db.MonthlyEvaluations
            .AsNoTracking()
            .Where(e => scIds.Contains(e.StudentClassId) && e.Year == targetYear && e.Month == targetMonth)
            .Include(e => e.StudentClass).ThenInclude(sc => sc.Student)
            .Include(e => e.StudentClass).ThenInclude(sc => sc.Class)
            .Include(e => e.Teacher)
            .ToDictionaryAsync(e => e.StudentClassId, e => MapToDto(e));

        var result = activeEnrollments.Select(sc => new ClassStudentEvaluationDto(
            sc.Id,
            sc.StudentId,
            sc.StudentName,
            evalsByScId.GetValueOrDefault(sc.Id)
        )).ToList();

        return Ok(result);
    }

    [HttpGet("student/{studentId:int}")]
    [Authorize(Roles = "SuperAdmin,BranchManager,Parent")]
    public async Task<ActionResult<IEnumerable<EvaluationDto>>> GetByStudent(
        int studentId,
        [FromQuery] int? year)
    {
        var student = await db.Students.AsNoTracking().FirstOrDefaultAsync(s => s.Id == studentId);
        if (student == null)
            return NotFound(new { message = "Không tìm thấy học viên." });

        if (Role == "Parent" && student.ParentId != UserId)
            return Forbid();

        if (Role == "BranchManager" && student.BranchId != (BranchId ?? -1))
            return Forbid();

        var query = db.MonthlyEvaluations
            .AsNoTracking()
            .Where(e => e.StudentClass.StudentId == studentId);

        if (Role == "Parent")
            query = query.Where(e => e.Status == "Submitted");

        if (year.HasValue)
            query = query.Where(e => e.Year == year.Value);

        var entities = await query
            .OrderByDescending(e => e.Year)
            .ThenByDescending(e => e.Month)
            .Include(e => e.StudentClass).ThenInclude(sc => sc.Student)
            .Include(e => e.StudentClass).ThenInclude(sc => sc.Class)
            .Include(e => e.Teacher)
            .ToListAsync();

        return Ok(entities.Select(MapToDto).ToList());
    }

    [HttpGet("{id:int}")]
    [Authorize(Roles = "SuperAdmin,BranchManager,Teacher,Parent")]
    public async Task<ActionResult<EvaluationDto>> GetById(int id)
    {
        var eval = await db.MonthlyEvaluations
            .AsNoTracking()
            .Include(e => e.StudentClass).ThenInclude(sc => sc.Student)
            .Include(e => e.StudentClass).ThenInclude(sc => sc.Class)
            .Include(e => e.Teacher)
            .FirstOrDefaultAsync(e => e.Id == id);

        if (eval == null)
            return NotFound(new { message = "Không tìm thấy đánh giá." });

        if (Role == "BranchManager" && eval.StudentClass.Student.BranchId != (BranchId ?? -1))
            return Forbid();

        if (Role == "Teacher" && eval.StudentClass.Class.TeacherId != UserId)
            return Forbid();

        if (Role == "Parent")
        {
            if (eval.StudentClass.Student.ParentId != UserId)
                return Forbid();

            if (eval.Status != "Submitted")
                return NotFound(new { message = "Không tìm thấy đánh giá." });
        }

        return Ok(MapToDto(eval));
    }

    [HttpGet("export")]
    [Authorize(Roles = "Teacher,SuperAdmin,BranchManager")]
    public async Task<IActionResult> ExportClassEvaluations(
        [FromQuery] int classId,
        [FromQuery] int? year,
        [FromQuery] int? month)
    {
        var cls = await db.Classes
            .AsNoTracking()
            .Include(c => c.Course)
            .FirstOrDefaultAsync(c => c.Id == classId);

        if (cls == null)
            return NotFound(new { message = "Không tìm thấy lớp học." });

        if (Role == "Teacher" && cls.TeacherId != UserId)
            return Forbid();

        if (Role == "BranchManager" && cls.BranchId != (BranchId ?? -1))
            return Forbid();

        var vnNow = VnNow;
        var targetYear = year ?? vnNow.Year;
        var targetMonth = month ?? vnNow.Month;

        if (targetMonth is < 1 or > 12)
            return BadRequest(new { message = "Tháng phải nằm trong khoảng từ 1 đến 12." });

        var submittedEvals = await db.MonthlyEvaluations
            .AsNoTracking()
            .Where(e =>
                e.StudentClass.ClassId == classId &&
                e.Year == targetYear &&
                e.Month == targetMonth &&
                e.Status == "Submitted")
            .Include(e => e.StudentClass).ThenInclude(sc => sc.Student)
            .Include(e => e.Teacher)
            .OrderBy(e => e.StudentClass.Student.FullName)
            .ToListAsync();

        using var workbook = new XLWorkbook();
        var worksheet = workbook.Worksheets.Add($"Thang_{targetMonth}_{targetYear}");

        var titleRange = worksheet.Range("A1:F1");
        titleRange.Merge();
        titleRange.Value = $"NHẬN XÉT TÌNH HÌNH HỌC TẬP THÁNG {targetMonth}/{targetYear} – LỚP {cls.ClassName}";
        titleRange.Style.Font.Bold = true;
        titleRange.Style.Font.FontSize = 13;
        titleRange.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;

        var headers = new[] { "STT", "Họ và tên", "Thành tựu", "Cần cải thiện", "Giáo viên đánh giá", "Ngày gửi" };
        for (var col = 0; col < headers.Length; col++)
        {
            var cell = worksheet.Cell(3, col + 1);
            cell.Value = headers[col];
            cell.Style.Font.Bold = true;
            cell.Style.Fill.BackgroundColor = XLColor.LightGray;
            cell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        }

        for (var i = 0; i < submittedEvals.Count; i++)
        {
            var e = submittedEvals[i];
            var row = i + 4;
            worksheet.Cell(row, 1).Value = i + 1;
            worksheet.Cell(row, 2).Value = e.StudentClass.Student.FullName;
            worksheet.Cell(row, 3).Value = e.Achievements ?? string.Empty;
            worksheet.Cell(row, 4).Value = e.Improvements ?? string.Empty;
            worksheet.Cell(row, 5).Value = e.Teacher.FullName;
            worksheet.Cell(row, 6).Value = e.UpdatedAt.AddHours(7).ToString("dd/MM/yyyy HH:mm");

            worksheet.Cell(row, 3).Style.Alignment.WrapText = true;
            worksheet.Cell(row, 4).Style.Alignment.WrapText = true;
        }

        worksheet.Columns().AdjustToContents();
        worksheet.Column(3).Width = Math.Max(worksheet.Column(3).Width, 35);
        worksheet.Column(4).Width = Math.Max(worksheet.Column(4).Width, 35);

        using var stream = new MemoryStream();
        workbook.SaveAs(stream);
        var bytes = stream.ToArray();

        var classCode = SanitizeFileSegment(cls.Course?.CourseCode ?? cls.ClassName);
        var fileName = $"DanhGia_{classCode}_{targetYear}_{targetMonth}.xlsx";

        return File(
            bytes,
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            fileName
        );
    }
}
