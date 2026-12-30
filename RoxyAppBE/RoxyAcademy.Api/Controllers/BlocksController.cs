using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using RoxyAcademy.Api.Data;
using RoxyAcademy.Api.Dtos;
using RoxyAcademy.Api.Models;

namespace RoxyAcademy.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class BlocksController(RoxyDbContext db) : ControllerBase
{
    private static readonly HashSet<string> ReservedCodes = new(StringComparer.OrdinalIgnoreCase)
    {
        "UNASSIGNED",
        "NONE",
        "NULL"
    };

    [HttpGet]
    public async Task<ActionResult<IEnumerable<BlockDto>>> GetBlocks([FromQuery] bool activeOnly = false)
    {
        var q = db.Blocks.AsNoTracking();
        if (activeOnly)
            q = q.Where(b => b.IsActive);

        var items = await q
            .OrderBy(b => b.SortOrder)
            .ThenBy(b => b.Code)
            .Select(b => new BlockDto(
                b.Id,
                b.Code,
                b.Name,
                b.SortOrder,
                b.IsActive,
                db.Courses.Count(c => c.BlockCode == b.Code),
                db.Classes.Count(c => c.BlockCode == b.Code),
                b.CreatedAt,
                b.UpdatedAt))
            .ToListAsync();

        return Ok(items);
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<BlockDto>> GetBlock(int id)
    {
        var block = await db.Blocks
            .AsNoTracking()
            .Where(b => b.Id == id)
            .Select(b => new BlockDto(
                b.Id,
                b.Code,
                b.Name,
                b.SortOrder,
                b.IsActive,
                db.Courses.Count(c => c.BlockCode == b.Code),
                db.Classes.Count(c => c.BlockCode == b.Code),
                b.CreatedAt,
                b.UpdatedAt))
            .FirstOrDefaultAsync();

        if (block == null)
            return NotFound(new { message = "Không tìm thấy khối này." });

        return Ok(block);
    }

    [HttpPost]
    [Authorize(Roles = "SuperAdmin")]
    public async Task<ActionResult<BlockDto>> CreateBlock(CreateBlockRequest req)
    {
        var code = req.Code.Trim().ToUpperInvariant();
        if (string.IsNullOrWhiteSpace(code))
            return BadRequest(new { message = "Mã khối không được để trống." });

        if (code.Length > 10 || code.Any(char.IsWhiteSpace))
            return BadRequest(new { message = "Mã khối tối đa 10 ký tự và không chứa khoảng trắng." });

        if (ReservedCodes.Contains(code))
            return BadRequest(new { message = $"Mã khối '{code}' là từ khóa hệ thống, vui lòng chọn mã khác." });

        var name = req.Name.Trim();
        if (string.IsNullOrWhiteSpace(name))
            return BadRequest(new { message = "Tên khối không được để trống." });

        var exists = await db.Blocks.AnyAsync(b => b.Code == code);
        if (exists)
            return Conflict(new { message = $"Mã khối '{code}' đã tồn tại." });

        var block = new Block
        {
            Code = code,
            Name = name,
            SortOrder = req.SortOrder,
            IsActive = req.IsActive,
            CreatedAt = DateTime.UtcNow
        };

        db.Blocks.Add(block);
        await db.SaveChangesAsync();

        var dto = new BlockDto(
            block.Id,
            block.Code,
            block.Name,
            block.SortOrder,
            block.IsActive,
            0,
            0,
            block.CreatedAt,
            block.UpdatedAt);

        return CreatedAtAction(nameof(GetBlock), new { id = block.Id }, dto);
    }

    [HttpPut("{id:int}")]
    [Authorize(Roles = "SuperAdmin")]
    public async Task<ActionResult<BlockDto>> UpdateBlock(int id, UpdateBlockRequest req)
    {
        var block = await db.Blocks.FindAsync(id);
        if (block == null)
            return NotFound(new { message = "Không tìm thấy khối này." });

        var name = req.Name.Trim();
        if (string.IsNullOrWhiteSpace(name))
            return BadRequest(new { message = "Tên khối không được để trống." });

        block.Name = name;
        block.SortOrder = req.SortOrder;
        block.IsActive = req.IsActive;
        block.UpdatedAt = DateTime.UtcNow;

        await db.SaveChangesAsync();

        var dto = await ToDtoAsync(block);
        return Ok(dto);
    }

    [HttpPatch("{id:int}/active")]
    [Authorize(Roles = "SuperAdmin")]
    public async Task<ActionResult<BlockDto>> UpdateBlockVisibility(int id, [FromBody] UpdateBlockVisibilityRequest? req = null)
    {
        var block = await db.Blocks.FindAsync(id);
        if (block == null)
            return NotFound(new { message = "Không tìm thấy khối này." });

        block.IsActive = req?.IsActive ?? !block.IsActive;
        block.UpdatedAt = DateTime.UtcNow;

        await db.SaveChangesAsync();

        var dto = await ToDtoAsync(block);
        return Ok(dto);
    }

    [HttpDelete("{id:int}")]
    [Authorize(Roles = "SuperAdmin")]
    public async Task<IActionResult> DeleteBlock(int id)
    {
        var block = await db.Blocks.FindAsync(id);
        if (block == null)
            return NotFound(new { message = "Không tìm thấy khối này." });

        var courseCount = await db.Courses.CountAsync(c => c.BlockCode == block.Code);
        var classCount = await db.Classes.CountAsync(c => c.BlockCode == block.Code);

        if (courseCount > 0 || classCount > 0)
        {
            return Conflict(new
            {
                message = $"Không thể xóa khối '{block.Code}' vì đang có {courseCount} khóa học và {classCount} lớp học sử dụng. Vui lòng ẩn khối thay vì xóa."
            });
        }

        db.Blocks.Remove(block);
        await db.SaveChangesAsync();
        return NoContent();
    }

    private async Task<BlockDto> ToDtoAsync(Block block)
    {
        var courseCount = await db.Courses.CountAsync(c => c.BlockCode == block.Code);
        var classCount = await db.Classes.CountAsync(c => c.BlockCode == block.Code);
        return new BlockDto(
            block.Id,
            block.Code,
            block.Name,
            block.SortOrder,
            block.IsActive,
            courseCount,
            classCount,
            block.CreatedAt,
            block.UpdatedAt);
    }
}
