using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace RoxyAcademy.Api.Services;

public interface IPaymentPdfService
{
    byte[] GeneratePaymentsPdf(PaymentPdfReportModel model);
}

public sealed record PaymentPdfReportModel(
    string PeriodLabel,
    string BranchScopeLabel,
    bool GroupByBranch,
    DateTime GeneratedAtVn,
    IReadOnlyList<PaymentPdfBranchGroup> BranchGroups);

public sealed record PaymentPdfBranchGroup(
    int BranchId,
    string BranchName,
    IReadOnlyList<PaymentPdfItem> Items);

public sealed record PaymentPdfItem(
    int Id,
    string TransactionCode,
    DateTime TransactionAtVn,
    string StudentName,
    string TuitionTitle,
    decimal Amount,
    string PaymentMethod,
    string Status,
    string? ConfirmedByName);

public class PaymentPdfService : IPaymentPdfService
{
    private const string FontFamilyName = "Arial";
    private const string PrimaryColor = "#1E3A5F";
    private const string BorderColor = "#CBD5E1";
    private const string HeaderBgColor = "#EEF2F6";
    private const string TotalBgColor = "#F1F5F9";
    private const string InfoBgColor = "#F8FAFC";

    static PaymentPdfService()
    {
        PdfFontHelper.EnsureInitialized();
    }

    public byte[] GeneratePaymentsPdf(PaymentPdfReportModel model)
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

    private static void ComposeHeader(IContainer container, PaymentPdfReportModel model)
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
                    right.Item().AlignRight().Text("DANH SÁCH GIAO DỊCH THANH TOÁN")
                        .FontSize(13)
                        .Bold()
                        .FontColor(PrimaryColor);
                    right.Item().AlignRight().Text($"Kỳ: {model.PeriodLabel}  |  Cơ sở: {model.BranchScopeLabel}")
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

