using System.Text.Json;
using System.Text.Json.Serialization;

namespace RoxyAcademy.Api.Converters;

internal static class UtcDateTimeHelper
{
    public static DateTime NormalizeToUtc(DateTime value) => value.Kind switch
    {
        DateTimeKind.Utc => value,
        DateTimeKind.Local => value.ToUniversalTime(),
        _ => DateTime.SpecifyKind(value, DateTimeKind.Utc)
    };
}

/// <summary>
/// Ensures all DateTime values are serialized as ISO-8601 UTC with trailing 'Z'
/// and deserialized as DateTimeKind.Utc.
/// </summary>
public sealed class UtcDateTimeJsonConverter : JsonConverter<DateTime>
{
    public override DateTime Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        return UtcDateTimeHelper.NormalizeToUtc(reader.GetDateTime());
    }

    public override void Write(Utf8JsonWriter writer, DateTime value, JsonSerializerOptions options)
    {
        writer.WriteStringValue(UtcDateTimeHelper.NormalizeToUtc(value));
    }
}

/// <summary>
/// Ensures all nullable DateTime? values are serialized as ISO-8601 UTC with trailing 'Z'
/// and deserialized as DateTimeKind.Utc when non-null.
/// </summary>
public sealed class NullableUtcDateTimeJsonConverter : JsonConverter<DateTime?>
{
    public override DateTime? Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        if (reader.TokenType == JsonTokenType.Null)
            return null;

        return UtcDateTimeHelper.NormalizeToUtc(reader.GetDateTime());
    }

    public override void Write(Utf8JsonWriter writer, DateTime? value, JsonSerializerOptions options)
    {
        if (!value.HasValue)
        {
            writer.WriteNullValue();
            return;
        }

        writer.WriteStringValue(UtcDateTimeHelper.NormalizeToUtc(value.Value));
    }
}
