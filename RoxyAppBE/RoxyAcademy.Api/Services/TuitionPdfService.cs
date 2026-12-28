using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace RoxyAcademy.Api.Services;

public interface ITuitionPdfService
{
    byte[] GenerateTuitionsPdf(TuitionPdfReportModel model);
}

public sealed record TuitionPdfReportModel(
    string PeriodLabel,
    string BranchScopeLabel,
    bool GroupByBranch,
    DateTime GeneratedAtVn,
    IReadOnlyList<TuitionPdfBranchGroup> BranchGroups,
    string? FeeTypeLabel = null);

public sealed record TuitionPdfBranchGroup(
    int BranchId,
    string BranchName,
    IReadOnlyList<TuitionPdfItem> Items);

public sealed record TuitionPdfItem(
    string StudentName,
    string Title,
    string FeeType,
    string FeeTypeName,
    string ClassName,
    decimal NetAmount,
    decimal PaidAmount,
    decimal RemainingAmount,
    DateOnly DueDate,
    string StatusCode);

public class TuitionPdfService : ITuitionPdfService
{
    private const string FontFamilyName = "Arial";
    private const string PrimaryColor = "#1E3A5F";
    private const string BorderColor = "#CBD5E1";
    private const string HeaderBgColor = "#EEF2F6";
    private const string TotalBgColor = "#F1F5F9";
    private const string InfoBgColor = "#F8FAFC";

    static TuitionPdfService()
    {
        PdfFontHelper.EnsureInitialized();
    }

    public byte[] GenerateTuitionsPdf(TuitionPdfReportModel model)
    {
        var document = Document.Create(container =>
        {
            container.Page(page =>
            {
                page.Size(PageSizes.A4.Landscape());
                page.Margin(28);
                page.DefaultTextStyle(x => x.FontFamily(FontFamilyName).FontSize(9f).FontColor("#1E293B"));

                page.Header().Element(c => ComposeHeader(c, model));
                page.Content().Element(c => ComposeContent(c, model));
                page.Footer().Element(c => ComposeFooter(c, model));
            });
        });

        return document.GeneratePdf();
    }

    private static void ComposeHeader(IContainer container, TuitionPdfReportModel model)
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

