using System;

namespace RoxyAcademy.Api.Models;

public partial class TeacherAttendance
{
    public int Id { get; set; }

    public int ScheduleId { get; set; }

    public int TeacherId { get; set; }

    public int? SubstituteTeacherId { get; set; }

    public string Status { get; set; } = null!;

    public string RoleInSession { get; set; } = "Main";

    public int MarkedBy { get; set; }

    public DateTime MarkedAt { get; set; }

    public string? Note { get; set; }

    public virtual Schedule Schedule { get; set; } = null!;

    public virtual User Teacher { get; set; } = null!;

    public virtual User? SubstituteTeacher { get; set; }

    public virtual User MarkedByUser { get; set; } = null!;
}
