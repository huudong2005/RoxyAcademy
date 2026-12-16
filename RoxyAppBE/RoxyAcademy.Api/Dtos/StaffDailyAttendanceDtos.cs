using System.ComponentModel.DataAnnotations;

namespace RoxyAcademy.Api.Dtos;

public record StaffDailyAttendanceSummaryDto(
    int UserId,
    string FullName,
    string PhoneNumber,
    string? Position,
    int? BranchId,
    string? BranchName,
    int PresentDays,
    int ExcusedAbsentDays,
    int UnexcusedAbsentDays
);

public record StaffDailyAttendanceRecordDto(
    int Id,
    DateOnly WorkDate,
    string Status,
    string? Note,
    int MarkedBy,
    string? MarkedByName,
    DateTime UpdatedAt
);

public record StaffDailyAttendanceUserDetailDto(
    int UserId,
    string FullName,
    string PhoneNumber,
    string? Position,
    int? BranchId,
    string? BranchName,
    int Year,
    int Month,
    List<StaffDailyAttendanceRecordDto> Records
);

public class StaffDailyAttendanceItemRequest
{
    [Required(ErrorMessage = "Ngày làm việc là bắt buộc.")]
    public DateOnly WorkDate { get; set; }

    public string? Status { get; set; }

    [StringLength(500, ErrorMessage = "Ghi chú không vượt quá 500 ký tự.")]
    public string? Note { get; set; }
}

public class SaveStaffDailyAttendanceRequest
{
    [Range(1, int.MaxValue, ErrorMessage = "Vui lòng chọn nhân sự hợp lệ.")]
    public int UserId { get; set; }

    [Required(ErrorMessage = "Danh sách ngày chấm công là bắt buộc.")]
    public List<StaffDailyAttendanceItemRequest> Items { get; set; } = [];
}
