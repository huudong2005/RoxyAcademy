using System.ComponentModel.DataAnnotations;

namespace RoxyAcademy.Api.Dtos;

public record EvaluationDto(
    int Id,
    int StudentClassId,
    int StudentId,
    string StudentName,
    int ClassId,
    string ClassName,
    int TeacherId,
    string TeacherName,
    int Year,
    int Month,
    string? Achievements,
    string? Improvements,
    string Status,
    DateTime CreatedAt,
    DateTime UpdatedAt
);

public class CreateEvaluationRequest
{
    [Required]
    public int StudentClassId { get; set; }

    [Required]
    public int Year { get; set; }

    [Required]
    public int Month { get; set; }

    [StringLength(2000)]
    public string? Achievements { get; set; }

    [StringLength(2000)]
    public string? Improvements { get; set; }

    public bool Submit { get; set; }
}

public class UpdateEvaluationRequest
{
    [StringLength(2000)]
    public string? Achievements { get; set; }

    [StringLength(2000)]
    public string? Improvements { get; set; }

    public bool? Submit { get; set; }
}

public record ClassStudentEvaluationDto(
    int StudentClassId,
    int StudentId,
    string StudentName,
    EvaluationDto? Evaluation
);
