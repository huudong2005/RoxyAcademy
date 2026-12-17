using QuestPDF.Drawing;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace RoxyAcademy.Api.Services;

public interface IAttendancePdfService
{
    byte[] GenerateMonthlyAttendancePdf(IEnumerable<AttendancePdfPerson> people);
}

public abstract record AttendancePdfPerson(
    int UserId,
    string FullName,
    string PositionLabel,
    string BranchName,
    int Year,
    int Month);

public sealed record TeacherMonthlyPdfModel(
    int UserId,
    string FullName,
    string PositionLabel,
    string BranchName,
    int Year,
    int Month,
    int MainSessions,
    int AssistantSessions,
    int SubstituteSessions,
    int TotalPresent,
    int Absent,
    int Unmarked,
    IReadOnlyList<TeacherMonthlyPdfSessionItem> Sessions)
    : AttendancePdfPerson(UserId, FullName, PositionLabel, BranchName, Year, Month);

public sealed record TeacherMonthlyPdfSessionItem(
    DateOnly StudyDate,
    TimeOnly StartTime,
    TimeOnly EndTime,
    string ClassName,
    string? Room,
    string RoleInSession,
    string? Status,
    string? Note);

public sealed record StaffMonthlyPdfModel(
    int UserId,
    string FullName,
    string PositionLabel,
    string BranchName,
    int Year,
    int Month,
    int PresentDays,
    int ExcusedAbsentDays,
    int UnexcusedAbsentDays,
    IReadOnlyList<StaffMonthlyPdfRecordItem> Records)
    : AttendancePdfPerson(UserId, FullName, PositionLabel, BranchName, Year, Month);

public sealed record StaffMonthlyPdfRecordItem(
    DateOnly WorkDate,
    string Status,
    string? Note);

public class AttendancePdfService : IAttendancePdfService
{
    private const string FontFamilyName = "Arial";
    private const string PrimaryColor = "#1E3A5F";
    private const string BorderColor = "#CBD5E1";
    private const string HeaderBgColor = "#EEF2F6";
    private const string InfoBgColor = "#F8FAFC";

    static AttendancePdfService()
    {
        QuestPDF.Settings.License = LicenseType.Community;
        RegisterVietnameseFonts();
    }

    private static void RegisterVietnameseFonts()
    {
        var fontFiles = new[] { "arial.ttf", "arialbd.ttf", "ariali.ttf" };
        var appFontsDir = Path.Combine(AppContext.BaseDirectory, "Fonts");
        var windowsFontsDir = @"C:\Windows\Fonts";

        foreach (var fileName in fontFiles)
        {
            var localPath = Path.Combine(appFontsDir, fileName);
            var fallbackPath = Path.Combine(windowsFontsDir, fileName);
            var pathToUse = File.Exists(localPath) ? localPath : (File.Exists(fallbackPath) ? fallbackPath : null);

            if (pathToUse != null)
            {
                using var stream = File.OpenRead(pathToUse);
                FontManager.RegisterFontFromStream(stream);
            }
        }
    }

    public byte[] GenerateMonthlyAttendancePdf(IEnumerable<AttendancePdfPerson> people)
    {
        var list = people.ToList();
        var generatedAtVn = DateTime.UtcNow.AddHours(7);

        var document = Document.Create(container =>
        {
            foreach (var person in list)
            {
                container.Page(page =>
                {
                    page.Size(PageSizes.A4);
                    page.Margin(30);
                    page.DefaultTextStyle(x => x.FontFamily(FontFamilyName).FontSize(9.5f).FontColor("#1E293B"));

                    page.Header().Element(c => ComposeHeader(c, person, generatedAtVn));
                    page.Content().Element(c => ComposeContent(c, person));
                    page.Footer().Element(c => ComposeFooter(c, person));
                });
            }
        });

        return document.GeneratePdf();
    }

    private static void ComposeHeader(IContainer container, AttendancePdfPerson person, DateTime generatedAtVn)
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

