using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using RoxyAcademy.Api.Data;
using RoxyAcademy.Api.Dtos;
using RoxyAcademy.Api.Extensions;
using AppUser = RoxyAcademy.Api.Models.User;   // tránh trùng với ControllerBase.User

namespace RoxyAcademy.Api.Controllers;

[Route("api/[controller]")]
[ApiController]
[Authorize(Roles = "SuperAdmin,BranchManager")]
public class UsersController(RoxyDbContext db, IPasswordHasher<AppUser> hasher) : ControllerBase
{
    private static readonly string[] CreatableRoles = ["BranchManager", "Teacher", "Parent"];
    private static readonly string[] AllValidPositions = ["Teacher", "BranchManager", "Staff", "CivilServant", "Accountant"];
    private static readonly string[] AccountPositions = ["Teacher", "BranchManager"];

    private static string? DeriveRoleFromPosition(string position) => position switch
    {
        "Teacher" => "Teacher",
        "BranchManager" => "BranchManager",
        "Staff" or "CivilServant" or "Accountant" => "Staff",
        _ => null
    };

    private bool IsSuperAdmin => User.GetRole() == "SuperAdmin";

    // Phạm vi dữ liệu được nhìn thấy:
    // - SuperAdmin: tất cả
    // - BranchManager: giáo viên & nhân sự (Staff) của cơ sở mình, và phụ huynh thuộc cơ sở mình hoặc có con học ở cơ sở mình
    private IQueryable<AppUser> VisibleUsers()
    {
        var q = db.Users.AsQueryable();
        if (IsSuperAdmin) return q;

        var branchId = User.GetBranchId() ?? -1;
        return q.Where(u =>
            ((u.Role == "Teacher" || u.Role == "Staff") && u.BranchId == branchId) ||
            (u.Role == "Parent" && (u.BranchId == branchId ||
                db.Students.Any(s => s.ParentId == u.Id && s.BranchId == branchId))));
    }

    private IQueryable<UserDto> ProjectToDto(IQueryable<AppUser> q) =>
        q.Select(u => new UserDto(
            u.Id, u.PhoneNumber, u.FullName, u.Email, u.Role,
            u.BranchId,
            db.Branches.Where(b => b.Id == u.BranchId).Select(b => b.BranchName).FirstOrDefault(),
            u.PreferredLanguage, u.IsActive,
            u.PasswordHash != null, u.ZaloId != null,
            u.LastLoginAt, u.CreatedAt, u.Position));

    // SuperAdmin chọn cơ sở tùy ý; BranchManager luôn bị ép về cơ sở của mình
    private async Task<(int? BranchId, string? Error)> ResolveBranchAsync(string role, int? requested)
    {
        var branchId = IsSuperAdmin ? requested : User.GetBranchId();

        if ((role is "Teacher" or "BranchManager" or "Staff") && branchId == null)
            return (null, "Chức vụ này bắt buộc chọn cơ sở.");

        if (branchId != null && !await db.Branches.AnyAsync(b => b.Id == branchId && b.IsActive))
            return (null, "Cơ sở không tồn tại hoặc đã ngừng hoạt động.");

        return (branchId, null);
    }

    // Không cho khóa giáo viên đang phụ trách lớp chưa kết thúc
    private async Task<string?> DeactivationBlockerAsync(AppUser user)
    {
        if (user.Role != "Teacher") return null;
        var count = await db.Classes.CountAsync(c => c.TeacherId == user.Id && c.Status != "Finished");
        return count > 0
            ? $"Giáo viên đang phụ trách {count} lớp chưa kết thúc. Hãy chuyển lớp cho giáo viên khác trước."
            : null;
    }

    [HttpGet]
    public async Task<ActionResult<PagedResult<UserDto>>> GetUsers([FromQuery] UserQuery query)
    {
        var q = VisibleUsers();

        if (query.PersonnelOnly == true)
            q = q.Where(u => u.Role == "Teacher" || u.Role == "BranchManager" || u.Role == "Staff");
        if (!string.IsNullOrWhiteSpace(query.Role))
            q = q.Where(u => u.Role == query.Role.Trim());
        if (!string.IsNullOrWhiteSpace(query.Position))
        {
            var pos = query.Position.Trim();
            q = q.Where(u => u.Position == pos);
        }
        if (query.BranchId.HasValue) q = q.Where(u => u.BranchId == query.BranchId);
        if (query.IsActive.HasValue) q = q.Where(u => u.IsActive == query.IsActive);
        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var s = query.Search.Trim();
            q = q.Where(u => u.FullName.Contains(s) || u.PhoneNumber.Contains(s));
        }

