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

public record TeacherAttendanceDto(
    int Id,
    int ScheduleId,
    int TeacherId,
    string TeacherName,
    int? SubstituteTeacherId,
    string? SubstituteTeacherName,
    string Status,
    int MarkedBy,
    string MarkedByName,
    DateTime MarkedAt,
    string? Note
);

public record TeacherAttendanceSummaryDto(
    int TeacherId,
    string TeacherName,
    string BranchName,
    int TaughtMain,
    int TaughtSubstitute,
    int Absent,
    int Unmarked,
    int TotalScheduled
);
