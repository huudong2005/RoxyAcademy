using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;
using RoxyAcademy.Api.Dtos;

namespace RoxyAcademy.Api.Services;

public interface IMonthlyReportPdfService
{
    byte[] GenerateMonthlyReportPdf(MonthlyReportDto report);
}

public class MonthlyReportPdfService : IMonthlyReportPdfService
{
    private const string FontFamilyName = "Arial";
    private const string PrimaryColor = "#1E3A5F";
    private const string BorderColor = "#CBD5E1";
    private const string HeaderBgColor = "#EEF2F6";
    private const string TotalBgColor = "#F1F5F9";
    private const string InfoBgColor = "#F8FAFC";

    static MonthlyReportPdfService()
    {
        PdfFontHelper.EnsureInitialized();
    }

    public byte[] GenerateMonthlyReportPdf(MonthlyReportDto report)
    {
        var document = Document.Create(container =>
        {
            container.Page(page =>
            {
                page.Size(PageSizes.A4);
                page.Margin(26);
                page.DefaultTextStyle(x => x.FontFamily(FontFamilyName).FontSize(9f).FontColor("#1E293B"));

                page.Header().Element(c => ComposeHeader(c, report));
                page.Content().Element(c => ComposeContent(c, report));
                page.Footer().Element(c => ComposeFooter(c, report));
            });
        });

        return document.GeneratePdf();
    }

    private static void ComposeHeader(IContainer container, MonthlyReportDto report)
    {
        container.PaddingBottom(10).Column(col =>
        {
            col.Item().Row(row =>
            {
                row.RelativeItem().Column(left =>
                {
                    left.Item().Text("ROXY ACADEMY")
                        .FontSize(15)
                        .Bold()
                        .FontColor(PrimaryColor);
                    left.Item().Text("Trung tâm Giáo dục Kỹ năng & Nghệ thuật")
                        .FontSize(8.5f)
                        .FontColor("#64748B");
                });

                row.RelativeItem(1.5f).AlignRight().Column(right =>
                {
                    right.Item().AlignRight().Text($"BÁO CÁO THỐNG KÊ THÁNG {FormatMonthLabel(report.Month)}")
                        .FontSize(12.5f)
                        .Bold()
                        .FontColor(PrimaryColor);
                    right.Item().AlignRight().Text($"Cơ sở: {report.BranchScopeLabel}")
                        .FontSize(9)
                        .Bold()
                        .FontColor("#334155");
                    right.Item().AlignRight().Text($"Ngày xuất: {report.GeneratedAtVn:dd/MM/yyyy HH:mm}")
                        .FontSize(8.5f)
                        .FontColor("#64748B");
                });
            });

            col.Item().PaddingTop(6).LineHorizontal(1.2f).LineColor(PrimaryColor);
        });
    }

    private static void ComposeContent(IContainer container, MonthlyReportDto report)
    {
        container.Column(col =>
        {
            col.Spacing(12);

            col.Item().Element(c => ComposeMovementsSection(c, report));
            col.Item().Element(c => ComposeBlockAndShiftSection(c, report));
            col.Item().Element(c => ComposeTeacherSection(c, report));
            col.Item().Element(c => ComposeRevenueSection(c, report));
            col.Item().Element(c => ComposeMissingDataSection(c, report));
        });
    }

    private static void ComposeMovementsSection(IContainer container, MonthlyReportDto report)
    {
        var m = report.Movements;
        container.ShowEntire().Column(col =>
        {
            col.Spacing(5);
            col.Item().Element(c => SectionTitle(c, "1. TỔNG QUAN & BIẾN ĐỘNG HỌC VIÊN TRONG THÁNG"));

            col.Item().Table(table =>
            {
                table.ColumnsDefinition(columns =>
                {
                    columns.RelativeColumn(2.2f);
                    columns.ConstantColumn(90);
                    columns.RelativeColumn(2.2f);
                    columns.ConstantColumn(90);
                });

                AddKvRow(table, "Học viên đang học theo lớp (distinct)", report.ActiveStudents.TotalActiveDistinctStudents.ToString("N0"),
                    "Học viên cuối tháng", m.EndOfMonthActiveCount.ToString("N0"));
                AddKvRow(table, "Đăng ký mới trong tháng", m.NewRegistrationsCount.ToString("N0"),
                    "Học thử mới trong tháng", m.NewTrialCount.ToString("N0"));
                AddKvRow(table, "Học thử chuyển chính thức", m.ConvertedToOfficialCount.ToString("N0"),
                    "Tỉ lệ chuyển đổi học thử", $"{m.TrialConversionRate:0.#}%");
                AddKvRow(table, "Bảo lưu trong tháng", m.ReservedCount.ToString("N0"),
                    "Nghỉ học trong tháng", m.DroppedCount.ToString("N0"));
            });
        });
    }

