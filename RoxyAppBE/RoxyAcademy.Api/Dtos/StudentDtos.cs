using System.ComponentModel.DataAnnotations;

namespace RoxyAcademy.Api.Dtos;

public record StudentActiveClassDto(
    int ClassId,
    string ClassName,
    string CourseName,
    string? TeacherName,
    string BranchName,
    string? BlockCode = null,
    string? BlockName = null
);

public record StudentDto(
    int Id,
    string FullName,
    DateOnly? DOB,
    string? Gender,
    int ParentId,
    string? ParentName,
    string? ParentPhone,
    int? UserId,
    int BranchId,
    string? BranchName,
    string? School,
    string? Grade,
    string? Note,
    string? AvatarUrl,
    string Status,
    DateTime CreatedAt,
    DateOnly? TrialStartDate = null,
    DateOnly? OfficialStartDate = null,
    DateOnly? ReservedDate = null,
    DateOnly? DroppedDate = null
)
{
    public IReadOnlyList<StudentActiveClassDto> ActiveClasses { get; init; } = [];
    public IReadOnlyList<string> BlockCodes { get; init; } = [];
}

public class CreateStudentRequest
{
    [Required(ErrorMessage = "Họ tên học viên là bắt buộc"), StringLength(150)]
    public string FullName { get; set; } = "";

    public DateOnly? DOB { get; set; }

    [RegularExpression("^(Male|Female|Other)$", ErrorMessage = "Giới tính chỉ nhận Male, Female hoặc Other")]
    public string? Gender { get; set; }

    public int? ParentId { get; set; }   // Phụ huynh tự tạo thì bỏ qua, hệ thống lấy theo token
    public int? BranchId { get; set; }   // Quản lý cơ sở thì bỏ qua, hệ thống lấy theo token

    [StringLength(200)] public string? School { get; set; }
    [StringLength(50)] public string? Grade { get; set; }
    [StringLength(1000)] public string? Note { get; set; }   // Chỉ nhân viên, phụ huynh gửi cũng bị bỏ qua
    [StringLength(500)] public string? AvatarUrl { get; set; }

    // Các trường dưới đây chỉ nhân viên dùng được, phụ huynh gửi cũng bị bỏ qua
    [RegularExpression("^(Active|Trial|Reserved|Dropped|NotEnrolled)$", ErrorMessage = "Trạng thái không hợp lệ")]
    public string? Status { get; set; }

    public DateOnly? TrialStartDate { get; set; }
    public DateOnly? OfficialStartDate { get; set; }
    public DateOnly? ReservedDate { get; set; }
    public DateOnly? DroppedDate { get; set; }
}

public class UpdateStudentRequest
{
    // Bắt buộc với SuperAdmin/BranchManager (kiểm tra trong controller); Parent chỉ sửa School, Grade, AvatarUrl
    [StringLength(150)]
    public string? FullName { get; set; }

    public DateOnly? DOB { get; set; }

    [RegularExpression("^(Male|Female|Other)$", ErrorMessage = "Giới tính chỉ nhận Male, Female hoặc Other")]
    public string? Gender { get; set; }

    [StringLength(200)] public string? School { get; set; }
    [StringLength(50)] public string? Grade { get; set; }
    [StringLength(500)] public string? AvatarUrl { get; set; }

    // Các trường dưới đây chỉ nhân viên dùng được, phụ huynh gửi cũng bị bỏ qua
    [StringLength(1000)] public string? Note { get; set; }   // Gửi null = xóa ghi chú

    [RegularExpression("^(Active|Trial|Reserved|Dropped|NotEnrolled|Paused|Graduated)$", ErrorMessage = "Trạng thái không hợp lệ")]
    public string? Status { get; set; }                       // null = giữ nguyên

    public DateOnly? TrialStartDate { get; set; }             // null = giữ nguyên
    public DateOnly? OfficialStartDate { get; set; }          // null = giữ nguyên
    public DateOnly? ReservedDate { get; set; }               // null = giữ nguyên
    public DateOnly? DroppedDate { get; set; }                // null = giữ nguyên

    public int? BranchId { get; set; }                        // Chỉ SuperAdmin; null = giữ nguyên

    [StringLength(150)]
    public string? ParentFullName { get; set; }               // Chỉ nhân viên; null = giữ nguyên

    [StringLength(20)]
    public string? ParentPhone { get; set; }                  // Chỉ nhân viên; null = giữ nguyên
}

public class StudentQuery
{
    public int? BranchId { get; set; }
    public int? ParentId { get; set; }
    public int? ClassId { get; set; }      // Lấy học viên đang học (Active) của một lớp
    public string? Status { get; set; }
    public string? Search { get; set; }    // Tìm theo tên học viên
    public string? BlockCode { get; set; } // Lọc theo nhãn khối (A-E hoặc unassigned)
    public string? Block { get; set; }     // Alias của BlockCode
    public int? TeacherId { get; set; }    // Lọc học viên đang học theo giáo viên phụ trách
    public string? ShiftCode { get; set; } // Lọc học viên đang học theo ca (S1, S2, C1, C2, T1, T2)
    public string? MissingField { get; set; } // parentPhone | dateOfBirth | registrationDate | any
    public string? TuitionStatus { get; set; } // paid | unpaid (kết hợp với Month)
    public string? MovementType { get; set; }  // newRegistration | newTrial | convertedToOfficial | reserved | dropped | endOfMonthActive (kết hợp với Month)
    public string? Month { get; set; }     // YYYY-MM (mặc định tháng hiện tại VN khi dùng TuitionStatus/MovementType)

    [Range(1, int.MaxValue)]
    public int Page { get; set; } = 1;

    [Range(1, 100)]
    public int PageSize { get; set; } = 20;
}

public record StudentEnrolledClassDto(
    int ClassId,
    string ClassName,
    string? BranchName,
    string? TeacherName,
    DateOnly? StartDate,
    DateOnly? EndDate,
    DateTime RegisteredAt
);