using Microsoft.EntityFrameworkCore;
using RoxyAcademy.Api.Data;
using RoxyAcademy.Api.Models;

namespace RoxyAcademy.Api.Services;

/// <summary>
/// Job chạy nền mỗi ngày lúc 06:00 (UTC+7) để tự động tạo khoản thu học phí tháng hiện tại
/// và gửi thông báo tổng hợp cho SuperAdmin / BranchManager.
/// </summary>
public class MonthlyBillingBackgroundService(
    IServiceScopeFactory scopeFactory,
    ILogger<MonthlyBillingBackgroundService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var isFirstSchedule = true;

        while (!stoppingToken.IsCancellationRequested)
        {
            var vnNow = DateTime.UtcNow.AddHours(7);
            var todaySixAm = vnNow.Date.AddHours(6);
            var nextRunVn = vnNow < todaySixAm ? todaySixAm : todaySixAm.AddDays(1);
            var delay = nextRunVn - vnNow;

            if (isFirstSchedule)
            {
                logger.LogInformation(
                    "MonthlyBillingBackgroundService đã đăng ký và đang chờ tới {NextRunVn:dd/MM/yyyy HH:mm:ss} (UTC+7).",
                    nextRunVn);
                isFirstSchedule = false;
            }
            else
            {
                logger.LogInformation(
                    "MonthlyBillingBackgroundService đang chờ tới lần chạy tiếp theo lúc {NextRunVn:dd/MM/yyyy HH:mm:ss} (UTC+7).",
                    nextRunVn);
            }

            try
            {
                if (delay > TimeSpan.Zero)
                {
                    await Task.Delay(delay, stoppingToken);
                }

                await RunMonthlyBillingAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                logger.LogError(
                    ex,
                    "Lỗi khi chạy MonthlyBillingBackgroundService lúc {VnNow:dd/MM/yyyy HH:mm:ss} (UTC+7).",
                    DateTime.UtcNow.AddHours(7));
            }
        }
    }

    private async Task RunMonthlyBillingAsync(CancellationToken stoppingToken)
    {
        using var scope = scopeFactory.CreateScope();
        var monthlyBillingService = scope.ServiceProvider.GetRequiredService<IMonthlyBillingService>();
        var db = scope.ServiceProvider.GetRequiredService<RoxyDbContext>();

        await ClassStatusSyncHelper.SyncClassStatusesAsync(db, stoppingToken);

        var summary = await monthlyBillingService.GenerateMonthlyTuitionsAsync(
            null,
            null,
            "SuperAdmin",
            null,
            stoppingToken);

        var recipients = await db.Users
            .AsNoTracking()
            .Where(u => u.IsActive && (u.Role == "SuperAdmin" || u.Role == "BranchManager"))
            .Select(u => new { u.Id, u.Role, u.BranchId })
            .ToListAsync(stoppingToken);

        var title = $"Đã tạo khoản thu tháng {summary.Month:D2}/{summary.Year}";
        var nowUtc = DateTime.UtcNow;
        var notifications = new List<Notification>();

        foreach (var user in recipients)
        {
            if (user.Role == "SuperAdmin")
            {
                var uncreatedClasses = summary.UncreatedItems
                    .Select(x => x.ClassName)
                    .Distinct();

                notifications.Add(new Notification
                {
                    UserId = user.Id,
                    Title = title,
                    Body = BuildNotificationBody(
                        summary.CreatedCount,
                        summary.TotalCreatedAmount,
                        summary.SkippedDuplicateCount,
                        summary.UncreatedCount,
                        uncreatedClasses),
                    Type = "Tuition",
                    RefId = null,
                    IsRead = false,
                    CreatedAt = nowUtc
                });
            }
            else if (user.Role == "BranchManager" && user.BranchId.HasValue)
            {
                var branchId = user.BranchId.Value;
                var branchCreated = summary.CreatedItems.Where(x => x.BranchId == branchId).ToList();
                var branchUncreated = summary.UncreatedItems.Where(x => x.BranchId == branchId).ToList();
                var branchSkipped = summary.SkippedDuplicateCountByBranch?.GetValueOrDefault(branchId) ?? 0;

                notifications.Add(new Notification
                {
                    UserId = user.Id,
                    Title = title,
                    Body = BuildNotificationBody(
                        branchCreated.Count,
                        branchCreated.Sum(x => x.Amount),
                        branchSkipped,
                        branchUncreated.Count,
                        branchUncreated.Select(x => x.ClassName).Distinct()),
                    Type = "Tuition",
                    RefId = null,
                    IsRead = false,
                    CreatedAt = nowUtc
                });
            }
        }

        if (notifications.Count > 0)
        {
            db.Notifications.AddRange(notifications);
            await db.SaveChangesAsync(stoppingToken);
        }

        await SendTuitionRemindersAsync(
            db,
            recipients.Select(r => (r.Id, r.Role, r.BranchId)).ToList(),
            stoppingToken);

        var executedAtVn = DateTime.UtcNow.AddHours(7);
        logger.LogInformation(
            "MonthlyBillingBackgroundService hoàn tất lúc {ExecutedAtVn:dd/MM/yyyy HH:mm:ss} (UTC+7) | Period={Month:D2}/{Year} | Created={CreatedCount} | Skipped={SkippedCount} | Uncreated={UncreatedCount} | AdminNotificationsSent={NotifCount}",
            executedAtVn,
            summary.Month,
            summary.Year,
            summary.CreatedCount,
            summary.SkippedDuplicateCount,
            summary.UncreatedCount,
            notifications.Count);
    }

    private static string BuildNotificationBody(
        int createdCount,
        decimal totalAmount,
        int skippedCount,
        int uncreatedCount,
        IEnumerable<string> uncreatedClassNames)
    {
        var body = $"Đã tạo {createdCount} khoản thu (tổng {totalAmount:N0} đ), bỏ qua {skippedCount} khoản trùng, chưa tạo {uncreatedCount} học viên do chưa thiết lập học phí.";
        if (uncreatedCount > 0)
        {
            var classes = uncreatedClassNames.Where(c => !string.IsNullOrWhiteSpace(c)).ToList();
            if (classes.Count > 0)
            {
                body += $" Các lớp cần kiểm tra: {string.Join(", ", classes)}.";
            }
        }

        return body.Length > 1000 ? body[..997] + "..." : body;
    }

    private async Task SendTuitionRemindersAsync(
        RoxyDbContext db,
        IReadOnlyCollection<(int Id, string Role, int? BranchId)> recipients,
        CancellationToken stoppingToken)
    {
        var today = ScheduleShifts.GetVietnamToday();
        var dueSoonLimit = today.AddDays(3);

        var candidates = await db.Tuitions
            .Where(t => !t.IsCancelled &&
                ((t.DueDate >= today && t.DueDate <= dueSoonLimit && t.DueSoonReminderSentAt == null) ||
                 (t.DueDate < today && t.OverdueReminderSentAt == null)))
            .Select(t => new
            {
                Tuition = t,
                StudentFullName = t.Student.FullName,
                ParentId = t.Student.ParentId,
                ConfirmedPaid = t.Payments
                    .Where(p => p.Status == "Confirmed")
                    .Sum(p => (decimal?)p.Amount) ?? 0m
            })
            .ToListAsync(stoppingToken);

        var dueSoonSentCount = 0;
        var overdueSentCount = 0;
        var overdueByBranch = new Dictionary<int, (int Count, decimal TotalAmount)>();

        foreach (var item in candidates)
        {
            var remaining = (item.Tuition.Amount - item.Tuition.Discount) - item.ConfirmedPaid;
            if (remaining <= 0m)
            {
                continue;
            }

            var isDueSoon = item.Tuition.DueDate >= today
                            && item.Tuition.DueDate <= dueSoonLimit
                            && item.Tuition.DueSoonReminderSentAt == null;
            var isOverdue = item.Tuition.DueDate < today
                            && item.Tuition.OverdueReminderSentAt == null;

            if (!isDueSoon && !isOverdue)
            {
                continue;
            }

            Notification? notification = null;
            try
            {
                var nowUtc = DateTime.UtcNow;

                if (item.ParentId > 0)
                {
                    var title = isDueSoon
                        ? "Nhắc học phí sắp đến hạn"
                        : "Thông báo học phí quá hạn";
                    var body = isDueSoon
                        ? $"Khoản thu \"{item.Tuition.Title}\" của học viên {item.StudentFullName} còn nợ {remaining:N0} đ, sắp đến hạn nộp ngày {item.Tuition.DueDate:dd/MM/yyyy}."
                        : $"Khoản thu \"{item.Tuition.Title}\" của học viên {item.StudentFullName} đã quá hạn nộp (hạn {item.Tuition.DueDate:dd/MM/yyyy}), số tiền còn nợ {remaining:N0} đ. Vui lòng liên hệ trung tâm (hotline 0326 538 824) để được hỗ trợ.";

                    notification = new Notification
                    {
                        UserId = item.ParentId,
                        Title = title,
                        Body = TruncateText(body, 1000),
                        Type = "Tuition",
                        RefId = item.Tuition.Id,
                        IsRead = false,
                        CreatedAt = nowUtc
                    };
                    db.Notifications.Add(notification);
                }

                if (isDueSoon)
                {
                    item.Tuition.DueSoonReminderSentAt = nowUtc;
                }
                else
                {
                    item.Tuition.OverdueReminderSentAt = nowUtc;
                }

                await db.SaveChangesAsync(stoppingToken);

                if (isDueSoon)
                {
                    dueSoonSentCount++;
                }
                else
                {
                    overdueSentCount++;
                    var current = overdueByBranch.GetValueOrDefault(item.Tuition.BranchId);
                    overdueByBranch[item.Tuition.BranchId] = (current.Count + 1, current.TotalAmount + remaining);
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                throw;
            }
            catch (Exception ex)
            {
                if (notification != null)
                {
                    db.Entry(notification).State = EntityState.Detached;
                }
                db.Entry(item.Tuition).State = EntityState.Unchanged;

                logger.LogWarning(
                    ex,
                    "Lỗi khi xử lý nhắc học phí cho TuitionId={TuitionId}, BranchId={BranchId}.",
                    item.Tuition.Id,
                    item.Tuition.BranchId);
            }
        }

        var managerNotifCount = 0;
        foreach (var (branchId, stats) in overdueByBranch)
        {
            var branchManagers = recipients
                .Where(r => r.Role == "BranchManager" && r.BranchId == branchId)
                .ToList();

            foreach (var manager in branchManagers)
            {
                var managerNotif = new Notification
                {
                    UserId = manager.Id,
                    Title = $"Tổng hợp học phí quá hạn ngày {today:dd/MM/yyyy}",
                    Body = TruncateText(
                        $"Cơ sở có {stats.Count} khoản học phí quá hạn mới, tổng số tiền còn nợ {stats.TotalAmount:N0} đ.",
                        1000),
                    Type = "Tuition",
                    RefId = null,
                    IsRead = false,
                    CreatedAt = DateTime.UtcNow
                };

                try
                {
                    db.Notifications.Add(managerNotif);
                    await db.SaveChangesAsync(stoppingToken);
                    managerNotifCount++;
                }
                catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
                {
                    throw;
                }
                catch (Exception ex)
                {
                    db.Entry(managerNotif).State = EntityState.Detached;
                    logger.LogWarning(
                        ex,
                        "Lỗi khi gửi thông báo tổng hợp học phí quá hạn cho BranchManager UserId={UserId}, BranchId={BranchId}.",
                        manager.Id,
                        branchId);
                }
            }
        }

        logger.LogInformation(
            "TuitionReminders hoàn tất cho ngày {Today:dd/MM/yyyy} | DueSoonProcessed={DueSoonCount} | OverdueProcessed={OverdueCount} | ManagerSummarySent={ManagerNotifCount}",
            today,
            dueSoonSentCount,
            overdueSentCount,
            managerNotifCount);
    }

    private static string TruncateText(string value, int maxLength) =>
        value.Length > maxLength ? value[..(maxLength - 3)] + "..." : value;
}