        var total = await q.CountAsync();
        var items = await ProjectToDto(
                q.OrderBy(u => u.FullName).ThenBy(u => u.Id)
                 .Skip((query.Page - 1) * query.PageSize)
                 .Take(query.PageSize))
            .ToListAsync();

        return Ok(new PagedResult<UserDto>(items, total, query.Page, query.PageSize));
    }

    [HttpGet("{id}")]
    public async Task<ActionResult<UserDto>> GetUser(int id)
    {
        // Ngoài phạm vi cũng trả 404 để không lộ việc tài khoản có tồn tại
        var dto = await ProjectToDto(VisibleUsers().Where(u => u.Id == id)).FirstOrDefaultAsync();
        if (dto == null) return NotFound(new { message = "Không tìm thấy người dùng này." });
        return Ok(dto);
    }

    [HttpPost]
    public async Task<ActionResult<UserDto>> CreateUser(CreateUserRequest req)
    {
        string effectiveRole;
        string? effectivePosition;

        if (!string.IsNullOrWhiteSpace(req.Position))
        {
            var pos = req.Position.Trim();
            if (!AllValidPositions.Contains(pos))
                return BadRequest(new { message = "Chức vụ không hợp lệ. Chỉ nhận: Teacher, BranchManager, Staff, CivilServant, Accountant." });

            effectivePosition = pos;
            effectiveRole = DeriveRoleFromPosition(pos)!;
        }
        else
        {
            var requestedRole = req.Role?.Trim() ?? "";
            if (!CreatableRoles.Contains(requestedRole))
                return BadRequest(new { message = "Vai trò không hợp lệ. Chỉ tạo được BranchManager, Teacher, Parent hoặc truyền chức vụ (Position) hợp lệ." });

            effectiveRole = requestedRole;
            effectivePosition = effectiveRole is "Teacher" or "BranchManager" ? effectiveRole : null;
        }

        if (!IsSuperAdmin)
        {
            if (effectiveRole == "BranchManager")
                return StatusCode(StatusCodes.Status403Forbidden,
                    new { message = "Chỉ SuperAdmin mới được tạo quản lý cơ sở." });

            if (effectiveRole is "Teacher" or "Staff")
            {
                var currentBranchId = User.GetBranchId();
                if (!currentBranchId.HasValue || (req.BranchId.HasValue && req.BranchId.Value != currentBranchId.Value))
                    return StatusCode(StatusCodes.Status403Forbidden,
                        new { message = "Bạn chỉ có quyền tạo nhân sự thuộc cơ sở của mình." });
            }
        }

        var phone = req.PhoneNumber.Trim();
        if (await db.Users.AnyAsync(u => u.PhoneNumber == phone))
            return Conflict(new { message = "Số điện thoại này đã được đăng ký." });

        var (branchId, error) = await ResolveBranchAsync(effectiveRole, req.BranchId);
        if (error != null) return BadRequest(new { message = error });

        if (effectiveRole != "Staff" && !string.IsNullOrEmpty(req.Password) && req.Password.Length < 8)
            return BadRequest(new { message = "Mật khẩu phải từ 8 ký tự." });

        var user = new AppUser
        {
            PhoneNumber = phone,
            FullName = req.FullName.Trim(),
            Email = string.IsNullOrWhiteSpace(req.Email) ? null : req.Email.Trim(),
            Role = effectiveRole,
            Position = effectivePosition,
            BranchId = branchId,
            PreferredLanguage = req.PreferredLanguage,
            IsActive = true,
            CreatedAt = DateTime.UtcNow
        };
        if (effectiveRole != "Staff" && !string.IsNullOrEmpty(req.Password))
            user.PasswordHash = hasher.HashPassword(user, req.Password);

        db.Users.Add(user);
        await db.SaveChangesAsync();

        var dto = await ProjectToDto(db.Users.Where(u => u.Id == user.Id)).FirstAsync();
        return CreatedAtAction(nameof(GetUser), new { id = user.Id }, dto);
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> UpdateUser(int id, UpdateUserRequest req)
    {
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == id);
        if (user == null) return NotFound(new { message = "Không tìm thấy người dùng này." });

        if (!IsSuperAdmin)
        {
            if (user.Role == "BranchManager")
                return StatusCode(StatusCodes.Status403Forbidden,
                    new { message = "Bạn không có quyền chỉnh sửa tài khoản Quản lý cơ sở." });

            if (user.Role is "Teacher" or "Staff")
            {
                var currentBranchId = User.GetBranchId();
                if (!currentBranchId.HasValue || user.BranchId != currentBranchId.Value)
                    return StatusCode(StatusCodes.Status403Forbidden,
                        new { message = "Bạn không có quyền chỉnh sửa nhân sự của cơ sở khác." });

                if (req.BranchId.HasValue && req.BranchId.Value != currentBranchId.Value)
                    return StatusCode(StatusCodes.Status403Forbidden,
                        new { message = "Quản lý cơ sở không được chuyển nhân sự sang cơ sở khác." });
            }
            else if (!await VisibleUsers().AnyAsync(u => u.Id == id))
            {
                return NotFound(new { message = "Không tìm thấy người dùng này." });
            }
        }

        if (id == User.GetUserId() && !req.IsActive)
            return BadRequest(new { message = "Không thể tự khóa tài khoản của mình." });

        var targetRole = user.Role;
        var targetPosition = user.Position;
        if (!string.IsNullOrWhiteSpace(req.Position))
        {
            var requestedPos = req.Position.Trim();
            if (!AllValidPositions.Contains(requestedPos))
                return BadRequest(new { message = "Chức vụ không hợp lệ. Chỉ nhận: Teacher, BranchManager, Staff, CivilServant, Accountant." });

            if (!IsSuperAdmin && requestedPos == "BranchManager")
                return StatusCode(StatusCodes.Status403Forbidden,
                    new { message = "Chỉ SuperAdmin mới được phân quyền Quản lý cơ sở." });

            if (user.Role is not ("Teacher" or "BranchManager" or "Staff"))
                return BadRequest(new { message = "Không thể gán chức vụ nhân sự cho tài khoản này." });

            var currentHasAccount = user.Role is "Teacher" or "BranchManager";
            var targetHasAccount = AccountPositions.Contains(requestedPos);
            if (currentHasAccount != targetHasAccount)
                return BadRequest(new
                {
                    message = "Không thể chuyển đổi chức vụ giữa nhóm có tài khoản (Giáo viên, Quản lý cơ sở) và nhóm không có tài khoản (Nhân viên, Công chức, Kế toán)."
                });

            var derivedRole = DeriveRoleFromPosition(requestedPos)!;
            if (user.Role == "Teacher" && derivedRole == "BranchManager")
            {
                if (await db.Classes.AnyAsync(c => c.TeacherId == id) ||
                    await db.Schedules.AnyAsync(s => s.SubstituteTeacherId == id))
                {
                    return Conflict(new { message = "Giáo viên đang gắn với lớp học hoặc lịch giảng dạy, không thể đổi sang chức vụ Quản lý cơ sở." });
                }
            }

            targetRole = derivedRole;
            targetPosition = requestedPos;
        }

        var phone = req.PhoneNumber.Trim();
        if (await db.Users.AnyAsync(u => u.PhoneNumber == phone && u.Id != id))
            return Conflict(new { message = "Số điện thoại này đã được đăng ký." });

        if (IsSuperAdmin)
        {
            if (targetRole == "SuperAdmin")
            {
                user.BranchId = null;
            }
            else
            {
                var (branchId, error) = await ResolveBranchAsync(targetRole, req.BranchId);
                if (error != null) return BadRequest(new { message = error });

                if (branchId != user.BranchId)
                {
                    if (user.Role == "Teacher" && await db.Classes.AnyAsync(c => c.TeacherId == id && c.Status != "Finished"))
                    {
                        return Conflict(new { message = "Giáo viên đang phụ trách lớp chưa kết thúc, không thể chuyển chi nhánh." });
                    }

                    if (user.Role == "Parent" && await db.StudentClasses.AnyAsync(sc => sc.Student.ParentId == id && sc.Status == "Active"))
                    {
                        return Conflict(new { message = "Phụ huynh đang có con theo học lớp (Active), không thể chuyển chi nhánh." });
                    }
                }

                user.BranchId = branchId;
            }
        }
        // BranchManager: giữ nguyên chi nhánh hiện tại của user

        var isDeactivating = !req.IsActive && user.IsActive;
        if (isDeactivating)
        {
            var blocker = await DeactivationBlockerAsync(user);
            if (blocker != null) return Conflict(new { message = blocker });
        }

        user.Role = targetRole;
        user.Position = targetPosition;
        if (targetRole == "Staff")
            user.PasswordHash = null;
        user.PhoneNumber = phone;
        user.FullName = req.FullName.Trim();
        user.Email = string.IsNullOrWhiteSpace(req.Email) ? null : req.Email.Trim();
        user.PreferredLanguage = req.PreferredLanguage;
        user.IsActive = req.IsActive;
        user.UpdatedAt = DateTime.UtcNow;

        if (isDeactivating && user.Role == "Student")
        {
            var linkedStudents = await db.Students
                .Where(s => s.UserId == id && s.Status != "Dropped" && s.Status != "Paused")
                .ToListAsync();
            foreach (var st in linkedStudents)
            {
                st.Status = "Paused";
                st.UpdatedAt = DateTime.UtcNow;
            }
        }

        int activeChildEnrollments = 0;
        if (isDeactivating && user.Role == "Parent")
        {
            activeChildEnrollments = await db.StudentClasses
                .CountAsync(sc => sc.Student.ParentId == id && sc.Status == "Active");
        }

        await db.SaveChangesAsync();

        if (activeChildEnrollments > 0)
        {
            return Ok(new
            {
                message = $"Đã khóa tài khoản phụ huynh. Lưu ý: phụ huynh này vẫn còn {activeChildEnrollments} ghi danh lớp đang hoạt động (Active) của con.",
                warning = $"Phụ huynh vẫn còn {activeChildEnrollments} ghi danh lớp đang học (Active).",
                activeChildEnrollments
            });
        }

        return NoContent();
    }

    // Xóa mềm: chỉ khóa tài khoản, không xóa khỏi database
    [HttpDelete("{id}")]
    public async Task<IActionResult> DeleteUser(int id)
    {
        var user = await VisibleUsers().FirstOrDefaultAsync(u => u.Id == id);
        if (user == null) return NotFound(new { message = "Không tìm thấy người dùng này." });

        if (id == User.GetUserId())
            return BadRequest(new { message = "Không thể tự khóa tài khoản của mình." });

        var blocker = await DeactivationBlockerAsync(user);
        if (blocker != null) return Conflict(new { message = blocker });

        var wasActive = user.IsActive;
        user.IsActive = false;
        user.UpdatedAt = DateTime.UtcNow;

        if (wasActive && user.Role == "Student")
        {
            var linkedStudents = await db.Students
                .Where(s => s.UserId == id && s.Status != "Dropped" && s.Status != "Paused")
                .ToListAsync();
            foreach (var st in linkedStudents)
            {
                st.Status = "Paused";
                st.UpdatedAt = DateTime.UtcNow;
            }
        }

        int activeChildEnrollments = 0;
        if (wasActive && user.Role == "Parent")
        {
            activeChildEnrollments = await db.StudentClasses
                .CountAsync(sc => sc.Student.ParentId == id && sc.Status == "Active");
        }

        await db.SaveChangesAsync();

        if (activeChildEnrollments > 0)
        {
            return Ok(new
            {
                message = $"Đã khóa tài khoản phụ huynh. Lưu ý: phụ huynh này vẫn còn {activeChildEnrollments} ghi danh lớp đang hoạt động (Active) của con.",
                warning = $"Phụ huynh vẫn còn {activeChildEnrollments} ghi danh lớp đang học (Active).",
                activeChildEnrollments
            });
        }

        return NoContent();
    }

    [HttpPost("{id}/reset-password")]
    public async Task<IActionResult> ResetPassword(int id, ResetPasswordRequest req)
    {
        var user = await VisibleUsers().FirstOrDefaultAsync(u => u.Id == id);
        if (user == null) return NotFound(new { message = "Không tìm thấy người dùng này." });

        if (user.Role == "Staff")
            return BadRequest(new { message = "Chức vụ này không có tài khoản đăng nhập hệ thống nên không thể đặt lại mật khẩu." });

        user.PasswordHash = hasher.HashPassword(user, req.NewPassword);
        user.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync();

        return NoContent();
    }
}