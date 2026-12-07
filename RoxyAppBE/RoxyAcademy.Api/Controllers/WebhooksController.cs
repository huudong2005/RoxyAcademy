using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using RoxyAcademy.Api.Data;

namespace RoxyAcademy.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class WebhooksController(
    RoxyDbContext db,
    IConfiguration configuration,
    ILogger<WebhooksController> logger)
    : ControllerBase
{
    private const string DefaultZaloAppId = "3821732717632225572";
    private const string RevokeConsentEvent = "user.revoke.consent";

    [HttpPost("zalo/revoke")]
    [AllowAnonymous]
    public async Task<IActionResult> ZaloRevokeConsent()
    {
        var appSecret = configuration["Zalo:AppSecret"]?.Trim();
        if (string.IsNullOrWhiteSpace(appSecret))
        {
            logger.LogError("Chưa cấu hình Zalo:AppSecret trên máy chủ.");
            return StatusCode(StatusCodes.Status500InternalServerError, new { message = "Server configuration error" });
        }

        string rawBody;
        using (var reader = new StreamReader(Request.Body, Encoding.UTF8, detectEncodingFromByteOrderMarks: false, leaveOpen: true))
        {
            rawBody = await reader.ReadToEndAsync();
        }

        if (string.IsNullOrWhiteSpace(rawBody))
        {
            return Unauthorized();
        }

        if (!Request.Headers.TryGetValue("X-ZEvent-Signature", out var signatureValues))
        {
            return Unauthorized();
        }

        var incomingSignature = ExtractSignatureHex(signatureValues.FirstOrDefault());
        if (string.IsNullOrEmpty(incomingSignature))
        {
            return Unauthorized();
        }

        string? eventName;
        string? appId;
        string? userId;
        string? timestamp;

        try
        {
            using var doc = JsonDocument.Parse(rawBody);
            if (doc.RootElement.ValueKind != JsonValueKind.Object)
            {
                return Unauthorized();
            }

            var root = doc.RootElement;
            eventName = ReadStringOrRaw(root, "event");
            appId = ReadStringOrRaw(root, "appId");
            userId = ReadStringOrRaw(root, "userId");
            timestamp = ReadStringOrRaw(root, "timestamp");
        }
        catch (JsonException)
        {
            return Unauthorized();
        }

        if (string.IsNullOrEmpty(appId) || string.IsNullOrEmpty(timestamp))
        {
            return Unauthorized();
        }

        // Công thức chữ ký Zalo Webhook: mac = sha256(appId + data + timeStamp + secret)
        var expectedMac = ComputeSha256Hex($"{appId}{rawBody}{timestamp}{appSecret}");
        if (!FixedTimeHexEquals(expectedMac, incomingSignature))
        {
            logger.LogWarning("Zalo webhook chữ ký không hợp lệ cho appId={AppId}.", appId);
            return Unauthorized();
        }

        var configuredAppId = configuration["Zalo:AppId"]?.Trim();
        var expectedAppId = string.IsNullOrWhiteSpace(configuredAppId) ? DefaultZaloAppId : configuredAppId;

        if (!string.Equals(eventName, RevokeConsentEvent, StringComparison.Ordinal) ||
            !string.Equals(appId, expectedAppId, StringComparison.Ordinal))
        {
            logger.LogInformation("Bỏ qua Zalo webhook event={Event}, appId={AppId}.", eventName, appId);
            return Ok(new { message = "ok" });
        }

        if (string.IsNullOrWhiteSpace(userId))
        {
            return Ok(new { message = "ok" });
        }

        var user = await db.Users.FirstOrDefaultAsync(u => u.ZaloId == userId);
        if (user is null)
        {
            logger.LogInformation("Zalo {Event}: không tìm thấy user khớp ZaloId={ZaloUserId}, timestamp={Timestamp}.", RevokeConsentEvent, userId, timestamp);
            return Ok(new { message = "ok" });
        }

        var wasActive = user.IsActive;
        user.IsActive = false;
        user.ZaloId = null;
        user.Email = null;
        user.AvatarUrl = null;
        user.PasswordHash = null;
        user.FullName = $"Người dùng đã xoá #{user.Id}";
        user.PhoneNumber = $"del_{user.Id}";
        user.UpdatedAt = DateTime.UtcNow;

        if (wasActive && user.Role == "Student")
        {
            var linkedStudents = await db.Students
                .Where(s => s.UserId == user.Id && s.Status != "Dropped" && s.Status != "Paused")
                .ToListAsync();
            foreach (var st in linkedStudents)
            {
                st.Status = "Paused";
                st.UpdatedAt = DateTime.UtcNow;
            }
        }

        await db.SaveChangesAsync();

        logger.LogInformation(
            "Đã xử lý Zalo {Event}: ZaloUserId={ZaloUserId}, UserId={UserId}, EventTimestamp={Timestamp}, ProcessedAtUtc={ProcessedAtUtc}.",
            RevokeConsentEvent,
            userId,
            user.Id,
            timestamp,
            DateTime.UtcNow);

        return Ok(new { message = "ok" });
    }

    private static string? ReadStringOrRaw(JsonElement root, string propertyName)
    {
        if (!root.TryGetProperty(propertyName, out var elem))
        {
            return null;
        }

        return elem.ValueKind switch
        {
            JsonValueKind.String => elem.GetString(),
            JsonValueKind.Number => elem.GetRawText(),
            _ => null
        };
    }

    private static string ExtractSignatureHex(string? headerValue)
    {
        if (string.IsNullOrWhiteSpace(headerValue))
        {
            return string.Empty;
        }

        var trimmed = headerValue.Trim();
        if (trimmed.StartsWith("mac=", StringComparison.OrdinalIgnoreCase))
        {
            trimmed = trimmed[4..].Trim();
        }

        return trimmed.ToLowerInvariant();
    }

    private static string ComputeSha256Hex(string input)
    {
        var hash = SHA256.HashData(Encoding.UTF8.GetBytes(input));
        return Convert.ToHexStringLower(hash);
    }

    private static bool FixedTimeHexEquals(string expectedHex, string actualHex)
    {
        var expectedBytes = Encoding.UTF8.GetBytes(expectedHex);
        var actualBytes = Encoding.UTF8.GetBytes(actualHex);
        return expectedBytes.Length == actualBytes.Length &&
               CryptographicOperations.FixedTimeEquals(expectedBytes, actualBytes);
    }
}
