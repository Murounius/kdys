using System.Text.Json;
using Kdys.Api.Data;
using Kdys.Api.Hubs;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;

namespace Kdys.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class MediaCenterController : ControllerBase
{
    private static readonly object _folderLock = new();
    private static readonly string[] DefaultFolders = { "Arka Plan", "Açılış Programı", "Kürsü" };

    private readonly KdysDbContext _db;
    private readonly IHubContext<ScreenHub> _hub;
    private readonly IConfiguration _config;
    private readonly ILogger<MediaCenterController> _logger;

    public MediaCenterController(
        KdysDbContext db, 
        IHubContext<ScreenHub> hub, 
        IConfiguration config,
        ILogger<MediaCenterController> logger)
    {
        _db = db;
        _hub = hub;
        _config = config;
        _logger = logger;
    }

    /// <summary>
    /// Medya kütüphanesindeki tüm dosyaları (resimler ve videolar) listeler
    /// </summary>
    [HttpGet("files")]
    public IActionResult GetMediaFiles()
    {
        var storageBase = _config["Storage:BasePath"] ?? "/var/kdys/media";
        if (!Directory.Exists(storageBase))
        {
            Directory.CreateDirectory(storageBase);
        }

        var meta = ReadFolderMetadata(storageBase);
        var files = new List<object>();
        var allowedExtensions = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            ".jpg", ".jpeg", ".png", ".webp", ".gif", ".mp4", ".webm", ".mkv"
        };

        try
        {
            var dirInfo = new DirectoryInfo(storageBase);
            var fileList = dirInfo.GetFiles("*.*", SearchOption.AllDirectories);

            foreach (var file in fileList)
            {
                var ext = file.Extension;
                if (!allowedExtensions.Contains(ext)) continue;

                var isVideo = ext.Equals(".mp4", StringComparison.OrdinalIgnoreCase) ||
                              ext.Equals(".webm", StringComparison.OrdinalIgnoreCase) ||
                              ext.Equals(".mkv", StringComparison.OrdinalIgnoreCase);

                // Bağıl URL oluştur: /media/subfolder/file.ext
                var relPath = Path.GetRelativePath(storageBase, file.FullName).Replace('\\', '/');
                var mediaUrl = $"/media/{relPath}";

                meta.FileMap.TryGetValue(mediaUrl, out var vFolder);

                files.Add(new
                {
                    fileName = file.Name,
                    url = mediaUrl,
                    fileSizeBytes = file.Length,
                    fileSizeFormatted = FormatFileSize(file.Length),
                    fileType = isVideo ? "video" : "image",
                    lastModified = file.LastWriteTimeUtc,
                    folder = Path.GetDirectoryName(relPath)?.Replace('\\', '/') ?? "root",
                    virtualFolder = string.IsNullOrWhiteSpace(vFolder) ? "" : vFolder
                });
            }
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Medya dosyaları taranırken hata oluştu.");
            return StatusCode(500, new { message = "Medya diskine erişilemedi." });
        }

