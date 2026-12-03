using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using RoxyAcademy.Api.Data;
using RoxyAcademy.Api.Dtos;
using RoxyAcademy.Api.Extensions;
using RoxyAcademy.Api.Models;

namespace RoxyAcademy.Api.Controllers;

[Route("api/holidays")]
[ApiController]
[Authorize(Roles = "SuperAdmin,BranchManager")]
public class HolidaysController(RoxyDbContext db) : ControllerBase
{
    private int UserId => User.GetUserId();
    private static DateOnly VnToday => DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));

    [HttpGet]
    public async Task<ActionResult<IEnumerable<HolidayDto>>> GetHolidays()
    {
        var items = await db.Holidays
            .AsNoTracking()
            .OrderBy(h => h.StartDate)
            .ThenBy(h => h.EndDate)
            .ThenBy(h => h.Id)
            .Select(h => new HolidayDto(
                h.Id,
                h.Name,
                h.StartDate,
                h.EndDate,
                h.Note,
                h.CreatedBy,
                h.CreatedByUser != null ? h.CreatedByUser.FullName : null,
                h.CreatedAt
            ))
            .ToListAsync();

        return Ok(items);
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<HolidayDto>> GetHoliday(int id)
    {
        var item = await db.Holidays
            .AsNoTracking()
            .Where(h => h.Id == id)
            .Select(h => new HolidayDto(
                h.Id,
                h.Name,
                h.StartDate,
                h.EndDate,
                h.Note,
                h.CreatedBy,
                h.CreatedByUser != null ? h.CreatedByUser.FullName : null,
                h.CreatedAt
            ))
            .FirstOrDefaultAsync();

        if (item == null)
            return NotFound(new { message = "Không tìm thấy kỳ nghỉ lễ này." });

        return Ok(item);
    }

    [HttpPost]
    [Authorize(Roles = "SuperAdmin")]
    public async Task<ActionResult<HolidayMutationResultDto>> CreateHoliday([FromBody] UpsertHolidayRequest req)
    {
        var validationError = ValidateRequest(req);
        if (validationError != null)
            return BadRequest(new { message = validationError });

        var holiday = new Holiday
        {
            Name = req.Name.Trim(),
            StartDate = req.StartDate,
            EndDate = req.EndDate,
            Note = string.IsNullOrWhiteSpace(req.Note) ? null : req.Note.Trim(),
            CreatedBy = UserId,
            CreatedAt = DateTime.UtcNow
        };

        await using var tx = await db.Database.BeginTransactionAsync();
        int affectedSessions;
        try
        {
            db.Holidays.Add(holiday);
            await db.SaveChangesAsync();

            affectedSessions = await CancelFutureScheduledSessionsAsync(holiday.StartDate, holiday.EndDate);
            await db.SaveChangesAsync();
            await tx.CommitAsync();
        }
        catch
        {
            await tx.RollbackAsync();
            throw;
        }

        var createdByName = await db.Users
            .AsNoTracking()
            .Where(u => u.Id == holiday.CreatedBy)
            .Select(u => u.FullName)
            .FirstOrDefaultAsync();

        var result = new HolidayMutationResultDto(
            holiday.Id,
            holiday.Name,
            holiday.StartDate,
            holiday.EndDate,
            holiday.Note,
            holiday.CreatedBy,
            createdByName,
            holiday.CreatedAt,
            affectedSessions
        );

        return CreatedAtAction(nameof(GetHoliday), new { id = holiday.Id }, result);
    }

    [HttpPut("{id:int}")]
    [Authorize(Roles = "SuperAdmin")]
    public async Task<ActionResult<HolidayMutationResultDto>> UpdateHoliday(int id, [FromBody] UpsertHolidayRequest req)
    {
        var holiday = await db.Holidays.FirstOrDefaultAsync(h => h.Id == id);
        if (holiday == null)
            return NotFound(new { message = "Không tìm thấy kỳ nghỉ lễ này." });

        var validationError = ValidateRequest(req);
        if (validationError != null)
            return BadRequest(new { message = validationError });

        holiday.Name = req.Name.Trim();
        holiday.StartDate = req.StartDate;
        holiday.EndDate = req.EndDate;
        holiday.Note = string.IsNullOrWhiteSpace(req.Note) ? null : req.Note.Trim();

        await using var tx = await db.Database.BeginTransactionAsync();
        int affectedSessions;
        try
        {
            affectedSessions = await CancelFutureScheduledSessionsAsync(holiday.StartDate, holiday.EndDate);
            await db.SaveChangesAsync();
            await tx.CommitAsync();
        }
        catch
        {
            await tx.RollbackAsync();
            throw;
        }

        var createdByName = await db.Users
            .AsNoTracking()
            .Where(u => u.Id == holiday.CreatedBy)
            .Select(u => u.FullName)
            .FirstOrDefaultAsync();

        return Ok(new HolidayMutationResultDto(
            holiday.Id,
            holiday.Name,
            holiday.StartDate,
            holiday.EndDate,
            holiday.Note,
            holiday.CreatedBy,
            createdByName,
            holiday.CreatedAt,
            affectedSessions
        ));
    }

    [HttpDelete("{id:int}")]
    [Authorize(Roles = "SuperAdmin")]
    public async Task<IActionResult> DeleteHoliday(int id)
    {
        var holiday = await db.Holidays.FirstOrDefaultAsync(h => h.Id == id);
        if (holiday == null)
            return NotFound(new { message = "Không tìm thấy kỳ nghỉ lễ này." });

        // Xóa kỳ nghỉ không khôi phục các buổi học đã hủy trước đó.
        db.Holidays.Remove(holiday);
        await db.SaveChangesAsync();

        return NoContent();
    }

    private static string? ValidateRequest(UpsertHolidayRequest req)
    {
        if (string.IsNullOrWhiteSpace(req.Name))
            return "Tên kỳ nghỉ là bắt buộc.";

        if (req.EndDate < req.StartDate)
            return "Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu.";

        return null;
    }

    private async Task<int> CancelFutureScheduledSessionsAsync(DateOnly startDate, DateOnly endDate)
    {
        var today = VnToday;
        var sessions = await db.Schedules
            .Where(s => s.Status == "Scheduled"
                && s.StudyDate > today
                && s.StudyDate >= startDate
                && s.StudyDate <= endDate)
            .ToListAsync();

        foreach (var session in sessions)
        {
            session.Status = "Cancelled";
        }

        return sessions.Count;
    }
}
