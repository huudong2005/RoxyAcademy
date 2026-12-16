using System;

namespace RoxyAcademy.Api.Models;

public partial class SessionEvaluation
{
    public int Id { get; set; }

    public int ScheduleId { get; set; }

    public int StudentId { get; set; }

    public int Stars { get; set; }

    public string? Comment { get; set; }

    public int TeacherId { get; set; }

    public DateTime CreatedAt { get; set; }

    public DateTime UpdatedAt { get; set; }

    public virtual Schedule Schedule { get; set; } = null!;

    public virtual Student Student { get; set; } = null!;

    public virtual User Teacher { get; set; } = null!;
}