        return Ok(files.OrderByDescending(f => ((dynamic)f).lastModified));
    }

    /// <summary>
    /// Sanal klasör listesini ve içlerindeki dosya sayılarını döndürür
    /// </summary>
    [HttpGet("folders")]
    public IActionResult GetFolders()
    {
        var storageBase = _config["Storage:BasePath"] ?? "/var/kdys/media";
        if (!Directory.Exists(storageBase)) Directory.CreateDirectory(storageBase);

        var meta = ReadFolderMetadata(storageBase);
        var existingUrls = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var allowedExtensions = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            ".jpg", ".jpeg", ".png", ".webp", ".gif", ".mp4", ".webm", ".mkv"
        };

        try
        {
            foreach (var file in new DirectoryInfo(storageBase).GetFiles("*.*", SearchOption.AllDirectories))
            {
                if (!allowedExtensions.Contains(file.Extension)) continue;
                var relPath = Path.GetRelativePath(storageBase, file.FullName).Replace('\\', '/');
                existingUrls.Add($"/media/{relPath}");
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Klasör dosya sayısı hesaplanamadı.");
        }

        var counts = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        foreach (var kv in meta.FileMap)
        {
            if (existingUrls.Contains(kv.Key) && !string.IsNullOrWhiteSpace(kv.Value))
            {
                counts[kv.Value] = counts.GetValueOrDefault(kv.Value) + 1;
            }
        }

        var result = meta.Folders.Select(name => new
        {
            name,
            count = counts.GetValueOrDefault(name)
        }).ToList();

        return Ok(result);
    }

    /// <summary>
    /// Yeni sanal klasör oluşturur
    /// </summary>
    [HttpPost("folders")]
    public IActionResult CreateFolder([FromBody] CreateFolderRequest req)
    {
        var name = (req?.Name ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(name))
            return BadRequest(new { success = false, message = "Klasör adı boş olamaz." });
        if (name.Length > 60)
            name = name[..60];

        var storageBase = _config["Storage:BasePath"] ?? "/var/kdys/media";
        if (!Directory.Exists(storageBase)) Directory.CreateDirectory(storageBase);

        lock (_folderLock)
        {
            var meta = ReadFolderMetadataUnsafe(storageBase);
            if (!meta.Folders.Any(f => string.Equals(f, name, StringComparison.OrdinalIgnoreCase)))
            {
                meta.Folders.Add(name);
                WriteFolderMetadataUnsafe(storageBase, meta);
            }
        }

        return Ok(new { success = true, name, message = $"'{name}' klasörü oluşturuldu." });
    }

    /// <summary>
    /// Sanal klasörü siler (dosyalar silinmez, kök dizine döner)
    /// </summary>
    [HttpDelete("folders")]
    public IActionResult DeleteFolder([FromQuery] string name)
    {
        var target = (name ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(target))
            return BadRequest(new { success = false, message = "Klasör adı belirtilmedi." });

        var storageBase = _config["Storage:BasePath"] ?? "/var/kdys/media";
        if (!Directory.Exists(storageBase)) Directory.CreateDirectory(storageBase);

        lock (_folderLock)
        {
            var meta = ReadFolderMetadataUnsafe(storageBase);
            meta.Folders.RemoveAll(f => string.Equals(f, target, StringComparison.OrdinalIgnoreCase));
            var keysToClear = meta.FileMap
                .Where(kv => string.Equals(kv.Value, target, StringComparison.OrdinalIgnoreCase))
                .Select(kv => kv.Key)
                .ToList();
            foreach (var k in keysToClear) meta.FileMap.Remove(k);
            WriteFolderMetadataUnsafe(storageBase, meta);
        }

        return Ok(new { success = true, message = $"'{target}' klasörü kaldırıldı." });
    }

    /// <summary>
    /// Seçilen medya dosyalarını hedef sanal klasöre (veya kök dizine) taşır
    /// </summary>
    [HttpPost("move")]
    public IActionResult MoveFiles([FromBody] MoveMediaRequest req)
    {
        if (req?.Urls == null || req.Urls.Count == 0)
            return BadRequest(new { success = false, message = "Taşınacak dosya seçilmedi." });

        var targetFolder = (req.Folder ?? string.Empty).Trim();
        var storageBase = _config["Storage:BasePath"] ?? "/var/kdys/media";
        if (!Directory.Exists(storageBase)) Directory.CreateDirectory(storageBase);

        lock (_folderLock)
        {
            var meta = ReadFolderMetadataUnsafe(storageBase);
            if (!string.IsNullOrWhiteSpace(targetFolder) &&
                !meta.Folders.Any(f => string.Equals(f, targetFolder, StringComparison.OrdinalIgnoreCase)))
            {
                meta.Folders.Add(targetFolder);
            }

            foreach (var u in req.Urls)
            {
                if (string.IsNullOrWhiteSpace(u)) continue;
                if (string.IsNullOrWhiteSpace(targetFolder))
                    meta.FileMap.Remove(u);
                else
                    meta.FileMap[u] = targetFolder;
            }
            WriteFolderMetadataUnsafe(storageBase, meta);
        }

        return Ok(new
        {
            success = true,
            message = string.IsNullOrWhiteSpace(targetFolder)
                ? $"{req.Urls.Count} dosya ana dizine taşındı."
                : $"{req.Urls.Count} dosya '{targetFolder}' klasörüne taşındı."
        });
    }

    /// <summary>
    /// Bilgisayardan Medya Merkezine dosya yükleme (/var/kdys/media/uploads/)
    /// </summary>
    [HttpPost("upload")]
    [RequestSizeLimit(524_288_000)]
    [RequestFormLimits(MultipartBodyLengthLimit = 524_288_000)]
    public async Task<IActionResult> UploadMedia([FromForm] IFormFile file, [FromForm] string? folder = null)
    {
        if (file == null || file.Length == 0)
            return BadRequest(new { success = false, message = "Lütfen bir dosya seçiniz." });

        var allowedExtensions = new[] { ".jpg", ".jpeg", ".png", ".webp", ".gif", ".mp4", ".webm" };
        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        if (!allowedExtensions.Contains(ext))
            return BadRequest(new { success = false, message = "Desteklenmeyen dosya formatı. (JPG, PNG, WEBP, MP4, WEBM desteklenir)" });

        var storageBase = _config["Storage:BasePath"] ?? "/var/kdys/media";
        var uploadDir = Path.Combine(storageBase, "uploads");
        Directory.CreateDirectory(uploadDir);

        var rawName = Path.GetFileNameWithoutExtension(file.FileName);
        // Türkçe karakterleri normalize et
        rawName = rawName.Replace("ç", "c").Replace("Ç", "C")
                         .Replace("ğ", "g").Replace("Ğ", "G")
                         .Replace("ı", "i").Replace("İ", "I")
                         .Replace("ö", "o").Replace("Ö", "O")
                         .Replace("ş", "s").Replace("Ş", "S")
                         .Replace("ü", "u").Replace("Ü", "U");

        // URL ve Nginx uyumluluğu için sadece alfanumerik ve alt çizgi bırak (#, emoji, parantez kalkar)
        var safeFileName = System.Text.RegularExpressions.Regex.Replace(rawName, @"[^a-zA-Z0-9_\-]", "_");
        while (safeFileName.Contains("__")) safeFileName = safeFileName.Replace("__", "_");
        safeFileName = safeFileName.Trim('_');
        if (string.IsNullOrWhiteSpace(safeFileName)) safeFileName = "afis";
        if (safeFileName.Length > 25) safeFileName = safeFileName[..25];

        var uniqueName = $"{DateTime.UtcNow:yyyyMMdd_HHmmss}_{safeFileName}{ext}";
        var fullPath = Path.Combine(uploadDir, uniqueName);

        using (var stream = new FileStream(fullPath, FileMode.Create))
        {
            await file.CopyToAsync(stream);
        }

        var relUrl = $"/media/uploads/{uniqueName}";
        var isVideo = ext == ".mp4" || ext == ".webm";
        var targetFolder = (folder ?? string.Empty).Trim();

        if (!string.IsNullOrWhiteSpace(targetFolder))
        {
            lock (_folderLock)
            {
                var meta = ReadFolderMetadataUnsafe(storageBase);
                if (!meta.Folders.Any(f => string.Equals(f, targetFolder, StringComparison.OrdinalIgnoreCase)))
                    meta.Folders.Add(targetFolder);
                meta.FileMap[relUrl] = targetFolder;
                WriteFolderMetadataUnsafe(storageBase, meta);
            }
        }

        return Ok(new
        {
            success = true,
            url = relUrl,
            fileName = uniqueName,
            fileType = isVideo ? "video" : "image",
            virtualFolder = targetFolder,
            message = "Dosya başarıyla yüklendi."
        });
    }

    /// <summary>
    /// Medya dosyasını silme
    /// </summary>
    [HttpDelete("file")]
    public IActionResult DeleteFile([FromQuery] string url)
    {
        if (string.IsNullOrWhiteSpace(url) || !url.StartsWith("/media/"))
            return BadRequest(new { message = "Geçersiz dosya yolu." });

        var storageBase = _config["Storage:BasePath"] ?? "/var/kdys/media";
        var relPath = url.Substring("/media/".Length);
        var fullPath = Path.Combine(storageBase, relPath);

        if (System.IO.File.Exists(fullPath))
        {
            try
            {
                System.IO.File.Delete(fullPath);
                lock (_folderLock)
                {
                    var meta = ReadFolderMetadataUnsafe(storageBase);
                    if (meta.FileMap.Remove(url))
                        WriteFolderMetadataUnsafe(storageBase, meta);
                }
                return Ok(new { success = true, message = "Dosya silindi." });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { message = "Dosya silinemedi: " + ex.Message });
            }
        }

        return NotFound(new { message = "Dosya diskte bulunamadı." });
    }

    /// <summary>
    /// Anlık / Süreli Acil Yayın (Override): Seçilen veya Tüm ekranlarda materyali anında zorunlu yayınlar
    /// </summary>
    [HttpPost("broadcast")]
    public async Task<IActionResult> BroadcastOverride([FromBody] BroadcastRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.MediaUrl))
            return BadRequest(new { message = "Yayınlanacak medya seçilmedi." });

        DateTime? expiresAt = null;
        if (request.DurationMinutes > 0)
        {
            expiresAt = DateTime.UtcNow.AddMinutes(request.DurationMinutes);
        }

        var overridePayload = new
        {
            mediaUrl = request.MediaUrl,
            mediaType = request.MediaType ?? (request.MediaUrl.EndsWith(".mp4") ? "video" : "image"),
            title = request.Title ?? "Zorunlu Duyuru",
            durationMinutes = request.DurationMinutes,
            expiresAt = expiresAt?.ToString("o"),
            broadcastedAt = DateTime.UtcNow.ToString("o")
        };

        var payloadJson = System.Text.Json.JsonSerializer.Serialize(overridePayload);

        if (string.Equals(request.Target, "ALL", StringComparison.OrdinalIgnoreCase))
        {
            var screens = await _db.Screens.ToListAsync();
            foreach (var s in screens)
            {
                s.ActiveOverrideJson = payloadJson;
            }
            await _db.SaveChangesAsync();

            // Tüm ekranlara canlı SignalR paketi
            await _hub.Clients.All.SendAsync("EmergencyOverride", overridePayload);
        }
        else if (request.Target.StartsWith("GROUP:", StringComparison.OrdinalIgnoreCase))
        {
            var grpName = request.Target.Substring(6).Trim();
            var grpScreens = await _db.Screens.Where(s => s.GroupName == grpName).ToListAsync();
            foreach (var s in grpScreens)
            {
                s.ActiveOverrideJson = payloadJson;
            }
            await _db.SaveChangesAsync();
            foreach (var s in grpScreens)
            {
                await _hub.Clients.Group($"device_{s.DeviceCode}").SendAsync("EmergencyOverride", overridePayload);
            }
        }
        else
        {
            var screen = await _db.Screens.FirstOrDefaultAsync(s => s.DeviceCode == request.Target);
            if (screen != null)
            {
                screen.ActiveOverrideJson = payloadJson;
                await _db.SaveChangesAsync();
                await _hub.Clients.Group($"device_{request.Target}").SendAsync("EmergencyOverride", overridePayload);
            }
        }

        return Ok(new
        {
            success = true,
            message = request.DurationMinutes > 0 
                ? $"Yayın {request.DurationMinutes} dakika süreyle hedef ekranlara iletildi." 
                : "Yayın süresiz olarak hedef ekranlara iletildi."
        });
    }

    /// <summary>
    /// Zorunlu yayını sonlandırma ve ekranları normal akışına döndürme
    /// </summary>
    [HttpPost("cancel-override")]
    public async Task<IActionResult> CancelOverride([FromBody] CancelBroadcastRequest request)
    {
        if (string.Equals(request.Target, "ALL", StringComparison.OrdinalIgnoreCase))
        {
            var screens = await _db.Screens.ToListAsync();
            foreach (var s in screens)
            {
                s.ActiveOverrideJson = null;
            }
            await _db.SaveChangesAsync();
            await _hub.Clients.All.SendAsync("CancelOverride");
        }
        else if (request.Target.StartsWith("GROUP:", StringComparison.OrdinalIgnoreCase))
        {
            var grpName = request.Target.Substring(6).Trim();
            var grpScreens = await _db.Screens.Where(s => s.GroupName == grpName).ToListAsync();
            foreach (var s in grpScreens)
            {
                s.ActiveOverrideJson = null;
            }
            await _db.SaveChangesAsync();
            foreach (var s in grpScreens)
            {
                await _hub.Clients.Group($"device_{s.DeviceCode}").SendAsync("CancelOverride");
            }
        }
        else
        {
            var screen = await _db.Screens.FirstOrDefaultAsync(s => s.DeviceCode == request.Target);
            if (screen != null)
            {
                screen.ActiveOverrideJson = null;
                await _db.SaveChangesAsync();
                await _hub.Clients.Group($"device_{request.Target}").SendAsync("CancelOverride");
            }
        }

        return Ok(new { success = true, message = "Zorunlu yayın sonlandırıldı, ekranlar normal yayına döndü." });
    }

    private static string GetFolderMetaPath(string storageBase) =>
        Path.Combine(storageBase, ".kdys-media-folders.json");

    private static MediaFolderMetadata ReadFolderMetadata(string storageBase)
    {
        lock (_folderLock)
        {
            return ReadFolderMetadataUnsafe(storageBase);
        }
    }

    private static MediaFolderMetadata ReadFolderMetadataUnsafe(string storageBase)
    {
        var path = GetFolderMetaPath(storageBase);
        if (System.IO.File.Exists(path))
        {
            try
            {
                var json = System.IO.File.ReadAllText(path);
                var parsed = JsonSerializer.Deserialize<MediaFolderMetadata>(json);
                if (parsed != null)
                {
                    parsed.Folders ??= new List<string>();
                    parsed.FileMap ??= new Dictionary<string, string>();
                    return parsed;
                }
            }
            catch { }
        }

        var initial = new MediaFolderMetadata
        {
            Folders = new List<string>(DefaultFolders),
            FileMap = new Dictionary<string, string>()
        };
        WriteFolderMetadataUnsafe(storageBase, initial);
        return initial;
    }

    private static void WriteFolderMetadataUnsafe(string storageBase, MediaFolderMetadata meta)
    {
        try
        {
            var path = GetFolderMetaPath(storageBase);
            var json = JsonSerializer.Serialize(meta, new JsonSerializerOptions { WriteIndented = true });
            System.IO.File.WriteAllText(path, json);
        }
        catch { }
    }

    private static string FormatFileSize(long bytes)
    {
        string[] sizes = { "B", "KB", "MB", "GB", "TB" };
        double len = bytes;
        int order = 0;
        while (len >= 1024 && order < sizes.Length - 1)
        {
            order++;
            len /= 1024;
        }
        return $"{len:0.##} {sizes[order]}";
    }
}

public class BroadcastRequest
{
    public string Target { get; set; } = "ALL"; // "ALL" veya deviceCode örn "KDYS-DINE-01"
    public string MediaUrl { get; set; } = string.Empty;
    public string? MediaType { get; set; } // "image" veya "video"
    public int DurationMinutes { get; set; } = 0; // 0: Sınırsız, >0: Dakika
    public string? Title { get; set; }
}

public class CancelBroadcastRequest
{
    public string Target { get; set; } = "ALL";
}

public class MediaFolderMetadata
{
    public List<string> Folders { get; set; } = new();
    public Dictionary<string, string> FileMap { get; set; } = new();
}

public class CreateFolderRequest
{
    public string Name { get; set; } = string.Empty;
}

public class MoveMediaRequest
{
    public List<string> Urls { get; set; } = new();
    public string? Folder { get; set; }
}
