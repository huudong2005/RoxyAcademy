using System.ComponentModel.DataAnnotations;

namespace RoxyAcademy.Api.Dtos;

public record BlockDto(
    int Id,
    string Code,
    string Name,
    int SortOrder,
    bool IsActive,
    int CourseCount,
    int ClassCount,
    DateTime CreatedAt,
    DateTime? UpdatedAt
);

public class CreateBlockRequest
{
    [Required(ErrorMessage = "Mã khối không được để trống.")]
    [MaxLength(10, ErrorMessage = "Mã khối tối đa 10 ký tự.")]
    public string Code { get; set; } = string.Empty;

    [Required(ErrorMessage = "Tên khối không được để trống.")]
    [MaxLength(100, ErrorMessage = "Tên khối tối đa 100 ký tự.")]
    public string Name { get; set; } = string.Empty;

    public int SortOrder { get; set; } = 0;

    public bool IsActive { get; set; } = true;
}

public class UpdateBlockRequest
{
    [Required(ErrorMessage = "Tên khối không được để trống.")]
    [MaxLength(100, ErrorMessage = "Tên khối tối đa 100 ký tự.")]
    public string Name { get; set; } = string.Empty;

    public int SortOrder { get; set; } = 0;

    public bool IsActive { get; set; } = true;
}

public class UpdateBlockVisibilityRequest
{
    public bool? IsActive { get; set; }
}
