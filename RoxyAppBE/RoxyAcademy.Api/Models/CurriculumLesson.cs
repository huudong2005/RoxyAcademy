using System;
using System.Collections.Generic;

namespace RoxyAcademy.Api.Models;

public partial class CurriculumLesson
{
    public int Id { get; set; }

    public int CourseId { get; set; }

    public int LessonNumber { get; set; }

    public string Title { get; set; } = null!;

    public string? Content { get; set; }

    public string? ContentFileUrl { get; set; }

    public string? ContentLink { get; set; }

    public string? HomeworkTitle { get; set; }

    public string? HomeworkDescription { get; set; }

    public string? HomeworkFileUrl { get; set; }

    public string? HomeworkLink { get; set; }

    public bool IsActive { get; set; } = true;

    public DateTime CreatedAt { get; set; }

    public DateTime UpdatedAt { get; set; }

    public virtual Course Course { get; set; } = null!;

    public virtual ICollection<Homework> Homeworks { get; set; } = new List<Homework>();
}