                row.RelativeItem(1.6f).AlignRight().Column(right =>
                {
                    right.Item().AlignRight().Text("DANH SÁCH KHOẢN THU")
                        .FontSize(13)
                        .Bold()
                        .FontColor(PrimaryColor);
                    var filterLine = string.IsNullOrWhiteSpace(model.FeeTypeLabel)
                        ? $"Kỳ: {model.PeriodLabel}  |  Cơ sở: {model.BranchScopeLabel}"
                        : $"Kỳ: {model.PeriodLabel}  |  Cơ sở: {model.BranchScopeLabel}  |  Loại: {model.FeeTypeLabel}";
                    right.Item().AlignRight().Text(filterLine)
                        .FontSize(9)
                        .Bold()
                        .FontColor("#334155");
                    right.Item().AlignRight().Text($"Ngày xuất: {model.GeneratedAtVn:dd/MM/yyyy HH:mm}")
                        .FontSize(8.5f)
                        .FontColor("#64748B");
                });
            });

            col.Item().PaddingTop(6).LineHorizontal(1.2f).LineColor(PrimaryColor);
        });
    }

    private static void ComposeContent(IContainer container, TuitionPdfReportModel model)
    {
        container.Column(col =>
        {
            col.Spacing(12);

            if (model.BranchGroups.Count == 0)
            {
                col.Item().Element(c => ComposeTuitionTable(
                    c,
                    Array.Empty<TuitionPdfItem>(),
                    "Tổng cộng",
                    "Không có khoản thu nào phù hợp."));
                return;
            }

            if (!model.GroupByBranch)
            {
                var group = model.BranchGroups[0];
                col.Item().Element(c => ComposeTuitionTable(
                    c,
                    group.Items,
                    "Tổng cộng",
                    "Không có khoản thu nào phù hợp."));

                col.Item().Element(c => ComposeFeeTypeSummary(
                    c,
                    group.Items,
                    $"TỔNG HỢP THEO LOẠI KHOẢN ({group.BranchName})"));
                return;
            }

            foreach (var group in model.BranchGroups)
            {
                col.Item().Column(section =>
                {
                    section.Spacing(4);
                    section.Item()
                        .Background(InfoBgColor)
                        .Border(0.75f)
                        .BorderColor(BorderColor)
                        .PaddingVertical(5)
                        .PaddingHorizontal(8)
                        .Row(r =>
                        {
                            r.RelativeItem().Text($"Cơ sở: {group.BranchName}")
                                .FontSize(10)
                                .Bold()
                                .FontColor(PrimaryColor);
                            r.AutoItem().Text($"{group.Items.Count} khoản thu")
                                .FontSize(8.5f)
                                .FontColor("#64748B");
                        });

                    section.Item().Element(c => ComposeTuitionTable(
                        c,
                        group.Items,
                        $"Tổng cộng ({group.BranchName})",
                        "Không có khoản thu nào trong cơ sở này."));
                });
            }

            var allItems = model.BranchGroups.SelectMany(g => g.Items).ToList();
            col.Item().Element(c => ComposeFeeTypeSummary(
                c,
                allItems,
                "TỔNG CỘNG TOÀN BỘ THEO LOẠI KHOẢN (TẤT CẢ CƠ SỞ)"));
        });
    }

    private static void ComposeFeeTypeSummary(
        IContainer container,
        IReadOnlyList<TuitionPdfItem> items,
        string summaryTitle)
    {
        var grandNet = items.Sum(x => x.NetAmount);
        var grandPaid = items.Sum(x => x.PaidAmount);
        var grandRemaining = items.Sum(x => x.RemainingAmount);

        container.ShowEntire().Background(TotalBgColor).Border(0.9f).BorderColor(PrimaryColor).Padding(8).Column(col =>
        {
            col.Spacing(6);
            col.Item().Row(row =>
            {
                row.RelativeItem().Text(summaryTitle)
                    .FontSize(9.5f)
                    .Bold()
                    .FontColor(PrimaryColor);
                row.AutoItem().Text($"Tổng số khoản thu: {items.Count}")
                    .FontSize(8.5f)
                    .Bold()
                    .FontColor("#475569");
            });

            col.Item().Table(table =>
            {
                table.ColumnsDefinition(columns =>
                {
                    columns.RelativeColumn(1.5f);
                    columns.ConstantColumn(70);
                    columns.ConstantColumn(110);
                    columns.ConstantColumn(110);
                    columns.ConstantColumn(110);
                });

                table.Header(header =>
                {
                    header.Cell().Element(HeaderCellStyle).Text("Loại khoản").Bold();
                    header.Cell().Element(HeaderCellStyle).AlignCenter().Text("Số khoản").Bold();
                    header.Cell().Element(HeaderCellStyle).AlignRight().Text("Phải thu").Bold();
                    header.Cell().Element(HeaderCellStyle).AlignRight().Text("Đã thu").Bold();
                    header.Cell().Element(HeaderCellStyle).AlignRight().Text("Còn lại").Bold();
                });

                foreach (var feeType in TuitionFeeTypes.All)
                {
                    var matched = items.Where(x => string.Equals(x.FeeType, feeType, StringComparison.OrdinalIgnoreCase)).ToList();
                    var typeNet = matched.Sum(x => x.NetAmount);
                    var typePaid = matched.Sum(x => x.PaidAmount);
                    var typeRemaining = matched.Sum(x => x.RemainingAmount);

                    table.Cell().Element(BodyCellStyle).Background("#FFFFFF").Text(TuitionFeeTypes.GetDisplayName(feeType)).Bold();
                    table.Cell().Element(BodyCellStyle).Background("#FFFFFF").AlignCenter().Text(matched.Count.ToString());
                    table.Cell().Element(BodyCellStyle).Background("#FFFFFF").AlignRight().Text(FormatCurrency(typeNet));
                    table.Cell().Element(BodyCellStyle).Background("#FFFFFF").AlignRight().Text(FormatCurrency(typePaid)).FontColor("#15803D");
                    table.Cell().Element(BodyCellStyle).Background("#FFFFFF").AlignRight().Text(FormatCurrency(typeRemaining))
                        .FontColor(typeRemaining > 0m ? "#B91C1C" : "#15803D");
                }

                table.Cell().Element(TotalCellStyle).Text("Tổng cộng").Bold().FontColor(PrimaryColor);
                table.Cell().Element(TotalCellStyle).AlignCenter().Text(items.Count.ToString()).Bold();
                table.Cell().Element(TotalCellStyle).AlignRight().Text(FormatCurrency(grandNet)).Bold();
                table.Cell().Element(TotalCellStyle).AlignRight().Text(FormatCurrency(grandPaid)).Bold().FontColor("#15803D");
                table.Cell().Element(TotalCellStyle).AlignRight().Text(FormatCurrency(grandRemaining)).Bold()
                    .FontColor(grandRemaining > 0m ? "#B91C1C" : "#15803D");
            });
        });
    }

    private static void ComposeTuitionTable(
        IContainer container,
        IReadOnlyList<TuitionPdfItem> items,
        string totalLabel,
        string emptyMessage)
    {
        var totalNet = items.Sum(x => x.NetAmount);
        var totalPaid = items.Sum(x => x.PaidAmount);
        var totalRemaining = items.Sum(x => x.RemainingAmount);

        container.Table(table =>
        {
            table.ColumnsDefinition(columns =>
            {
                columns.ConstantColumn(28);
                columns.RelativeColumn(1.4f);
                columns.RelativeColumn(1.7f);
                columns.ConstantColumn(66);
                columns.RelativeColumn(1.1f);
                columns.ConstantColumn(78);
                columns.ConstantColumn(78);
                columns.ConstantColumn(78);
                columns.ConstantColumn(62);
                columns.ConstantColumn(76);
            });

            table.Header(header =>
            {
                header.Cell().Element(HeaderCellStyle).AlignCenter().Text("STT").Bold();
                header.Cell().Element(HeaderCellStyle).Text("Học viên").Bold();
                header.Cell().Element(HeaderCellStyle).Text("Khoản thu").Bold();
                header.Cell().Element(HeaderCellStyle).AlignCenter().Text("Loại khoản").Bold();
                header.Cell().Element(HeaderCellStyle).Text("Lớp").Bold();
                header.Cell().Element(HeaderCellStyle).AlignRight().Text("Phải thu").Bold();
                header.Cell().Element(HeaderCellStyle).AlignRight().Text("Đã đóng").Bold();
                header.Cell().Element(HeaderCellStyle).AlignRight().Text("Còn nợ").Bold();
                header.Cell().Element(HeaderCellStyle).AlignCenter().Text("Hạn nộp").Bold();
                header.Cell().Element(HeaderCellStyle).AlignCenter().Text("Trạng thái").Bold();
            });

            if (items.Count == 0)
            {
                table.Cell().ColumnSpan(10).Element(BodyCellStyle).AlignCenter()
                    .Text(emptyMessage)
                    .Italic()
                    .FontColor("#64748B");
            }
            else
            {
                for (var i = 0; i < items.Count; i++)
                {
                    var item = items[i];
                    var feeTypeName = string.IsNullOrWhiteSpace(item.FeeTypeName)
                        ? TuitionFeeTypes.GetDisplayName(item.FeeType)
                        : item.FeeTypeName;

                    table.Cell().Element(BodyCellStyle).AlignCenter().Text((i + 1).ToString());
                    table.Cell().Element(BodyCellStyle).Text(item.StudentName);
                    table.Cell().Element(BodyCellStyle).Text(item.Title);
                    table.Cell().Element(BodyCellStyle).AlignCenter().Text(feeTypeName);
                    table.Cell().Element(BodyCellStyle).Text(string.IsNullOrWhiteSpace(item.ClassName) ? "Ngoài lớp" : item.ClassName);
                    table.Cell().Element(BodyCellStyle).AlignRight().Text(FormatCurrency(item.NetAmount));
                    table.Cell().Element(BodyCellStyle).AlignRight().Text(FormatCurrency(item.PaidAmount));
                    table.Cell().Element(BodyCellStyle).AlignRight().Text(FormatCurrency(item.RemainingAmount))
                        .FontColor(item.RemainingAmount > 0m ? "#B91C1C" : "#1E293B");
                    table.Cell().Element(BodyCellStyle).AlignCenter().Text(item.DueDate.ToString("dd/MM/yyyy"));
                    table.Cell().Element(BodyCellStyle).AlignCenter().Text(MapStatusLabel(item.StatusCode))
                        .FontColor(GetStatusColor(item.StatusCode));
                }
            }

            table.Cell().ColumnSpan(5).Element(TotalCellStyle).AlignRight().Text(totalLabel).Bold().FontColor(PrimaryColor);
            table.Cell().Element(TotalCellStyle).AlignRight().Text(FormatCurrency(totalNet)).Bold();
            table.Cell().Element(TotalCellStyle).AlignRight().Text(FormatCurrency(totalPaid)).Bold().FontColor("#15803D");
            table.Cell().Element(TotalCellStyle).AlignRight().Text(FormatCurrency(totalRemaining)).Bold()
                .FontColor(totalRemaining > 0m ? "#B91C1C" : "#15803D");
            table.Cell().ColumnSpan(2).Element(TotalCellStyle).Text("");
        });
    }

    private static void ComposeFooter(IContainer container, TuitionPdfReportModel model)
    {
        container.PaddingTop(6).Row(row =>
        {
            row.RelativeItem().Text($"Roxy Academy — Danh sách khoản thu ({model.PeriodLabel} - {model.BranchScopeLabel})")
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
        container.Background(HeaderBgColor).Border(0.6f).BorderColor(BorderColor).PaddingVertical(5).PaddingHorizontal(5);

    private static IContainer BodyCellStyle(IContainer container) =>
        container.Border(0.5f).BorderColor(BorderColor).PaddingVertical(4).PaddingHorizontal(5);

    private static IContainer TotalCellStyle(IContainer container) =>
        container.Background(TotalBgColor).Border(0.6f).BorderColor(BorderColor).PaddingVertical(5).PaddingHorizontal(5);

    private static string FormatCurrency(decimal amount) => $"{amount:N0} đ";

    private static string MapStatusLabel(string statusCode) => statusCode switch
    {
        "Paid" => "Đã đóng",
        "Overdue" => "Quá hạn",
        "PartiallyPaid" => "Đóng một phần",
        "Unpaid" => "Chưa đóng",
        _ => statusCode
    };

    private static string GetStatusColor(string statusCode) => statusCode switch
    {
        "Paid" => "#15803D",
        "Overdue" => "#B91C1C",
        "PartiallyPaid" => "#B45309",
        "Unpaid" => "#64748B",
        _ => "#1E293B"
    };
}
