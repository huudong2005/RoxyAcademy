using System.ComponentModel.DataAnnotations;

namespace RoxyAcademy.Api.Dtos;

public class UpsertHolidayRequest
{
    [Required(ErrorMessage = "Tên kỳ nghỉ là bắt buộc.")]
    [StringLength(200, ErrorMessage = "Tên kỳ nghỉ không vượt quá 200 ký tự.")]
    public string Name { get; set; } = null!;

    [Required(ErrorMessage = "Ngày bắt đầu là bắt buộc.")]
    public DateOnly StartDate { get; set; }

    [Required(ErrorMessage = "Ngày kết thúc là bắt buộc.")]
    public DateOnly EndDate { get; set; }

    [StringLength(500, ErrorMessage = "Ghi chú không vượt quá 500 ký tự.")]
    public string? Note { get; set; }
}

public record HolidayDto(
    int Id,
    string Name,
    DateOnly StartDate,
    DateOnly EndDate,
    string? Note,
    int CreatedBy,
    string? CreatedByName,
    DateTime CreatedAt
);

public record HolidayMutationResultDto(
    int Id,
    string Name,
    DateOnly StartDate,
    DateOnly EndDate,
    string? Note,
    int CreatedBy,
    string? CreatedByName,
    DateTime CreatedAt,
    int AffectedSessions
);