                row.RelativeItem().AlignRight().Column(right =>
                {
                    right.Item().AlignRight().Text($"BẢNG CHẤM CÔNG THÁNG {person.Month:D2}/{person.Year}")
                        .FontSize(13)
                        .Bold()
                        .FontColor(PrimaryColor);
                    right.Item().AlignRight().Text($"Ngày xuất: {generatedAtVn:dd/MM/yyyy HH:mm}")
                        .FontSize(8.5f)
                        .FontColor("#64748B");
                });
            });

            col.Item().PaddingTop(6).LineHorizontal(1.2f).LineColor(PrimaryColor);
        });
    }

    private static void ComposeContent(IContainer container, AttendancePdfPerson person)
    {
        container.Column(col =>
        {
            col.Spacing(10);

            col.Item().Background(InfoBgColor).Border(0.75f).BorderColor(BorderColor).Padding(10).Column(info =>
            {
                info.Spacing(4);
                info.Item().Row(r =>
                {
                    r.RelativeItem().Text(t =>
                    {
                        t.Span("Họ tên: ").Bold();
                        t.Span(person.FullName);
                    });
                    r.RelativeItem().Text(t =>
                    {
                        t.Span("Chức vụ: ").Bold();
                        t.Span(person.PositionLabel);
                    });
                });
                info.Item().Text(t =>
                {
                    t.Span("Chi nhánh: ").Bold();
                    t.Span(string.IsNullOrWhiteSpace(person.BranchName) ? "Chưa phân chi nhánh" : person.BranchName);
                });
            });

            if (person is TeacherMonthlyPdfModel teacher)
            {
                col.Item().Element(c => ComposeTeacherTable(c, teacher));
                col.Item().ShowEntire().Element(c => ComposeTeacherSummary(c, teacher));
            }
            else if (person is StaffMonthlyPdfModel staff)
            {
                col.Item().Element(c => ComposeStaffTable(c, staff));
                col.Item().ShowEntire().Element(c => ComposeStaffSummary(c, staff));
            }

            col.Item().PaddingTop(14).ShowEntire().Element(c => ComposeSignatures(c, person.FullName));
        });
    }

    private static void ComposeTeacherTable(IContainer container, TeacherMonthlyPdfModel teacher)
    {
        container.Table(table =>
        {
            table.ColumnsDefinition(columns =>
            {
                columns.ConstantColumn(30);
                columns.ConstantColumn(132);
                columns.RelativeColumn(2);
                columns.ConstantColumn(66);
                columns.ConstantColumn(72);
                columns.RelativeColumn(1.4f);
            });

            table.Header(header =>
            {
                header.Cell().Element(HeaderCellStyle).AlignCenter().Text("STT").Bold();
                header.Cell().Element(HeaderCellStyle).Text("Ngày & Khung giờ").Bold();
                header.Cell().Element(HeaderCellStyle).Text("Lớp học").Bold();
                header.Cell().Element(HeaderCellStyle).AlignCenter().Text("Vai trò").Bold();
                header.Cell().Element(HeaderCellStyle).AlignCenter().Text("Trạng thái").Bold();
                header.Cell().Element(HeaderCellStyle).Text("Ghi chú").Bold();
            });

            if (teacher.Sessions.Count == 0)
            {
                table.Cell().ColumnSpan(6).Element(BodyCellStyle).AlignCenter()
                    .Text($"Không có buổi học nào trong tháng {teacher.Month:D2}/{teacher.Year}.")
                    .Italic().FontColor("#64748B");
                return;
            }

            for (var i = 0; i < teacher.Sessions.Count; i++)
            {
                var s = teacher.Sessions[i];
                var dateTimeText = $"{s.StudyDate:dd/MM/yyyy} ({s.StartTime:HH:mm} - {s.EndTime:HH:mm})";
                var classText = string.IsNullOrWhiteSpace(s.Room)
                    ? s.ClassName
                    : $"{s.ClassName} ({s.Room})";

                table.Cell().Element(BodyCellStyle).AlignCenter().Text((i + 1).ToString());
                table.Cell().Element(BodyCellStyle).Text(dateTimeText);
                table.Cell().Element(BodyCellStyle).Text(classText);
                table.Cell().Element(BodyCellStyle).AlignCenter().Text(MapTeacherRole(s.RoleInSession));
                table.Cell().Element(BodyCellStyle).AlignCenter().Text(MapTeacherStatus(s.Status))
                    .FontColor(GetTeacherStatusColor(s.Status));
                table.Cell().Element(BodyCellStyle).Text(s.Note ?? "");
            }
        });
    }

    private static void ComposeStaffTable(IContainer container, StaffMonthlyPdfModel staff)
    {
        container.Table(table =>
        {
            table.ColumnsDefinition(columns =>
            {
                columns.ConstantColumn(36);
                columns.ConstantColumn(100);
                columns.ConstantColumn(135);
                columns.RelativeColumn(1);
            });

            table.Header(header =>
            {
                header.Cell().Element(HeaderCellStyle).AlignCenter().Text("STT").Bold();
                header.Cell().Element(HeaderCellStyle).AlignCenter().Text("Ngày").Bold();
                header.Cell().Element(HeaderCellStyle).AlignCenter().Text("Trạng thái").Bold();
                header.Cell().Element(HeaderCellStyle).Text("Ghi chú").Bold();
            });

            if (staff.Records.Count == 0)
            {
                table.Cell().ColumnSpan(4).Element(BodyCellStyle).AlignCenter()
                    .Text($"Không có dữ liệu chấm công trong tháng {staff.Month:D2}/{staff.Year}.")
                    .Italic().FontColor("#64748B");
                return;
            }

            for (var i = 0; i < staff.Records.Count; i++)
            {
                var r = staff.Records[i];
                table.Cell().Element(BodyCellStyle).AlignCenter().Text((i + 1).ToString());
                table.Cell().Element(BodyCellStyle).AlignCenter().Text(r.WorkDate.ToString("dd/MM/yyyy"));
                table.Cell().Element(BodyCellStyle).AlignCenter().Text(MapStaffStatus(r.Status))
                    .FontColor(GetStaffStatusColor(r.Status));
                table.Cell().Element(BodyCellStyle).Text(r.Note ?? "");
            }
        });
    }

    private static void ComposeTeacherSummary(IContainer container, TeacherMonthlyPdfModel teacher)
    {
        container.Background(InfoBgColor).Border(0.75f).BorderColor(BorderColor).Padding(10).Column(col =>
        {
            col.Spacing(4);
            col.Item().Text($"Tổng kết tháng {teacher.Month:D2}/{teacher.Year}:").Bold().FontColor(PrimaryColor);
            col.Item().Row(row =>
            {
                row.RelativeItem().Text(t =>
                {
                    t.Span("Tổng số công (Có mặt): ").Bold();
                    t.Span($"{teacher.TotalPresent} buổi").Bold().FontColor("#15803D");
                });
                row.RelativeItem().Text($"Chính: {teacher.MainSessions} buổi");
                row.RelativeItem().Text($"Phụ giảng: {teacher.AssistantSessions} buổi");
            });
            col.Item().Row(row =>
            {
                row.RelativeItem().Text($"Dạy thay: {teacher.SubstituteSessions} buổi");
                row.RelativeItem().Text($"Vắng: {teacher.Absent} buổi");
                row.RelativeItem().Text($"Chưa chấm: {teacher.Unmarked} buổi");
            });
        });
    }

    private static void ComposeStaffSummary(IContainer container, StaffMonthlyPdfModel staff)
    {
        var totalAbsent = staff.ExcusedAbsentDays + staff.UnexcusedAbsentDays;
        container.Background(InfoBgColor).Border(0.75f).BorderColor(BorderColor).Padding(10).Column(col =>
        {
            col.Spacing(4);
            col.Item().Text($"Tổng kết tháng {staff.Month:D2}/{staff.Year}:").Bold().FontColor(PrimaryColor);
            col.Item().Row(row =>
            {
                row.RelativeItem().Text(t =>
                {
                    t.Span("Tổng số ngày có mặt: ").Bold();
                    t.Span($"{staff.PresentDays} ngày").Bold().FontColor("#15803D");
                });
                row.RelativeItem().Text($"Vắng có phép: {staff.ExcusedAbsentDays} ngày");
                row.RelativeItem().Text($"Vắng không phép: {staff.UnexcusedAbsentDays} ngày");
            });
            col.Item().Text($"Tổng số ngày vắng: {totalAbsent} ngày");
        });
    }

    private static void ComposeSignatures(IContainer container, string fullName)
    {
        container.Row(row =>
        {
            row.RelativeItem().Column(left =>
            {
                left.Item().AlignCenter().Text("Người lao động").Bold();
                left.Item().AlignCenter().Text("(Ký và ghi rõ họ tên)").FontSize(8.5f).Italic().FontColor("#64748B");
                left.Item().Height(48);
                left.Item().AlignCenter().Text(fullName).Bold();
            });

            row.RelativeItem().Column(right =>
            {
                right.Item().AlignCenter().Text("Quản lý chi nhánh").Bold();
                right.Item().AlignCenter().Text("(Ký và ghi rõ họ tên)").FontSize(8.5f).Italic().FontColor("#64748B");
                right.Item().Height(48);
            });
        });
    }

    private static void ComposeFooter(IContainer container, AttendancePdfPerson person)
    {
        container.PaddingTop(6).Row(row =>
        {
            row.RelativeItem().Text($"Roxy Academy — Bảng chấm công tháng {person.Month:D2}/{person.Year}")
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
        container.Background(HeaderBgColor).Border(0.6f).BorderColor(BorderColor).PaddingVertical(5).PaddingHorizontal(6);

    private static IContainer BodyCellStyle(IContainer container) =>
        container.Border(0.5f).BorderColor(BorderColor).PaddingVertical(4).PaddingHorizontal(6);

    private static string MapTeacherRole(string roleInSession) => roleInSession switch
    {
        "Main" => "Chính",
        "Assistant" => "Phụ giảng",
        "Substitute" => "Dạy thay",
        _ => roleInSession
    };

    private static string MapTeacherStatus(string? status) => status switch
    {
        "Present" => "Có mặt",
        "Absent" or "AbsentSubstitute" => "Vắng",
        _ => "Chưa chấm"
    };

    private static string GetTeacherStatusColor(string? status) => status switch
    {
        "Present" => "#15803D",
        "Absent" or "AbsentSubstitute" => "#B91C1C",
        _ => "#64748B"
    };

    private static string MapStaffStatus(string status) => status switch
    {
        "Present" => "Có mặt",
        "ExcusedAbsent" => "Vắng có phép",
        "UnexcusedAbsent" => "Vắng không phép",
        _ => status
    };

    private static string GetStaffStatusColor(string status) => status switch
    {
        "Present" => "#15803D",
        "ExcusedAbsent" => "#B45309",
        "UnexcusedAbsent" => "#B91C1C",
        _ => "#1E293B"
    };
}
