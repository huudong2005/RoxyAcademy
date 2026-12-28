namespace RoxyAcademy.Api.Dtos;

public record DashboardSummaryDto(
    DashboardOverviewDto Overview,
    DashboardTuitionDto? Tuition,
    DashboardTodayAttendanceDto TodayAttendance,
    List<DashboardTodayScheduleDto> TodaySchedules,
    DashboardBlockStatsResponseDto? BlockStats = null,
    DashboardStudentMovementsDto? StudentMovements = null
);

public record DashboardOverviewDto(
    int ActiveStudents,
    int OngoingClasses,
    int UpcomingClasses,
    int? ActiveTeachers,
    int PendingLeaveRequests
);

public record DashboardTuitionDto(
    int Month,
    int Year,
    decimal TotalExpected,
    decimal TotalPaid,
    decimal TotalRemaining,
    int OverdueTuitionCount,
    decimal OverdueTuitionAmount
);

public record DashboardTodayAttendanceDto(
    string Date,
    int TotalExpected,
    int Present,
    int Late,
    int ExcusedAbsent,
    int UnexcusedAbsent
);

public record DashboardTodayScheduleDto(
    int Id,
    int ClassId,
    string ClassName,
    int BranchId,
    string BranchName,
    string? Room,
    string StartTime,
    string EndTime,
    int? TeacherId,
    string? TeacherName,
    bool IsSubstitute,
    string Status
);

public record DashboardBlockStatDto(
    string BlockCode,
    string BlockName,
    int StudentCount
);

public record DashboardBlockStatsResponseDto(
    IReadOnlyList<DashboardBlockStatDto> Blocks,
    int UnassignedStudentCount,
    int TotalDistinctStudents
);

public record DashboardStudentStatusCountsDto(
    int Active,
    int Trial,
    int Reserved,
    int Dropped,
    int NotEnrolled
);

public record DashboardStudentMovementsDto(
    string Month,
    DashboardStudentStatusCountsDto StatusCounts,
    int NewTrialCount,
    int ConvertedToOfficialCount,
    decimal TrialConversionRate,
    int ReservedCount,
    int DroppedCount
);
