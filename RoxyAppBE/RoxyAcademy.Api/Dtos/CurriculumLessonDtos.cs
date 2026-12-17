using System.ComponentModel.DataAnnotations;

namespace RoxyAcademy.Api.Dtos;

public record CurriculumCourseSummaryDto(
    int Id,
    string? CourseCode,
    string CourseName,
    string? Description,
    int? TotalSessions,
    bool IsActive,
    int ActiveLessonCount
);

public record CurriculumLessonDto(
    int Id,
    int CourseId,
    string CourseName,
    int LessonNumber,
    string Title,
    string? Content,
    string? ContentFileUrl,
    string? ContentLink,
    string? HomeworkTitle,
    string? HomeworkDescription,
    string? HomeworkFileUrl,
    string? HomeworkLink,
    bool IsActive,
    DateTime CreatedAt,
    DateTime UpdatedAt
);

public class CreateCurriculumLessonRequest
{
    [Range(1, int.MaxValue, ErrorMessage = "Vui lòng chọn khóa học hợp lệ.")]
    public int CourseId { get; set; }

    [Range(1, int.MaxValue, ErrorMessage = "Số thứ tự bài học phải lớn hơn 0.")]
    public int LessonNumber { get; set; }

    [Required(ErrorMessage = "Tiêu đề bài học là bắt buộc.")]
    [StringLength(200, ErrorMessage = "Tiêu đề bài học không được vượt quá 200 ký tự.")]
    public string Title { get; set; } = "";

    public string? Content { get; set; }

    [StringLength(500, ErrorMessage = "Đường dẫn tệp nội dung bài học không được vượt quá 500 ký tự.")]
    public string? ContentFileUrl { get; set; }

    [StringLength(500, ErrorMessage = "Liên kết nội dung bài học không được vượt quá 500 ký tự.")]
    public string? ContentLink { get; set; }

    [StringLength(200, ErrorMessage = "Tiêu đề bài tập mẫu không được vượt quá 200 ký tự.")]
    public string? HomeworkTitle { get; set; }

    public string? HomeworkDescription { get; set; }

    [StringLength(500, ErrorMessage = "Đường dẫn tệp bài tập mẫu không được vượt quá 500 ký tự.")]
    public string? HomeworkFileUrl { get; set; }

    [StringLength(500, ErrorMessage = "Liên kết bài tập mẫu không được vượt quá 500 ký tự.")]
    public string? HomeworkLink { get; set; }
}

public class UpdateCurriculumLessonRequest
{
    [Range(1, int.MaxValue, ErrorMessage = "Số thứ tự bài học phải lớn hơn 0.")]
    public int LessonNumber { get; set; }

    [Required(ErrorMessage = "Tiêu đề bài học là bắt buộc.")]
    [StringLength(200, ErrorMessage = "Tiêu đề bài học không được vượt quá 200 ký tự.")]
    public string Title { get; set; } = "";

    public string? Content { get; set; }

    [StringLength(500, ErrorMessage = "Đường dẫn tệp nội dung bài học không được vượt quá 500 ký tự.")]
    public string? ContentFileUrl { get; set; }

    [StringLength(500, ErrorMessage = "Liên kết nội dung bài học không được vượt quá 500 ký tự.")]
    public string? ContentLink { get; set; }

    [StringLength(200, ErrorMessage = "Tiêu đề bài tập mẫu không được vượt quá 200 ký tự.")]
    public string? HomeworkTitle { get; set; }

    public string? HomeworkDescription { get; set; }

    [StringLength(500, ErrorMessage = "Đường dẫn tệp bài tập mẫu không được vượt quá 500 ký tự.")]
    public string? HomeworkFileUrl { get; set; }

    [StringLength(500, ErrorMessage = "Liên kết bài tập mẫu không được vượt quá 500 ký tự.")]
    public string? HomeworkLink { get; set; }

    public bool? IsActive { get; set; }
}
