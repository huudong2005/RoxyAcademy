using System.ComponentModel.DataAnnotations;

namespace RoxyAcademy.Api.Dtos;

// Lấy thêm Tên Khóa, Tên Cơ sở, Tên Giáo viên và Sĩ số hiện tại để Web Admin dễ hiển thị
public record ClassDto(
    int Id,
    string ClassName,
    int CourseId,
    string? CourseName,
    int TeacherId,
    string? TeacherName,
    int BranchId,
    string? BranchName,
    string ClassType,
    int? MaxStudents,
    DateOnly? StartDate,
    DateOnly? EndDate,
    decimal? TuitionFee,
    bool IsOpenForRegistration,
    string Status,
    string? Note,
    DateTime CreatedAt,
    int ActiveStudentsCount = 0,
    string? ScheduleDays = null,
    string? ScheduleShift = null,
    string? Room = null,
    string? WeekendShift = null,
    int? AssistantTeacherId = null,
    string? AssistantTeacherName = null
);

public class CreateClassRequest
{
    [Required(ErrorMessage = "Tên lớp học là bắt buộc"), StringLength(100)]
    public string ClassName { get; set; } = "";

    [Required]
    public int CourseId { get; set; }

    [Required]
    public int TeacherId { get; set; }

    public int? AssistantTeacherId { get; set; }

    [Required]
    public int BranchId { get; set; }

    [Required, StringLength(50)]
    public string ClassType { get; set; } = "Group"; // Khớp CK_Classes_Type IN ('Group','OneToOne')

    [Range(1, 100, ErrorMessage = "Số học viên tối đa không hợp lệ")]
    public int? MaxStudents { get; set; }

    public DateOnly? StartDate { get; set; }
    public DateOnly? EndDate { get; set; }

    [Range(0, double.MaxValue, ErrorMessage = "Học phí không hợp lệ")]
    public decimal? TuitionFee { get; set; }

    [StringLength(500)]
    public string? Note { get; set; }

    [StringLength(20, ErrorMessage = "Ngày học mẫu không vượt quá 20 ký tự")]
    public string? ScheduleDays { get; set; }

    [StringLength(10, ErrorMessage = "Ca học không vượt quá 10 ký tự")]
    public string? ScheduleShift { get; set; }

    [StringLength(10, ErrorMessage = "Ca học cuối tuần không vượt quá 10 ký tự")]
    public string? WeekendShift { get; set; }

    [StringLength(50, ErrorMessage = "Phòng học không vượt quá 50 ký tự")]
    public string? Room { get; set; }
}

public class UpdateClassRequest : CreateClassRequest
{
    public bool IsOpenForRegistration { get; set; }

    [Required, StringLength(50)]
    public string Status { get; set; } = "";
}