    private static void ComposeContent(IContainer container, PaymentPdfReportModel model)
    {
        container.Column(col =>
        {
            col.Spacing(12);

            if (model.BranchGroups.Count == 0)
            {
                col.Item().Element(c => ComposePaymentSection(
                    c,
                    Array.Empty<PaymentPdfItem>(),
                    "Tổng hợp giao dịch",
                    "Không có giao dịch thanh toán nào phù hợp."));
                return;
            }

            if (!model.GroupByBranch)
            {
                var group = model.BranchGroups[0];
                col.Item().Element(c => ComposePaymentSection(
                    c,
                    group.Items,
                    $"Tổng hợp giao dịch ({group.BranchName})",
                    "Không có giao dịch thanh toán nào phù hợp."));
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
                            r.AutoItem().Text($"{group.Items.Count} giao dịch")
                                .FontSize(8.5f)
                                .FontColor("#64748B");
                        });

                    section.Item().Element(c => ComposePaymentSection(
                        c,
                        group.Items,
                        $"Tổng hợp ({group.BranchName})",
                        "Không có giao dịch thanh toán nào trong cơ sở này."));
                });
            }

            var allItems = model.BranchGroups.SelectMany(g => g.Items).ToList();
            col.Item().Element(c => ComposeSummaryBox(
                c,
                "TỔNG CỘNG TOÀN BỘ (TẤT CẢ CƠ SỞ)",
                allItems,
                highlightBorder: true));
        });
    }

    private static void ComposePaymentSection(
        IContainer container,
        IReadOnlyList<PaymentPdfItem> items,
        string summaryTitle,
        string emptyMessage)
    {
        container.Column(col =>
        {
            col.Spacing(6);

            col.Item().Table(table =>
            {
                table.ColumnsDefinition(columns =>
                {
                    columns.ConstantColumn(82);
                    columns.ConstantColumn(78);
                    columns.RelativeColumn(1.3f);
                    columns.RelativeColumn(1.5f);
                    columns.ConstantColumn(78);
                    columns.ConstantColumn(76);
                    columns.ConstantColumn(78);
                    columns.RelativeColumn(1.0f);
                });

                table.Header(header =>
                {
                    header.Cell().Element(HeaderCellStyle).Text("Mã giao dịch").Bold();
                    header.Cell().Element(HeaderCellStyle).AlignCenter().Text("Ngày giờ").Bold();
                    header.Cell().Element(HeaderCellStyle).Text("Học viên").Bold();
                    header.Cell().Element(HeaderCellStyle).Text("Khoản thu").Bold();
                    header.Cell().Element(HeaderCellStyle).AlignRight().Text("Số tiền").Bold();
                    header.Cell().Element(HeaderCellStyle).AlignCenter().Text("Phương thức").Bold();
                    header.Cell().Element(HeaderCellStyle).AlignCenter().Text("Trạng thái").Bold();
                    header.Cell().Element(HeaderCellStyle).Text("Người xác nhận").Bold();
                });

                if (items.Count == 0)
                {
                    table.Cell().ColumnSpan(8).Element(BodyCellStyle).AlignCenter()
                        .Text(emptyMessage)
                        .Italic()
                        .FontColor("#64748B");
                }
                else
                {
                    foreach (var item in items)
                    {
                        var txCode = string.IsNullOrWhiteSpace(item.TransactionCode)
                            ? $"#PAY-{item.Id}"
                            : item.TransactionCode;

                        table.Cell().Element(BodyCellStyle).Text(txCode);
                        table.Cell().Element(BodyCellStyle).AlignCenter().Text(item.TransactionAtVn.ToString("dd/MM/yyyy HH:mm"));
                        table.Cell().Element(BodyCellStyle).Text(item.StudentName);
                        table.Cell().Element(BodyCellStyle).Text(item.TuitionTitle);
                        table.Cell().Element(BodyCellStyle).AlignRight().Text(FormatCurrency(item.Amount));
                        table.Cell().Element(BodyCellStyle).AlignCenter().Text(MapMethodLabel(item.PaymentMethod));
                        table.Cell().Element(BodyCellStyle).AlignCenter().Text(MapStatusLabel(item.Status))
                            .FontColor(GetStatusColor(item.Status));
                        table.Cell().Element(BodyCellStyle).Text(string.IsNullOrWhiteSpace(item.ConfirmedByName) ? "—" : item.ConfirmedByName);
                    }
                }
            });

            col.Item().Element(c => ComposeSummaryBox(c, summaryTitle, items, highlightBorder: false));
        });
    }

    private static void ComposeSummaryBox(
        IContainer container,
        string title,
        IReadOnlyList<PaymentPdfItem> items,
        bool highlightBorder)
    {
        var confirmedItems = items.Where(x => x.Status == "Confirmed").ToList();
        var cashTotal = confirmedItems.Where(x => x.PaymentMethod == "Cash").Sum(x => x.Amount);
        var bankTotal = confirmedItems.Where(x => x.PaymentMethod == "BankTransfer").Sum(x => x.Amount);
        var otherTotal = confirmedItems
            .Where(x => x.PaymentMethod != "Cash" && x.PaymentMethod != "BankTransfer")
            .Sum(x => x.Amount);
        var confirmedTotal = confirmedItems.Sum(x => x.Amount);

        var pendingItems = items.Where(x => x.Status == "PendingConfirm").ToList();
        var rejectedItems = items.Where(x => x.Status == "Rejected").ToList();

        container.ShowEntire()
            .Background(TotalBgColor)
            .Border(highlightBorder ? 0.9f : 0.6f)
            .BorderColor(highlightBorder ? PrimaryColor : BorderColor)
            .Padding(8)
            .Column(col =>
            {
                col.Spacing(5);

                col.Item().Row(row =>
                {
                    row.RelativeItem(1.5f).Column(left =>
                    {
                        left.Item().Text(title)
                            .FontSize(highlightBorder ? 10 : 9.2f)
                            .Bold()
                            .FontColor(PrimaryColor);
                        left.Item().Text($"Tổng giao dịch: {items.Count}  |  Đã xác nhận: {confirmedItems.Count}")
                            .FontSize(8.2f)
                            .FontColor("#475569");
                    });

                    row.RelativeItem().AlignRight().Column(c =>
                    {
                        c.Item().AlignRight().Text("Tiền mặt (Đã XN)").FontSize(8).FontColor("#64748B");
                        c.Item().AlignRight().Text(FormatCurrency(cashTotal)).FontSize(9.5f).Bold().FontColor("#1E293B");
                    });

                    row.RelativeItem().AlignRight().Column(c =>
                    {
                        c.Item().AlignRight().Text("Chuyển khoản (Đã XN)").FontSize(8).FontColor("#64748B");
                        c.Item().AlignRight().Text(FormatCurrency(bankTotal)).FontSize(9.5f).Bold().FontColor("#1E293B");
                    });

                    row.RelativeItem().AlignRight().Column(c =>
                    {
                        c.Item().AlignRight().Text("Khác (Đã XN)").FontSize(8).FontColor("#64748B");
                        c.Item().AlignRight().Text(FormatCurrency(otherTotal)).FontSize(9.5f).Bold().FontColor("#1E293B");
                    });

                    row.RelativeItem().AlignRight().Column(c =>
                    {
                        c.Item().AlignRight().Text("Tổng thu đã xác nhận").FontSize(8).FontColor("#64748B");
                        c.Item().AlignRight().Text(FormatCurrency(confirmedTotal)).FontSize(10).Bold().FontColor("#15803D");
                    });
                });

                col.Item().LineHorizontal(0.5f).LineColor(BorderColor);

                col.Item().Row(row =>
                {
                    row.RelativeItem().Text(
                        $"Chờ xác nhận: {pendingItems.Count} giao dịch ({FormatCurrency(pendingItems.Sum(x => x.Amount))})")
                        .FontSize(8.2f)
                        .FontColor("#B45309");

                    row.RelativeItem().AlignRight().Text(
                        $"Đã từ chối: {rejectedItems.Count} giao dịch ({FormatCurrency(rejectedItems.Sum(x => x.Amount))})")
                        .FontSize(8.2f)
                        .FontColor("#B91C1C");
                });
            });
    }

    private static void ComposeFooter(IContainer container, PaymentPdfReportModel model)
    {
        container.PaddingTop(6).Row(row =>
        {
            row.RelativeItem().Text($"Roxy Academy — Danh sách thanh toán ({model.PeriodLabel} - {model.BranchScopeLabel})")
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

    private static string FormatCurrency(decimal amount) => $"{amount:N0} đ";

    private static string MapMethodLabel(string method) => method switch
    {
        "Cash" => "Tiền mặt",
        "BankTransfer" => "Chuyển khoản",
        "ZaloPay" => "ZaloPay",
        "Other" => "Khác",
        _ => "Khác"
    };

    private static string MapStatusLabel(string status) => status switch
    {
        "Confirmed" => "Đã xác nhận",
        "PendingConfirm" => "Chờ xác nhận",
        "Rejected" => "Đã từ chối",
        "Cancelled" => "Đã hủy",
        _ => status
    };

    private static string GetStatusColor(string status) => status switch
    {
        "Confirmed" => "#15803D",
        "PendingConfirm" => "#B45309",
        "Rejected" => "#B91C1C",
        "Cancelled" => "#64748B",
        _ => "#1E293B"
    };
}
