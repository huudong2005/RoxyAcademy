using System;

namespace RoxyAcademy.Api.Models;

public partial class StaffDailyAttendance
{
    public int Id { get; set; }

    public int UserId { get; set; }

    public DateOnly WorkDate { get; set; }

    public string Status { get; set; } = null!;

    public string? Note { get; set; }

    public int MarkedBy { get; set; }

    public DateTime CreatedAt { get; set; }

    public DateTime UpdatedAt { get; set; }

    public virtual User User { get; set; } = null!;

    public virtual User MarkedByUser { get; set; } = null!;
}
