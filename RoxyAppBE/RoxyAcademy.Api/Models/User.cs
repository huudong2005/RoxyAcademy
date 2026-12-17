using System;
using System.Collections.Generic;

namespace RoxyAcademy.Api.Models;

public partial class User
{
    public int Id { get; set; }

    public string PhoneNumber { get; set; } = null!;

    public string? PasswordHash { get; set; }

    public string FullName { get; set; } = null!;

    public string? Email { get; set; }

    public string? AvatarUrl { get; set; }

    public string Role { get; set; } = null!;

    public string? Position { get; set; }

    public int? BranchId { get; set; }

    public string? ZaloId { get; set; }

    public string PreferredLanguage { get; set; } = null!;

    public bool IsActive { get; set; }

    public DateTime? LastLoginAt { get; set; }

    public DateTime CreatedAt { get; set; }

    public DateTime? UpdatedAt { get; set; }

    public virtual ICollection<Attendance> Attendances { get; set; } = new List<Attendance>();

    public virtual Branch? Branch { get; set; }

    public virtual ICollection<Class> Classes { get; set; } = new List<Class>();

    public virtual ICollection<Class> AssistantClasses { get; set; } = new List<Class>();

    public virtual ICollection<CourseRegistrationRequest> CourseRegistrationRequests { get; set; } = new List<CourseRegistrationRequest>();

    public virtual ICollection<Grade> Grades { get; set; } = new List<Grade>();

    public virtual ICollection<Holiday> Holidays { get; set; } = new List<Holiday>();

    public virtual ICollection<Homework> Homeworks { get; set; } = new List<Homework>();

    public virtual ICollection<LeaveRequest> LeaveRequestRequestedByNavigations { get; set; } = new List<LeaveRequest>();

    public virtual ICollection<LeaveRequest> LeaveRequestReviewedByNavigations { get; set; } = new List<LeaveRequest>();

    public virtual ICollection<LeaveRequest> LeaveRequestUsers { get; set; } = new List<LeaveRequest>();

    public virtual ICollection<LeaveRequest> LeaveRequestStaffs { get; set; } = new List<LeaveRequest>();

    public virtual ICollection<LessonProgress> LessonProgresses { get; set; } = new List<LessonProgress>();

    public virtual ICollection<Message> MessageReceivers { get; set; } = new List<Message>();

    public virtual ICollection<Message> MessageSenders { get; set; } = new List<Message>();

    public virtual ICollection<MonthlyEvaluation> MonthlyEvaluations { get; set; } = new List<MonthlyEvaluation>();

    public virtual ICollection<Newsfeed> Newsfeeds { get; set; } = new List<Newsfeed>();

    public virtual ICollection<Notification> Notifications { get; set; } = new List<Notification>();

    public virtual ICollection<Payment> Payments { get; set; } = new List<Payment>();

    public virtual ICollection<Schedule> Schedules { get; set; } = new List<Schedule>();

    public virtual ICollection<SessionEvaluation> SessionEvaluations { get; set; } = new List<SessionEvaluation>();

    public virtual ICollection<StudentClass> StudentClasses { get; set; } = new List<StudentClass>();

    public virtual ICollection<Student> StudentUserNavigations { get; set; } = new List<Student>();

    public virtual ICollection<Student> StudentUsers { get; set; } = new List<Student>();

    public virtual ICollection<TeacherAttendance> TeacherAttendanceTeachers { get; set; } = new List<TeacherAttendance>();

    public virtual ICollection<TeacherAttendance> TeacherAttendanceSubstitutes { get; set; } = new List<TeacherAttendance>();

    public virtual ICollection<TeacherAttendance> TeacherAttendanceMarkedBys { get; set; } = new List<TeacherAttendance>();

    public virtual ICollection<StaffDailyAttendance> StaffDailyAttendanceUsers { get; set; } = new List<StaffDailyAttendance>();

    public virtual ICollection<StaffDailyAttendance> StaffDailyAttendanceMarkedBys { get; set; } = new List<StaffDailyAttendance>();
}
