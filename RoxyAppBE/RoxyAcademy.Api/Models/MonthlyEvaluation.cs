using System;

namespace RoxyAcademy.Api.Models;

public partial class MonthlyEvaluation
{
    public int Id { get; set; }

    public int StudentClassId { get; set; }

    public int TeacherId { get; set; }

    public int Year { get; set; }

    public int Month { get; set; }

    public string? Achievements { get; set; }

    public string? Improvements { get; set; }

    public string Status { get; set; } = "Draft";

    public DateTime CreatedAt { get; set; }

    public DateTime UpdatedAt { get; set; }

    public virtual StudentClass StudentClass { get; set; } = null!;

    public virtual User Teacher { get; set; } = null!;
}