    private static void ComposeBlockAndShiftSection(IContainer container, MonthlyReportDto report)
    {
        container.ShowEntire().Column(col =>
        {
            col.Spacing(5);
            col.Item().Element(c => SectionTitle(c, $"2. HỌC VIÊN ĐANG HỌC THEO KHỐI & CA HỌC (Tổng distinct: {report.ActiveStudents.TotalActiveDistinctStudents:N0})"));

            col.Item().Row(row =>
            {
                row.Spacing(10);

                row.RelativeItem().Table(table =>
                {
                    table.ColumnsDefinition(columns =>
                    {
                        columns.ConstantColumn(48);
                        columns.RelativeColumn();
                        columns.ConstantColumn(58);
                    });

                    table.Header(header =>
                    {
                        header.Cell().Element(HeaderCellStyle).AlignCenter().Text("Khối").Bold();
                        header.Cell().Element(HeaderCellStyle).Text("Tên khối").Bold();
                        header.Cell().Element(HeaderCellStyle).AlignRight().Text("Số HV").Bold();
                    });

                    foreach (var b in report.ActiveStudents.ByBlock)
                    {
                        table.Cell().Element(BodyCellStyle).AlignCenter().Text(b.BlockCode == "Unassigned" ? "-" : b.BlockCode).Bold();
                        table.Cell().Element(BodyCellStyle).Text(b.BlockName);
                        table.Cell().Element(BodyCellStyle).AlignRight().Text(b.StudentCount.ToString("N0"));
                    }
                });

                row.RelativeItem().Table(table =>
                {
                    table.ColumnsDefinition(columns =>
                    {
                        columns.ConstantColumn(36);
                        columns.RelativeColumn();
                        columns.ConstantColumn(74);
                        columns.ConstantColumn(52);
                    });

                    table.Header(header =>
                    {
                        header.Cell().Element(HeaderCellStyle).AlignCenter().Text("Ca").Bold();
                        header.Cell().Element(HeaderCellStyle).Text("Tên ca").Bold();
                        header.Cell().Element(HeaderCellStyle).AlignCenter().Text("Giờ học").Bold();
                        header.Cell().Element(HeaderCellStyle).AlignRight().Text("Số HV").Bold();
                    });

                    foreach (var s in report.ActiveStudents.ByShift)
                    {
                        table.Cell().Element(BodyCellStyle).AlignCenter().Text(s.ShiftCode).Bold();
                        table.Cell().Element(BodyCellStyle).Text(s.ShiftName);
                        table.Cell().Element(BodyCellStyle).AlignCenter().Text(s.TimeRange);
                        table.Cell().Element(BodyCellStyle).AlignRight().Text(s.StudentCount.ToString("N0"));
                    }
                });
            });
        });
    }

    private static void ComposeTeacherSection(IContainer container, MonthlyReportDto report)
    {
        var teachers = report.ActiveStudents.ByTeacher;
        container.Column(col =>
        {
            col.Spacing(5);
            col.Item().Element(c => SectionTitle(c, "3. HỌC VIÊN ĐANG HỌC THEO GIÁO VIÊN PHỤ TRÁCH"));

            col.Item().Table(table =>
            {
                table.ColumnsDefinition(columns =>
                {
                    columns.ConstantColumn(32);
                    columns.RelativeColumn();
                    columns.ConstantColumn(80);
                    columns.ConstantColumn(100);
                });

                table.Header(header =>
                {
                    header.Cell().Element(HeaderCellStyle).AlignCenter().Text("STT").Bold();
                    header.Cell().Element(HeaderCellStyle).Text("Giáo viên").Bold();
                    header.Cell().Element(HeaderCellStyle).AlignRight().Text("Số lớp").Bold();
                    header.Cell().Element(HeaderCellStyle).AlignRight().Text("Số học viên (distinct)").Bold();
                });

                if (teachers.Count == 0)
                {
                    table.Cell().ColumnSpan(4).Element(BodyCellStyle).AlignCenter()
                        .Text("Không có dữ liệu học viên theo giáo viên trong tháng này.")
                        .Italic()
                        .FontColor("#64748B");
                }
                else
                {
                    for (var i = 0; i < teachers.Count; i++)
                    {
                        var t = teachers[i];
                        table.Cell().Element(BodyCellStyle).AlignCenter().Text((i + 1).ToString());
                        table.Cell().Element(BodyCellStyle).Text(t.TeacherName);
                        table.Cell().Element(BodyCellStyle).AlignRight().Text(t.ClassCount.ToString("N0"));
                        table.Cell().Element(BodyCellStyle).AlignRight().Text(t.StudentCount.ToString("N0")).Bold();
                    }
                }
            });
        });
    }

