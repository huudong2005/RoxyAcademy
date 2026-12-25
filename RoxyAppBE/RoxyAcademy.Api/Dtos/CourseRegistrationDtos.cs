using System.ComponentModel.DataAnnotations;

namespace RoxyAcademy.Api.Dtos;

public class CreateCourseRegistrationRequest
{
    [Required(ErrorMessage = "Họ tên phụ huynh là bắt buộc.")]
    [StringLength(150, ErrorMessage = "Họ tên phụ huynh không vượt quá 150 ký tự.")]
    public string ParentName { get; set; } = null!;

    [Required(ErrorMessage = "Số điện thoại phụ huynh là bắt buộc.")]
    [StringLength(20, ErrorMessage = "Số điện thoại phụ huynh không vượt quá 20 ký tự.")]
    public string ParentPhone { get; set; } = null!;

    [Required(ErrorMessage = "Họ tên học viên là bắt buộc.")]
    [StringLength(150, ErrorMessage = "Họ tên học viên không vượt quá 150 ký tự.")]
    public string StudentName { get; set; } = null!;

    public DateOnly? StudentDob { get; set; }

    [StringLength(50, ErrorMessage = "Khối lớp không vượt quá 50 ký tự.")]
    public string? StudentGrade { get; set; }

    [StringLength(20, ErrorMessage = "Giới tính học viên không vượt quá 20 ký tự.")]
    public string? StudentGender { get; set; }

    [Range(1, int.MaxValue, ErrorMessage = "Vui lòng chọn khóa học hợp lệ.")]
    public int CourseId { get; set; }

    [Range(1, int.MaxValue, ErrorMessage = "Vui lòng chọn cơ sở hợp lệ.")]
    public int BranchId { get; set; }

    [StringLength(1000, ErrorMessage = "Ghi chú không vượt quá 1000 ký tự.")]
    public string? Note { get; set; }
}

public class UpdateCourseRegistrationStatusRequest
{
    [Required(ErrorMessage = "Trạng thái là bắt buộc.")]
    public string Status { get; set; } = null!;
}

public record CourseRegistrationDto(
    int Id,
    int ParentUserId,
    string ParentName,
    string ParentPhone,
    string StudentName,
    DateOnly? StudentDob,
    int CourseId,
    string CourseName,
    int BranchId,
    string BranchName,
    string? Note,
    string Status,
    DateTime CreatedAt,
    string? CourseImageUrl = null,
    string? CourseIntroduction = null,
    string? CourseContent = null,
    string? StudentGrade = null,
    string? StudentGender = null,
    int? StudentId = null,
    bool StudentCreated = false
);
