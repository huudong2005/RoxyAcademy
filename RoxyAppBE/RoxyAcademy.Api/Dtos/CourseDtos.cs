using System.ComponentModel.DataAnnotations;

namespace RoxyAcademy.Api.Dtos;

// Dùng để trả dữ liệu về (Read)
public record CourseDto(
    int Id,
    string? CourseCode,
    string CourseName,
    string? Description,
    int? TotalSessions,
    decimal? DefaultFee,
    bool IsActive,
    DateTime CreatedAt,
    string? ImageUrl = null,
    string? Introduction = null,
    string? Content = null,
    string DurationUnit = "buổi",
    string? BlockCode = null,
    string? BlockName = null
);

// Dùng để trả dữ liệu khóa học công khai (không kèm học phí mặc định hay dữ liệu nội bộ)
public record PublicCourseDto(
    int Id,
    string CourseName,
    string? Description,
    string? ImageUrl,
    string? Introduction,
    string? Content,
    int? TotalSessions,
    string DurationUnit = "buổi",
    string? BlockCode = null,
    string? BlockName = null
);

// Dùng để nhận dữ liệu khi Thêm mới (Create)
public class CreateCourseRequest
{
    [StringLength(30, ErrorMessage = "Mã khóa học không được vượt quá 30 ký tự")]
    public string? CourseCode { get; set; }

    [Required(ErrorMessage = "Tên khóa học là bắt buộc"), StringLength(150)]
    public string CourseName { get; set; } = "";

    [StringLength(500)]
    public string? Description { get; set; }

    [StringLength(500, ErrorMessage = "Đường dẫn ảnh không được vượt quá 500 ký tự")]
    public string? ImageUrl { get; set; }

    [StringLength(1000, ErrorMessage = "Giới thiệu không được vượt quá 1000 ký tự")]
    public string? Introduction { get; set; }

    public string? Content { get; set; }

    [Range(1, 1000, ErrorMessage = "Số buổi học phải lớn hơn 0")]
    public int? TotalSessions { get; set; }

    [StringLength(50, ErrorMessage = "Đơn vị thời lượng không được vượt quá 50 ký tự")]
    public string? DurationUnit { get; set; }

    [StringLength(10, ErrorMessage = "Nhãn khối không được vượt quá 10 ký tự")]
    public string? BlockCode { get; set; }

    [Range(0.01, double.MaxValue, ErrorMessage = "Học phí phải lớn hơn 0")]
    public decimal? DefaultFee { get; set; }
}

// Dùng để nhận dữ liệu khi Cập nhật (Update)
public class UpdateCourseRequest
{
    [StringLength(30, ErrorMessage = "Mã khóa học không được vượt quá 30 ký tự")]
    public string? CourseCode { get; set; }

    [Required(ErrorMessage = "Tên khóa học là bắt buộc"), StringLength(150)]
    public string CourseName { get; set; } = "";

    [StringLength(500)]
    public string? Description { get; set; }

    [StringLength(500, ErrorMessage = "Đường dẫn ảnh không được vượt quá 500 ký tự")]
    public string? ImageUrl { get; set; }

    [StringLength(1000, ErrorMessage = "Giới thiệu không được vượt quá 1000 ký tự")]
    public string? Introduction { get; set; }

    public string? Content { get; set; }

    [Range(1, 1000, ErrorMessage = "Số buổi học phải lớn hơn 0")]
    public int? TotalSessions { get; set; }

    [StringLength(50, ErrorMessage = "Đơn vị thời lượng không được vượt quá 50 ký tự")]
    public string? DurationUnit { get; set; }

    [StringLength(10, ErrorMessage = "Nhãn khối không được vượt quá 10 ký tự")]
    public string? BlockCode { get; set; }

    [Range(0.01, double.MaxValue, ErrorMessage = "Học phí phải lớn hơn 0")]
    public decimal? DefaultFee { get; set; }

    public bool IsActive { get; set; }
}