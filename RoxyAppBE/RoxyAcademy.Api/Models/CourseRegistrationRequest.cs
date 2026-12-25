using System;
using System.ComponentModel.DataAnnotations;

namespace RoxyAcademy.Api.Models;

public partial class CourseRegistrationRequest
{
    public int Id { get; set; }

    public int ParentUserId { get; set; }

    public string ParentName { get; set; } = null!;

    public string ParentPhone { get; set; } = null!;

    public string StudentName { get; set; } = null!;

    public DateOnly? StudentDob { get; set; }

    [StringLength(50)]
    public string? StudentGrade { get; set; }

    [StringLength(20)]
    public string? StudentGender { get; set; }

    public int CourseId { get; set; }

    public int BranchId { get; set; }

    public string? Note { get; set; }

    public string Status { get; set; } = "New";

    public DateTime CreatedAt { get; set; }

    public virtual User ParentUser { get; set; } = null!;

    public virtual Course Course { get; set; } = null!;

    public virtual Branch Branch { get; set; } = null!;
}
