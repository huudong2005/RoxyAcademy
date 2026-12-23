using QuestPDF.Drawing;
using QuestPDF.Infrastructure;

namespace RoxyAcademy.Api.Services;

internal static class PdfFontHelper
{
    private static readonly object SyncLock = new();
    private static bool _initialized;

    public static void EnsureInitialized()
    {
        if (_initialized) return;

        lock (SyncLock)
        {
            if (_initialized) return;

            QuestPDF.Settings.License = LicenseType.Community;

            var fontFiles = new[] { "arial.ttf", "arialbd.ttf", "ariali.ttf" };
            var appFontsDir = Path.Combine(AppContext.BaseDirectory, "Fonts");
            var windowsFontsDir = @"C:\Windows\Fonts";

            foreach (var fileName in fontFiles)
            {
                var localPath = Path.Combine(appFontsDir, fileName);
                var fallbackPath = Path.Combine(windowsFontsDir, fileName);
                var pathToUse = File.Exists(localPath)
                    ? localPath
                    : (File.Exists(fallbackPath) ? fallbackPath : null);

                if (pathToUse != null)
                {
                    using var stream = File.OpenRead(pathToUse);
                    FontManager.RegisterFontFromStream(stream);
                }
            }

            _initialized = true;
        }
    }
}
