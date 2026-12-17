using System.ComponentModel.DataAnnotations;

namespace RoxyAcademy.Api.Dtos;

public class MarkTeacherAttendanceRequest
{
    [Required(ErrorMessage = "Mã buổi học là bắt buộc.")]
    public int ScheduleId { get; set; }

    [Required(ErrorMessage = "Trạng thái chấm công là bắt buộc.")]
    public string Status { get; set; } = null!;

    public int? SubstituteTeacherId { get; set; }

    [StringLength(500, ErrorMessage = "Ghi chú không vượt quá 500 ký tự.")]
    public string? Note { get; set; }
}

public class BulkTeacherAttendanceRequest
{
    [Required(ErrorMessage = "Mã buổi học là bắt buộc.")]
    public int ScheduleId { get; set; }

    [Required(ErrorMessage = "Danh sách điểm danh giáo viên là bắt buộc.")]
    public List<BulkTeacherAttendanceItemRequest> Items { get; set; } = new();
}

public class BulkTeacherAttendanceItemRequest
{
    [Required(ErrorMessage = "Mã giáo viên là bắt buộc.")]
    public int TeacherId { get; set; }

    [Required(ErrorMessage = "Vai trò trong buổi học là bắt buộc.")]
    public string RoleInSession { get; set; } = "Main"; // Main | Assistant | Substitute

    [Required(ErrorMessage = "Trạng thái điểm danh là bắt buộc.")]
    public string Status { get; set; } = "Present"; // Present | Absent

    [StringLength(500, ErrorMessage = "Ghi chú không vượt quá 500 ký tự.")]
    public string? Note { get; set; }
}

public record TeacherAttendanceDto(
    int Id,
    int ScheduleId,
    int TeacherId,
    string TeacherName,
    string RoleInSession,
    int? SubstituteTeacherId,
    string? SubstituteTeacherName,
    string Status,
    int MarkedBy,
    string MarkedByName,
    DateTime MarkedAt,
    string? Note
);

public record DailyTeacherAttendanceResponseDto(
    DateOnly Date,
    DateOnly Today,
    bool CanMark,
    List<DailyTeacherAttendanceSessionDto> Sessions
);

public record DailyTeacherAttendanceSessionDto(
    int ScheduleId,
    int ClassId,
    string ClassName,
    int BranchId,
    string BranchName,
    string? Room,
    DateOnly ScheduleDate,
    TimeOnly StartTime,
    TimeOnly EndTime,
    string Status,
    bool IsMarked,
    bool CanMark,
    string? MarkedByName,
    DateTime? MarkedAt,
    List<DailyTeacherAttendanceItemDto> Teachers
);

public record DailyTeacherAttendanceItemDto(
    int TeacherId,
    string TeacherName,
    string RoleInSession,
    string? Status,
    string? Note,
    bool IsExpected,
    int? MarkedBy,
    string? MarkedByName,
    DateTime? MarkedAt
);

public record TeacherAttendanceSummaryDto(
    int TeacherId,
    string TeacherName,
    int? BranchId,
    string BranchName,
    int MainSessions,
    int AssistantSessions,
    int SubstituteSessions,
    int TotalPresent,
    int Absent,
    int Unmarked,
    int TotalScheduled,
    int TaughtMain,
    int TaughtSubstitute
);

public record TeacherAttendanceDetailResponseDto(
    int TeacherId,
    string TeacherName,
    int? BranchId,
    string BranchName,
    int Year,
    int Month,
    int MainSessions,
    int AssistantSessions,
    int SubstituteSessions,
    int TotalPresent,
    int Absent,
    int Unmarked,
    int TotalScheduled,
    List<TeacherAttendanceSessionDetailDto> Sessions
);

public record TeacherAttendanceSessionDetailDto(
    int ScheduleId,
    int ClassId,
    string ClassName,
    string? Room,
    DateOnly ScheduleDate,
    TimeOnly StartTime,
    TimeOnly EndTime,
    string RoleInSession,
    string? Status,
    string? Note,
    string? MarkedByName,
    DateTime? MarkedAt
);
