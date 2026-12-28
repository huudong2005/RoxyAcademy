namespace RoxyAcademy.Api.Dtos;

public record MonthlyReportDto(
    string Month,
    int? BranchId,
    string BranchScopeLabel,
    DateTime GeneratedAtVn,
    MonthlyReportActiveStudentsDto ActiveStudents,
    MonthlyReportMovementsDto Movements,
    MonthlyReportRevenueDto Revenue,
    MonthlyReportMissingDataDto MissingData
);

public record MonthlyReportActiveStudentsDto(
    int TotalActiveDistinctStudents,
    IReadOnlyList<MonthlyReportBlockStatDto> ByBlock,
    IReadOnlyList<MonthlyReportTeacherStatDto> ByTeacher,
    IReadOnlyList<MonthlyReportShiftStatDto> ByShift
);

public record MonthlyReportBlockStatDto(
    string BlockCode,
    string BlockName,
    int StudentCount
);

public record MonthlyReportTeacherStatDto(
    int? TeacherId,
    string TeacherName,
    int StudentCount,
    int ClassCount
);

public record MonthlyReportShiftStatDto(
    string ShiftCode,
    string ShiftName,
    string TimeRange,
    int StudentCount
);

public record MonthlyReportMovementsDto(
    int NewRegistrationsCount,
    int NewTrialCount,
    int ConvertedToOfficialCount,
    decimal TrialConversionRate,
    int ReservedCount,
    int DroppedCount,
    int EndOfMonthActiveCount
);

public record MonthlyReportRevenueDto(
    decimal TotalAmount,
    decimal PaidAmount,
    decimal RemainingAmount,
    int TotalCount,
    int PaidStudentCount,
    int UnpaidStudentCount,
    IReadOnlyList<MonthlyReportRevenueByTypeDto> ByFeeType
);

public record MonthlyReportRevenueByTypeDto(
    string FeeType,
    string FeeTypeName,
    decimal TotalAmount,
    decimal PaidAmount,
    decimal RemainingAmount,
    int Count
);

public record MonthlyReportMissingDataDto(
    int MissingParentPhoneCount,
    int MissingDateOfBirthCount,
    int MissingRegistrationDateCount,
    int TotalStudentsWithMissingData,
    IReadOnlyList<MonthlyReportMissingStudentDto> MissingDataStudents
);

public record MonthlyReportMissingStudentDto(
    int StudentId,
    string FullName,
    int BranchId,
    string BranchName,
    string Status,
    IReadOnlyList<string> MissingFields
);
