using System.ComponentModel.DataAnnotations;

namespace RoxyAcademy.Api.Dtos;

public record TuitionDto(
    int Id,
    int StudentId,
    string? StudentName,
    int? ClassId,
    string? ClassName,
    int BranchId,
    string? BranchName,
    string Title,
    decimal Amount,
    decimal TotalAmount,
    decimal Discount,
    decimal FinalAmount,
    decimal PaidAmount,
    decimal RemainingAmount,
    string Status,
    bool IsOverdue,
    DateOnly DueDate,
    bool IsCancelled,
    string? Note,
    DateTime CreatedAt,
    decimal PendingAmount = 0m,
    string FeeType = "Tuition",
    string FeeTypeName = "Học phí",
    int? ActualSessions = null,
    int? StandardSessions = null,
    string? CalculationNote = null,
    Guid? PrepaidGroupId = null,
    int? PrepaidMonths = null
);

public record TuitionFeeTypeTotalDto(
    string FeeType,
    string FeeTypeName,
    int Count,
    decimal TotalAmount,
    decimal PaidAmount,
    decimal RemainingAmount
);

public record TuitionSummaryDto(
    decimal TuitionTotal,
    decimal MaterialTotal,
    decimal UniformTotal,
    decimal OtherTotal,
    decimal TotalNetAmount,
    decimal TotalPaidAmount,
    decimal TotalRemainingAmount,
    IReadOnlyList<TuitionFeeTypeTotalDto> TotalsByFeeType
);

public record TuitionListWithSummaryDto(
    IReadOnlyList<TuitionDto> Items,
    TuitionSummaryDto Summary
);

public class CreateTuitionRequest
{
    [Required(ErrorMessage = "Mã học viên là bắt buộc")]
    public int StudentId { get; set; }

    public int? ClassId { get; set; } // Có thể null nếu đây là khoản thu ngoài (ví dụ: tiền đồng phục, giáo trình)

    [Required(ErrorMessage = "Mã cơ sở là bắt buộc")]
    public int BranchId { get; set; }

    [Required(ErrorMessage = "Tiêu đề khoản thu là bắt buộc"), StringLength(200, ErrorMessage = "Tiêu đề tối đa 200 ký tự")]
    public string Title { get; set; } = "";

    [Range(0, double.MaxValue, ErrorMessage = "Số tiền học phí phải lớn hơn hoặc bằng 0")]
    public decimal Amount { get; set; }

    [Range(0, double.MaxValue, ErrorMessage = "Số tiền giảm giá phải lớn hơn hoặc bằng 0")]
    public decimal Discount { get; set; } = 0;

    /// <summary>
    /// Nếu không truyền DueDate, hệ thống tự tính theo TuitionDueDay của cơ sở (mặc định ngày 10).
    /// </summary>
    public DateOnly? DueDate { get; set; }

    [Range(1, 12, ErrorMessage = "Tháng thu phí phải từ 1 đến 12")]
    public int? BillingMonth { get; set; }

    [Range(2000, 2100, ErrorMessage = "Năm thu phí phải từ 2000 đến 2100")]
    public int? BillingYear { get; set; }

    [StringLength(30)]
    public string? FeeType { get; set; } = "Tuition";

    [Range(0, 100, ErrorMessage = "Số buổi thực học phải >= 0")]
    public int? ActualSessions { get; set; }

    [Range(1, 100, ErrorMessage = "Số buổi chuẩn phải > 0")]
    public int? StandardSessions { get; set; }

    [StringLength(500, ErrorMessage = "Ghi chú tính toán tối đa 500 ký tự")]
    public string? CalculationNote { get; set; }

    [Range(1, 36, ErrorMessage = "Số tháng đóng trước phải từ 1 đến 36")]
    public int? PrepaidMonths { get; set; }

    [StringLength(20)]
    public string? PaymentMethod { get; set; }

    [StringLength(100)]
    public string? TransactionCode { get; set; }

    public DateTime? PaidAt { get; set; }

    [StringLength(500, ErrorMessage = "Ghi chú tối đa 500 ký tự")]
    public string? Note { get; set; }
}

public class UpdateTuitionRequest
{
    [Required(ErrorMessage = "Tiêu đề khoản thu là bắt buộc"), StringLength(200, ErrorMessage = "Tiêu đề tối đa 200 ký tự")]
    public string Title { get; set; } = "";

    [Range(0, double.MaxValue, ErrorMessage = "Số tiền học phí phải lớn hơn hoặc bằng 0")]
    public decimal Amount { get; set; }

    [Range(0, double.MaxValue, ErrorMessage = "Số tiền giảm giá phải lớn hơn hoặc bằng 0")]
    public decimal Discount { get; set; } = 0;

    [Required(ErrorMessage = "Hạn thanh toán là bắt buộc")]
    public DateOnly DueDate { get; set; }

    public bool IsCancelled { get; set; }

    [StringLength(30)]
    public string? FeeType { get; set; }

    [Range(0, 100, ErrorMessage = "Số buổi thực học phải >= 0")]
    public int? ActualSessions { get; set; }

    [Range(1, 100, ErrorMessage = "Số buổi chuẩn phải > 0")]
    public int? StandardSessions { get; set; }

    [StringLength(500, ErrorMessage = "Ghi chú tính toán tối đa 500 ký tự")]
    public string? CalculationNote { get; set; }

    [StringLength(500, ErrorMessage = "Ghi chú tối đa 500 ký tự")]
    public string? Note { get; set; }
}

public class CreatePrepaidTuitionRequest
{
    [Required(ErrorMessage = "Mã học viên là bắt buộc")]
    public int StudentId { get; set; }

    public int? ClassId { get; set; }

    [Required(ErrorMessage = "Mã cơ sở là bắt buộc")]
    public int BranchId { get; set; }

    [Range(1, 12, ErrorMessage = "Tháng bắt đầu phải từ 1 đến 12")]
    public int? StartMonth { get; set; }

    [Range(2000, 2100, ErrorMessage = "Năm bắt đầu phải từ 2000 đến 2100")]
    public int? StartYear { get; set; }

    [Required(ErrorMessage = "Số tháng đóng trước là bắt buộc")]
    [Range(1, 36, ErrorMessage = "Số tháng đóng trước phải từ 1 đến 36")]
    public int PrepaidMonths { get; set; }

    [Range(0, double.MaxValue, ErrorMessage = "Học phí mỗi tháng phải >= 0")]
    public decimal? MonthlyAmount { get; set; }

    [Range(0, double.MaxValue, ErrorMessage = "Giảm giá mỗi tháng phải >= 0")]
    public decimal DiscountPerMonth { get; set; } = 0m;

    [Required(ErrorMessage = "Phương thức thanh toán là bắt buộc")]
    [StringLength(20)]
    public string PaymentMethod { get; set; } = "Cash";

    [StringLength(100)]
    public string? TransactionCode { get; set; }

    public DateTime? PaidAt { get; set; }

    [StringLength(500)]
    public string? Note { get; set; }

    [StringLength(120)]
    public string? TitlePrefix { get; set; }
}

public record PrepaidTuitionResultDto(
    Guid PrepaidGroupId,
    int PrepaidMonths,
    decimal TotalPaidAmount,
    string Message,
    IReadOnlyList<TuitionDto> Tuitions
);