    private static void ComposeRevenueSection(IContainer container, MonthlyReportDto report)
    {
        var rev = report.Revenue;
        container.ShowEntire().Column(col =>
        {
            col.Spacing(5);
            col.Item().Element(c => SectionTitle(c, "4. DOANH THU THEO THÁNG (TÁCH 4 LOẠI KHOẢN THU)"));

            col.Item().Background(InfoBgColor).Border(0.6f).BorderColor(BorderColor).Padding(6).Row(row =>
            {
                row.RelativeItem().Text($"Học viên đã đóng đủ: {rev.PaidStudentCount:N0}")
                    .Bold().FontColor("#15803D");
                row.RelativeItem().AlignRight().Text($"Học viên chưa đóng / còn nợ: {rev.UnpaidStudentCount:N0}")
                    .Bold().FontColor(rev.UnpaidStudentCount > 0 ? "#B91C1C" : "#15803D");
            });

            col.Item().Table(table =>
            {
                table.ColumnsDefinition(columns =>
                {
                    columns.RelativeColumn(1.4f);
                    columns.ConstantColumn(66);
                    columns.ConstantColumn(105);
                    columns.ConstantColumn(105);
                    columns.ConstantColumn(105);
                });

                table.Header(header =>
                {
                    header.Cell().Element(HeaderCellStyle).Text("Loại khoản thu").Bold();
                    header.Cell().Element(HeaderCellStyle).AlignCenter().Text("Số khoản").Bold();
                    header.Cell().Element(HeaderCellStyle).AlignRight().Text("Phải thu").Bold();
                    header.Cell().Element(HeaderCellStyle).AlignRight().Text("Đã thu").Bold();
                    header.Cell().Element(HeaderCellStyle).AlignRight().Text("Còn nợ").Bold();
                });

                foreach (var item in rev.ByFeeType)
                {
                    table.Cell().Element(BodyCellStyle).Text(item.FeeTypeName).Bold();
                    table.Cell().Element(BodyCellStyle).AlignCenter().Text(item.Count.ToString("N0"));
                    table.Cell().Element(BodyCellStyle).AlignRight().Text(FormatCurrency(item.TotalAmount));
                    table.Cell().Element(BodyCellStyle).AlignRight().Text(FormatCurrency(item.PaidAmount)).FontColor("#15803D");
                    table.Cell().Element(BodyCellStyle).AlignRight().Text(FormatCurrency(item.RemainingAmount))
                        .FontColor(item.RemainingAmount > 0m ? "#B91C1C" : "#15803D");
                }

                table.Cell().Element(TotalCellStyle).Text("Tổng cộng").Bold().FontColor(PrimaryColor);
                table.Cell().Element(TotalCellStyle).AlignCenter().Text(rev.TotalCount.ToString("N0")).Bold();
                table.Cell().Element(TotalCellStyle).AlignRight().Text(FormatCurrency(rev.TotalAmount)).Bold();
                table.Cell().Element(TotalCellStyle).AlignRight().Text(FormatCurrency(rev.PaidAmount)).Bold().FontColor("#15803D");
                table.Cell().Element(TotalCellStyle).AlignRight().Text(FormatCurrency(rev.RemainingAmount)).Bold()
                    .FontColor(rev.RemainingAmount > 0m ? "#B91C1C" : "#15803D");
            });
        });
    }

