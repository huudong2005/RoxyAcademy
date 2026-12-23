using System.ComponentModel.DataAnnotations;

namespace RoxyAcademy.Api.Dtos;

public record ScheduleStudentEvaluationDto(
    int StudentId,
    string StudentName,
    string? AttendanceStatus,
    int? Stars,
    string? Comment,
    int? TeacherId,
    string? TeacherName,
    DateTime? UpdatedAt
);

public class BulkSessionEvaluationItemRequest
{
    [Range(1, int.MaxValue, ErrorMessage = "Mã học viên không hợp lệ.")]
    public int StudentId { get; set; }

    public int? Stars { get; set; }

    [StringLength(1000, ErrorMessage = "Nhận xét không vượt quá 1000 ký tự.")]
    public string? Comment { get; set; }
}

public class BulkSessionEvaluationRequest
{
    [Range(1, int.MaxValue, ErrorMessage = "Mã buổi học không hợp lệ.")]
    public int ScheduleId { get; set; }

    [Required(ErrorMessage = "Danh sách đánh giá sao là bắt buộc.")]
    public List<BulkSessionEvaluationItemRequest> Items { get; set; } = [];
}

public record ClassMonthlyStudentEvaluationDto(
    int StudentId,
    string StudentName,
    int TotalStars,
    int EvaluatedSessions,
    double AverageStars
);

public record ClassMonthlyEvaluationDto(
    int ClassId,
    string ClassName,
    int Year,
    int Month,
    List<ClassMonthlyStudentEvaluationDto> Students
);

public record MonthlyClassEvaluationOverviewItemDto(
    int ClassId,
    string ClassName,
    int BranchId,
    string BranchName,
    int? TeacherId,
    string? TeacherName,
    int StudentCount,
    int TotalStars,
    int EvaluatedSessionCount,
    double AverageStars,
    int? TopStudentId,
    string? TopStudentName,
    int TopStudentStars
);

public record MonthlyEvaluationOverviewDto(
    int Year,
    int Month,
    List<MonthlyClassEvaluationOverviewItemDto> Classes
);

public record StudentSessionEvaluationItemDto(
    int Id,
    int ScheduleId,
    DateOnly StudyDate,
    TimeOnly StartTime,
    TimeOnly EndTime,
    int ClassId,
    string ClassName,
    int Stars,
    string? Comment,
    int TeacherId,
    string? TeacherName,
    DateTime UpdatedAt
);

public record StudentMonthlyEvaluationDto(
    int StudentId,
    string StudentName,
    int Year,
    int Month,
    int TotalStars,
    int EvaluatedSessions,
    double AverageStars,
    List<StudentSessionEvaluationItemDto> Sessions
);