    private static void ComposeMissingDataSection(IContainer container, MonthlyReportDto report)
    {
        var md = report.MissingData;
        container.Column(col =>
        {
            col.Spacing(5);
            col.Item().Element(c => SectionTitle(c, "5. CẢNH BÁO THIẾU DỮ LIỆU HỌC VIÊN"));

            col.Item().Background(InfoBgColor).Border(0.6f).BorderColor(BorderColor).Padding(6).Row(row =>
            {
                row.RelativeItem().Text($"Thiếu SĐT phụ huynh: {md.MissingParentPhoneCount:N0}").Bold();
                row.RelativeItem().AlignCenter().Text($"Thiếu ngày sinh: {md.MissingDateOfBirthCount:N0}").Bold();
                row.RelativeItem().AlignRight().Text($"Thiếu ngày đăng ký: {md.MissingRegistrationDateCount:N0}").Bold();
            });

            col.Item().Table(table =>
            {
                table.ColumnsDefinition(columns =>
                {
                    columns.ConstantColumn(30);
                    columns.RelativeColumn(1.4f);
                    columns.RelativeColumn(1.1f);
                    columns.ConstantColumn(72);
                    columns.RelativeColumn(1.4f);
                });

                table.Header(header =>
                {
                    header.Cell().Element(HeaderCellStyle).AlignCenter().Text("STT").Bold();
                    header.Cell().Element(HeaderCellStyle).Text("Họ tên học viên").Bold();
                    header.Cell().Element(HeaderCellStyle).Text("Cơ sở").Bold();
                    header.Cell().Element(HeaderCellStyle).AlignCenter().Text("Trạng thái").Bold();
                    header.Cell().Element(HeaderCellStyle).Text("Trường dữ liệu thiếu").Bold();
                });

                if (md.MissingDataStudents.Count == 0)
                {
                    table.Cell().ColumnSpan(5).Element(BodyCellStyle).AlignCenter()
                        .Text("Không có học viên nào bị thiếu dữ liệu.")
                        .Italic()
                        .FontColor("#15803D");
                }
                else
                {
                    for (var i = 0; i < md.MissingDataStudents.Count; i++)
                    {
                        var st = md.MissingDataStudents[i];
                        var missingLabels = string.Join(", ", st.MissingFields.Select(MapMissingFieldLabel));
                        table.Cell().Element(BodyCellStyle).AlignCenter().Text((i + 1).ToString());
                        table.Cell().Element(BodyCellStyle).Text(st.FullName);
                        table.Cell().Element(BodyCellStyle).Text(st.BranchName);
                        table.Cell().Element(BodyCellStyle).AlignCenter().Text(MapStatusLabel(st.Status));
                        table.Cell().Element(BodyCellStyle).Text(missingLabels).FontColor("#B91C1C");
                    }
                }
            });
        });
    }

    private static void AddKvRow(TableDescriptor table, string k1, string v1, string k2, string v2)
    {
        table.Cell().Element(BodyCellStyle).Background(InfoBgColor).Text(k1);
        table.Cell().Element(BodyCellStyle).AlignRight().Text(v1).Bold().FontColor(PrimaryColor);
        table.Cell().Element(BodyCellStyle).Background(InfoBgColor).Text(k2);
        table.Cell().Element(BodyCellStyle).AlignRight().Text(v2).Bold().FontColor(PrimaryColor);
    }

    private static void SectionTitle(IContainer container, string title)
    {
        container.Background(HeaderBgColor)
            .Border(0.6f)
            .BorderColor(PrimaryColor)
            .PaddingVertical(4)
            .PaddingHorizontal(7)
            .Text(title)
            .FontSize(9.5f)
            .Bold()
            .FontColor(PrimaryColor);
    }

    private static void ComposeFooter(IContainer container, MonthlyReportDto report)
    {
        container.PaddingTop(6).Row(row =>
        {
            row.RelativeItem().Text($"Roxy Academy — Báo cáo thống kê tháng {FormatMonthLabel(report.Month)} ({report.BranchScopeLabel})")
                .FontSize(8)
                .FontColor("#64748B");

            row.RelativeItem().AlignRight().Text(text =>
            {
                text.DefaultTextStyle(x => x.FontSize(8).FontColor("#64748B"));
                text.Span("Trang ");
                text.CurrentPageNumber();
                text.Span(" / ");
                text.TotalPages();
            });
        });
    }

    private static IContainer HeaderCellStyle(IContainer container) =>
        container.Background(HeaderBgColor).Border(0.6f).BorderColor(BorderColor).PaddingVertical(4).PaddingHorizontal(5);

    private static IContainer BodyCellStyle(IContainer container) =>
        container.Border(0.5f).BorderColor(BorderColor).PaddingVertical(3.5f).PaddingHorizontal(5);

    private static IContainer TotalCellStyle(IContainer container) =>
        container.Background(TotalBgColor).Border(0.6f).BorderColor(BorderColor).PaddingVertical(4).PaddingHorizontal(5);

    private static string FormatCurrency(decimal amount) => $"{amount:N0} đ";

    private static string FormatMonthLabel(string month)
    {
        var parts = month.Split('-');
        return parts.Length == 2 ? $"{parts[1]}/{parts[0]}" : month;
    }

    private static string MapMissingFieldLabel(string field) => field switch
    {
        "parentPhone" => "SĐT phụ huynh",
        "dateOfBirth" => "Ngày sinh",
        "registrationDate" => "Ngày đăng ký",
        _ => field
    };

    private static string MapStatusLabel(string status) => status switch
    {
        "Active" => "Đang học",
        "Trial" => "Học thử",
        "Reserved" => "Bảo lưu",
        "Dropped" => "Đã nghỉ",
        "NotEnrolled" => "Chưa xếp lớp",
        "Paused" => "Tạm dừng",
        "Graduated" => "Tốt nghiệp",
        _ => status
    };
}
