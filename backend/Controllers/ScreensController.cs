using System.Collections.Concurrent;
using System.Text.Json;
using System.Text.RegularExpressions;
using Kdys.Api.Data;
using Kdys.Api.Hubs;
using Kdys.Api.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;

namespace Kdys.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class ScreensController : ControllerBase
{
    private readonly KdysDbContext _db;
    private readonly IHubContext<ScreenHub> _hub;
    private readonly IConfiguration _config;

    // Keşfedilen ancak henüz onaylanmamış Kiosk cihazları
    private static readonly ConcurrentDictionary<string, PendingKioskDevice> _pendingDevices = new();

    public ScreensController(KdysDbContext db, IHubContext<ScreenHub> hub, IConfiguration config)
    {
        _db = db;
        _hub = hub;
        _config = config;
    }

    private string GetUpdatesDirectory()
    {
        var basePath = _config["Storage:BasePath"] ?? "/var/kdys/media";
        var dir = Path.Combine(basePath, "updates");
        Directory.CreateDirectory(dir);
        return dir;
    }

    private static readonly ConcurrentDictionary<string, ScreenLiveTelemetry> _liveTelemetry = new(StringComparer.OrdinalIgnoreCase);

    [HttpGet]
    public async Task<IActionResult> GetAllScreens()
    {
        var screens = await _db.Screens.OrderBy(s => s.GroupName).ThenBy(s => s.Name).ToListAsync();
        var cutoff = DateTime.UtcNow.AddSeconds(-75);
        bool dirty = false;

        var result = new List<object>();
        foreach (var s in screens)
        {
            var tel = _liveTelemetry.TryGetValue(s.DeviceCode, out var t) ? t : null;
            var latestSignal = s.LastHeartbeat ?? DateTime.MinValue;
            if (tel != null && tel.ReportedAtUtc > latestSignal) latestSignal = tel.ReportedAtUtc;

            var actuallyOnline = latestSignal >= cutoff;
            if (s.IsOnline != actuallyOnline)
            {
                s.IsOnline = actuallyOnline;
                dirty = true;
            }

            result.Add(new
            {
                id = s.Id,
                deviceCode = s.DeviceCode,
                name = s.Name,
                groupName = s.GroupName,
                type = s.Type.ToString(),
                orientation = s.Orientation.ToString(),
                macAddress = s.MacAddress,
                ipAddress = s.IpAddress,
                resolution = s.Resolution,
                isOnline = actuallyOnline,
                lastSeenUtc = latestSignal,
                currentConfigJson = s.CurrentConfigJson,
                liveStatus = tel != null && actuallyOnline ? new
                {
                    currentSlide = tel.CurrentSlide,
                    playbackEngine = tel.PlaybackEngine,
                    lastError = tel.LastError,
                    reportedAtUtc = tel.ReportedAtUtc
                } : null
            });
        }

        if (dirty)
        {
            try { await _db.SaveChangesAsync(); } catch { }
        }

        return Ok(result);
    }

    /// <summary>
    /// Açık ekranın anlık durumunu (hangi slayt oynuyor, hangi motor, hata var mı) ve canlı kalp atışını kaydeder.
    /// </summary>
    [HttpPost("{deviceCode}/telemetry")]
    public async Task<IActionResult> ReportScreenTelemetry(string deviceCode, [FromBody] ScreenTelemetryRequest req)
    {
        if (string.IsNullOrWhiteSpace(deviceCode) || req == null) return BadRequest();
        if (req.IsPreview) return Ok(new { ok = true }); // Tarayıcı önizlemesi gerçek TV'yi çevrimiçi yapmaz!

        var now = DateTime.UtcNow;
        _liveTelemetry[deviceCode.Trim()] = new ScreenLiveTelemetry
        {
            CurrentSlide = (req.CurrentSlide ?? "").Trim(),
            PlaybackEngine = (req.PlaybackEngine ?? "").Trim(),
            LastError = (req.LastError ?? "").Trim(),
            ReportedAtUtc = now
        };

        var screen = await _db.Screens.FirstOrDefaultAsync(s => s.DeviceCode == deviceCode);
        if (screen != null)
        {
            screen.IsOnline = true;
            screen.LastHeartbeat = now;
            await _db.SaveChangesAsync();
        }
        return Ok(new { ok = true });
    }

    [HttpGet("{deviceCode}")]
    public async Task<IActionResult> GetScreenByCode(string deviceCode)
    {
        var screen = await _db.Screens.FirstOrDefaultAsync(s => s.DeviceCode == deviceCode);
        if (screen == null) return NotFound(new { message = "Ekran bulunamadı." });
        return Ok(screen);
    }

    /// <summary>
    /// Ağ üzerindeki Kiosk istemcilerinin (Windows, Pardus, Android) sunucu IP'si değişse bile
    /// KDYS sunucusunu otomatik bulmasını sağlayan keşif (discovery) uç noktası.
    /// </summary>
    [HttpGet("discover")]
    public IActionResult DiscoverServer()
    {
        return Ok(new
        {
            service = "KDYS",
            version = "2.0",
            status = "ok",
            serverTime = DateTime.UtcNow
        });
    }

    /// <summary>
    /// Kiosk cihazı ilk açılışta veya kalp atışında (heartbeat) handshake yapar.
    /// Cihaz kayıtlıysa eşleşme bilgilerini döner; değilse MAC ve PIN ile bekleme listesine alır.
    /// </summary>
    [HttpPost("handshake")]
    public async Task<IActionResult> Handshake([FromBody] KioskHandshakeRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.MacAddress) && string.IsNullOrWhiteSpace(request.DeviceCode))
        {
            return BadRequest(new { message = "MAC adresi veya Cihaz Kodu gereklidir." });
        }

        var ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? request.IpAddress ?? "Bilinmiyor";
        var cleanMac = request.MacAddress?.Trim().ToUpper();

        Screen? screen = null;

        // 1. Eğer URL (?device=KOD) / tarayıcı önizlemesi veya acil sabit kod zorlandıysa ÖNCE DeviceCode ile bul
        if (request.ForceDeviceCode && !string.IsNullOrWhiteSpace(request.DeviceCode))
        {
            var codeUpper = request.DeviceCode.Trim().ToUpper();
            screen = await _db.Screens.FirstOrDefaultAsync(s => s.DeviceCode.ToUpper() == codeUpper);
        }

        // 2. Normal Kiosk MAC Eşleştirme (MAC Adresi Önceliklidir)
        if (screen == null && !string.IsNullOrWhiteSpace(cleanMac))
        {
            screen = await _db.Screens.FirstOrDefaultAsync(s => s.MacAddress != null && s.MacAddress.ToUpper() == cleanMac);
        }

        // 3. MAC ile eşleşmediyse ve MAC boşsa DeviceCode ile bul
        if (screen == null && !string.IsNullOrWhiteSpace(request.DeviceCode) && string.IsNullOrWhiteSpace(cleanMac))
        {
            var codeUpper = request.DeviceCode.Trim().ToUpper();
            screen = await _db.Screens.FirstOrDefaultAsync(s => s.DeviceCode.ToUpper() == codeUpper);
        }

        if (screen != null)
        {
            if (!request.IsPreview)
            {
                screen.LastHeartbeat = DateTime.UtcNow;
                screen.IsOnline = true;
                if (!string.IsNullOrWhiteSpace(cleanMac) && string.IsNullOrWhiteSpace(screen.MacAddress))
                {
                    screen.MacAddress = cleanMac;
                }
                if (!string.IsNullOrWhiteSpace(ip)) screen.IpAddress = ip;
                if (!string.IsNullOrWhiteSpace(request.Resolution)) screen.Resolution = request.Resolution;
                await _db.SaveChangesAsync();
            }

            // Varsa aktif zorunlu yayın kontrolü
            object? activeOverride = null;
            if (!string.IsNullOrWhiteSpace(screen.ActiveOverrideJson))
            {
                try { activeOverride = System.Text.Json.JsonSerializer.Deserialize<object>(screen.ActiveOverrideJson); } catch { }
            }

            return Ok(new
            {
                paired = true,
                deviceCode = screen.DeviceCode,
                name = screen.Name,
                type = screen.Type.ToString(),
                orientation = screen.Orientation.ToString(),
                macAddress = screen.MacAddress ?? cleanMac,
                activeOverride
            });
        }

        // 3. Cihaz henüz eşleşmemiş: Keşif listesine al
        var macKey = (cleanMac ?? request.DeviceCode ?? Guid.NewGuid().ToString()).ToUpper();
        var pending = new PendingKioskDevice
        {
            MacAddress = macKey,
            IpAddress = ip,
            Resolution = request.Resolution ?? "1920x1080",
            PairingCode = request.PairingCode ?? new Random().Next(100000, 999999).ToString(),
            DiscoveredAt = DateTime.UtcNow,
            LastSeen = DateTime.UtcNow
        };

        _pendingDevices.AddOrUpdate(macKey, pending, (_, old) =>
        {
            old.LastSeen = DateTime.UtcNow;
            old.IpAddress = ip;
            return old;
        });

        return Ok(new
        {
            paired = false,
            macAddress = macKey,
            pairingCode = pending.PairingCode,
            message = "Cihaz henüz bir ekrana atanmamış. Lütfen Yönetim Paneli > Ekran Yönetimi bölümünden onaylayın."
        });
    }

    /// <summary>
    /// Keşfedilen ancak henüz onaylanmamış Kiosk ekranlarını listeler
    /// </summary>
    [HttpGet("pending")]
    public IActionResult GetPendingDevices()
    {
        // 5 dakikadan eski ping atmayanları temizle
        var cutoff = DateTime.UtcNow.AddMinutes(-5);
        var activePending = _pendingDevices.Values
            .Where(p => p.LastSeen >= cutoff)
            .OrderByDescending(p => p.LastSeen)
            .ToList();

        return Ok(activePending);
    }

    /// <summary>
    /// Yönetim panelinden yeni ekran ekleme veya bekleyen Kiosk ekranını onaylayıp eşleştirme
    /// </summary>
    [HttpPost("pair")]
    public async Task<IActionResult> PairScreen([FromBody] PairScreenRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.DeviceCode) || string.IsNullOrWhiteSpace(request.Name))
        {
            return BadRequest(new { message = "Cihaz kodu ve Ekran Adı zorunludur." });
        }

        var normalizedMac = string.IsNullOrWhiteSpace(request.MacAddress) ? null : request.MacAddress.Trim().ToUpper();

        // Aynı MAC adresi başka bir ekranda kayıtlıysa oradan temizle (çakışmayı önle)
        if (!string.IsNullOrWhiteSpace(normalizedMac))
        {
            var duplicates = await _db.Screens
                .Where(s => s.MacAddress != null && s.MacAddress.ToUpper() == normalizedMac && s.DeviceCode != request.DeviceCode.Trim().ToUpper())
                .ToListAsync();
            foreach (var dup in duplicates)
            {
                dup.MacAddress = null;
                dup.UpdatedAt = DateTime.UtcNow;
            }
        }

        var existing = await _db.Screens.FirstOrDefaultAsync(s => s.DeviceCode == request.DeviceCode.Trim().ToUpper());
        if (existing != null)
        {
            existing.Name = request.Name;
            existing.GroupName = request.GroupName ?? existing.GroupName;
            existing.Type = request.Type;
            existing.Orientation = request.Orientation;
            existing.DeskNumber = request.DeskNumber;
            existing.MacAddress = normalizedMac ?? existing.MacAddress;
            existing.UpdatedAt = DateTime.UtcNow;
        }
        else
        {
            existing = new Screen
            {
                DeviceCode = request.DeviceCode.Trim().ToUpper(),
                Name = request.Name.Trim(),
                GroupName = request.GroupName ?? "Genel",
                Type = request.Type,
                Orientation = request.Orientation,
                DeskNumber = request.DeskNumber,
                MacAddress = normalizedMac,
                IpAddress = request.IpAddress,
                Resolution = request.Resolution ?? "1920x1080",
                IsOnline = true,
                CreatedAt = DateTime.UtcNow
            };
            _db.Screens.Add(existing);
        }

        await _db.SaveChangesAsync();
        await EnsureScreenGroupExistsAsync(existing.GroupName);

        // Bekleyen listesinden kaldır
        if (!string.IsNullOrWhiteSpace(request.MacAddress))
        {
            _pendingDevices.TryRemove(request.MacAddress.ToUpper(), out _);
        }

        // İlgili cihaza veya herkese SignalR ile eşleşme onayı gönder
        await _hub.Clients.All.SendAsync("PairingApproved", new
        {
            macAddress = request.MacAddress,
            deviceCode = existing.DeviceCode,
            name = existing.Name,
            type = existing.Type.ToString()
        });

        return Ok(new { success = true, screen = existing, message = "Ekran başarıyla eşleştirildi ve kaydedildi." });
    }

    /// <summary>
    /// Ekranı sistemden tamamen silme / çıkarma
    /// </summary>
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> DeleteScreen(Guid id)
    {
        var screen = await _db.Screens.FindAsync(id);
        if (screen == null) return NotFound(new { message = "Ekran bulunamadı." });

        var deviceCode = screen.DeviceCode;
        _db.Screens.Remove(screen);
        await _db.SaveChangesAsync();

        // Ekrana eşleşmenin kaldırıldığı bilgisini gönder
        await _hub.Clients.Group($"device_{deviceCode}").SendAsync("ScreenUnregistered");

        return Ok(new { success = true, message = $"{deviceCode} kodlu ekran sistemden çıkarıldı." });
    }

    /// <summary>
    /// Tüm açık ekranlara (veya yalnızca belirli bir cihaza) uzaktan yenileme (ForceReload) komutu gönderir.
    /// Web arayüzü güncellendiğinde sahadaki ekranları tek tıkla tazelemek için kullanılır.
    /// </summary>
    [HttpPost("reload-all")]
    public async Task<IActionResult> ReloadScreens([FromBody] RemoteReloadRequest? request = null)
    {
        var target = request?.DeviceCode?.Trim();
        var payload = new
        {
            reason = string.IsNullOrWhiteSpace(request?.Reason) ? "Yönetici tarafından yenilendi" : request!.Reason,
            triggeredAt = DateTime.UtcNow
        };

        if (string.IsNullOrWhiteSpace(target) || target.Equals("ALL", StringComparison.OrdinalIgnoreCase))
        {
            await _hub.Clients.All.SendAsync("ForceReload", payload);
            return Ok(new { success = true, target = "ALL", message = "Tüm ekranlara yenileme komutu gönderildi." });
        }

        if (target.StartsWith("GROUP:", StringComparison.OrdinalIgnoreCase))
        {
            var grpName = target.Substring(6).Trim();
            var grpScreens = await _db.Screens.Where(s => s.GroupName == grpName).Select(s => s.DeviceCode).ToListAsync();
            foreach (var code in grpScreens)
            {
                await _hub.Clients.Group($"device_{code}").SendAsync("ForceReload", payload);
            }
            return Ok(new { success = true, target, message = $"\"{grpName}\" grubundaki {grpScreens.Count} ekrana yenileme komutu gönderildi." });
        }

        await _hub.Clients.Group($"device_{target}").SendAsync("ForceReload", payload);
        return Ok(new { success = true, target, message = $"{target} ekranına yenileme komutu gönderildi." });
    }

    /// <summary>
    /// Windows istemci uygulamalarının kontrol ettiği güncel kurulum paketi bilgisi.
    /// </summary>
    [HttpGet("client-update")]
    public IActionResult GetClientUpdateInfo()
    {
        try
        {
            var metaPath = Path.Combine(GetUpdatesDirectory(), "latest-windows.json");
            if (!System.IO.File.Exists(metaPath))
            {
                return Ok(new { available = false, message = "Sunucuda yüklü istemci güncellemesi yok." });
            }

            var json = System.IO.File.ReadAllText(metaPath);
            var info = JsonSerializer.Deserialize<ClientUpdateMetadata>(json, new JsonSerializerOptions
            {
                PropertyNameCaseInsensitive = true
            });

            if (info == null || string.IsNullOrWhiteSpace(info.Version) || string.IsNullOrWhiteSpace(info.FileName))
            {
                return Ok(new { available = false });
            }

            var fullExePath = Path.Combine(GetUpdatesDirectory(), info.FileName);
            if (!System.IO.File.Exists(fullExePath))
            {
                return Ok(new { available = false, message = "Güncelleme dosyası diskte bulunamadı." });
            }

            return Ok(new
            {
                available = true,
                version = info.Version,
                fileName = info.FileName,
                downloadUrl = info.DownloadUrl,
                fileSizeBytes = info.FileSizeBytes,
                notes = info.Notes,
                uploadedAt = info.UploadedAt
            });
        }
        catch (Exception ex)
        {
            return Ok(new { available = false, error = ex.Message });
        }
    }

    /// <summary>
    /// Yeni derlenen Windows kurulum dosyasını (KDYS Ekran Setup X.Y.Z.exe) yerel sunucuya yükler
    /// ve bağlı tüm ekranlara sessiz güncelleme sinyali yollar.
    /// </summary>
    [HttpPost("upload-client-update")]
    [RequestSizeLimit(262_144_000)]
    [RequestFormLimits(MultipartBodyLengthLimit = 262_144_000)]
    public async Task<IActionResult> UploadClientUpdate(
        [FromForm] IFormFile? file,
        [FromForm] string? version,
        [FromForm] string? notes)
    {
        if (file == null || file.Length == 0)
            return BadRequest(new { message = "Lütfen bir .exe kurulum dosyası seçin." });

        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        if (ext != ".exe")
            return BadRequest(new { message = "Yalnızca Windows kurulum dosyası (.exe) yüklenebilir." });

        var cleanVersion = (version ?? "").Trim().TrimStart('v', 'V');
        if (string.IsNullOrWhiteSpace(cleanVersion) || !Regex.IsMatch(cleanVersion, @"^\d+(\.\d+){1,3}$"))
            return BadRequest(new { message = "Geçerli bir sürüm numarası girin (ör. 2.1.0)." });

        var updatesDir = GetUpdatesDirectory();
        var safeFileName = $"KDYS_Ekran_Setup_{cleanVersion}.exe";
        var targetPath = Path.Combine(updatesDir, safeFileName);
        var tempPath = targetPath + ".tmp";

        await using (var fs = new FileStream(tempPath, FileMode.Create, FileAccess.Write, FileShare.None))
        {
            await file.CopyToAsync(fs);
        }

        if (System.IO.File.Exists(targetPath))
            System.IO.File.Delete(targetPath);
        System.IO.File.Move(tempPath, targetPath);

        var metadata = new ClientUpdateMetadata
        {
            Version = cleanVersion,
            FileName = safeFileName,
            DownloadUrl = $"/media/updates/{safeFileName}",
            FileSizeBytes = new FileInfo(targetPath).Length,
            Notes = (notes ?? "").Trim(),
            UploadedAt = DateTime.UtcNow
        };

        var metaPath = Path.Combine(updatesDir, "latest-windows.json");
        var metaJson = JsonSerializer.Serialize(metadata, new JsonSerializerOptions
        {
            WriteIndented = true,
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase
        });
        await System.IO.File.WriteAllTextAsync(metaPath, metaJson);

        // Disk dolmaması için en yeni 2 kurulum dosyası dışındakileri temizle
        try
        {
            var oldFiles = new DirectoryInfo(updatesDir)
                .GetFiles("*.exe")
                .OrderByDescending(f => f.LastWriteTimeUtc)
                .Skip(2)
                .ToList();
            foreach (var f in oldFiles) f.Delete();
        }
        catch { /* temizleme kritik değil */ }

        // Bağlı tüm ekranlara yeni sürüm bilgisini anında bildir
        await _hub.Clients.All.SendAsync("ClientUpdateAvailable", metadata);

        return Ok(new
        {
            success = true,
            message = $"v{cleanVersion} kurulum paketi yüklendi ve tüm ekranlara bildirildi.",
            update = metadata
        });
    }

    /// <summary>
    /// Büyük .exe kurulum dosyalarını 2 MB'lık küçük parçalar (chunk) halinde yükler.
    /// Ağ limitleri, proxy zaman aşımı ve güvenlik duvarı TCP resetlerini tamamen aşar.
    /// </summary>
    [HttpPost("client-update-chunk")]
    [RequestSizeLimit(10_485_760)]
    public async Task<IActionResult> UploadClientUpdateChunk(
        [FromQuery] string uploadId,
        [FromQuery] int index = 0,
        [FromQuery] int masked = 0)
    {
        try
        {
            var safeId = Regex.Replace(uploadId ?? "", "[^a-zA-Z0-9_-]", "");
            if (string.IsNullOrWhiteSpace(safeId) || safeId.Length < 4)
                return BadRequest(new { message = "Geçersiz yükleme kimliği." });

            var updatesDir = GetUpdatesDirectory();
            var partPath = Path.Combine(updatesDir, $".tmp_{safeId}.part");

            using var ms = new MemoryStream();
            await Request.Body.CopyToAsync(ms);
            var bytes = ms.ToArray();
            if (bytes.Length == 0)
                return BadRequest(new { message = "Boş veri parçası." });

            if (masked == 1)
            {
                for (int i = 0; i < bytes.Length; i++)
                    bytes[i] = (byte)(bytes[i] ^ 0x5A);
            }

            var mode = index == 0 ? FileMode.Create : FileMode.Append;
            await using (var fs = new FileStream(partPath, mode, FileAccess.Write, FileShare.None))
            {
                await fs.WriteAsync(bytes, 0, bytes.Length);
            }

            return Ok(new { ok = true, index, received = bytes.Length });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { message = "Parça yazılamadı: " + ex.Message });
        }
    }

    /// <summary>
    /// Parçalı yüklenen kurulum dosyasını birleştirip doğrular ve tüm ekranlara bildirir.
    /// </summary>
    [HttpPost("client-update-commit")]
    public async Task<IActionResult> CommitClientUpdate([FromBody] CommitClientUpdateRequest req)
    {
        try
        {
            var safeId = Regex.Replace(req?.UploadId ?? "", "[^a-zA-Z0-9_-]", "");
            var cleanVersion = (req?.Version ?? "").Trim().TrimStart('v', 'V');
            if (string.IsNullOrWhiteSpace(safeId))
                return BadRequest(new { message = "Geçersiz yükleme kimliği." });
            if (string.IsNullOrWhiteSpace(cleanVersion) || !Regex.IsMatch(cleanVersion, @"^\d+(\.\d+){1,3}$"))
                return BadRequest(new { message = "Geçerli bir sürüm numarası girin (ör. 2.1.1)." });

            var updatesDir = GetUpdatesDirectory();
            var partPath = Path.Combine(updatesDir, $".tmp_{safeId}.part");
            if (!System.IO.File.Exists(partPath))
                return BadRequest(new { message = "Yüklenen geçici dosya sunucuda bulunamadı." });

            var actualSize = new FileInfo(partPath).Length;
            if (req!.ExpectedSize > 0 && actualSize != req.ExpectedSize)
            {
                try { System.IO.File.Delete(partPath); } catch { }
                return BadRequest(new { message = $"Dosya boyutu uyuşmadı (beklenen: {req.ExpectedSize}, alınan: {actualSize}). Tekrar deneyin." });
            }

            var safeFileName = $"KDYS_Ekran_Setup_{cleanVersion}.exe";
            var targetPath = Path.Combine(updatesDir, safeFileName);
            if (System.IO.File.Exists(targetPath))
                System.IO.File.Delete(targetPath);
            System.IO.File.Move(partPath, targetPath);

            var metadata = new ClientUpdateMetadata
            {
                Version = cleanVersion,
                FileName = safeFileName,
                DownloadUrl = $"/media/updates/{safeFileName}",
                FileSizeBytes = actualSize,
                Notes = (req.Notes ?? "").Trim(),
                UploadedAt = DateTime.UtcNow
            };

            var metaPath = Path.Combine(updatesDir, "latest-windows.json");
            var metaJson = JsonSerializer.Serialize(metadata, new JsonSerializerOptions
            {
                WriteIndented = true,
                PropertyNamingPolicy = JsonNamingPolicy.CamelCase
            });
            await System.IO.File.WriteAllTextAsync(metaPath, metaJson);

            // Eski .exe ve yarım kalmış .part dosyalarını temizle
            try
            {
                var dirInfo = new DirectoryInfo(updatesDir);
                foreach (var oldExe in dirInfo.GetFiles("*.exe").OrderByDescending(f => f.LastWriteTimeUtc).Skip(2))
                    oldExe.Delete();
                foreach (var oldPart in dirInfo.GetFiles(".tmp_*.part").Where(f => (DateTime.UtcNow - f.LastWriteTimeUtc).TotalHours > 1))
                    oldPart.Delete();
            }
            catch { }

            await _hub.Clients.All.SendAsync("ClientUpdateAvailable", metadata);

            return Ok(new
            {
                success = true,
                message = $"v{cleanVersion} kurulum paketi yüklendi ({(actualSize / (1024.0 * 1024.0)):F1} MB) ve tüm ekranlara bildirildi.",
                update = metadata
            });
        }
        catch (Exception ex)
        {
            return StatusCode(500, new { message = "Kurulum paketi kaydedilemedi: " + ex.Message });
        }
    }

    /// <summary>
    /// Sunucudaki mevcut istemci güncelleme paketini ekranların yeniden denetlemesini tetikler.
    /// </summary>
    [HttpPost("trigger-update-check")]
    public async Task<IActionResult> TriggerClientUpdateCheck()
    {
        var metaPath = Path.Combine(GetUpdatesDirectory(), "latest-windows.json");
        if (!System.IO.File.Exists(metaPath))
            return NotFound(new { message = "Önce sunucuya bir kurulum dosyası (.exe) yükleyin." });

        var json = await System.IO.File.ReadAllTextAsync(metaPath);
        var metadata = JsonSerializer.Deserialize<ClientUpdateMetadata>(json, new JsonSerializerOptions
        {
            PropertyNameCaseInsensitive = true
        });

        await _hub.Clients.All.SendAsync("ClientUpdateAvailable", metadata);
        return Ok(new { success = true, message = $"Tüm ekranlara v{metadata?.Version} güncelleme kontrolü gönderildi." });
    }

    /// <summary>
    /// Android / Google TV APK güncel sürüm bilgisini döndürür.
    /// </summary>
    [HttpGet("android-update")]
    public IActionResult GetAndroidUpdateInfo()
    {
        var metaPath = Path.Combine(GetUpdatesDirectory(), "latest-android.json");
        if (!System.IO.File.Exists(metaPath))
            return Ok(new { available = false });

        try
        {
            var json = System.IO.File.ReadAllText(metaPath);
            var info = JsonSerializer.Deserialize<AndroidUpdateMetadata>(json, new JsonSerializerOptions
            {
                PropertyNameCaseInsensitive = true
            });
            if (info == null) return Ok(new { available = false });
            return Ok(new
            {
                available = true,
                version = info.Version,
                versionCode = info.VersionCode,
                fileName = info.FileName,
                downloadUrl = info.DownloadUrl,
                fileSizeBytes = info.FileSizeBytes,
                notes = info.Notes,
                uploadedAt = info.UploadedAt
            });
        }
        catch
        {
            return Ok(new { available = false });
        }
    }

    /// <summary>
    /// Yönetim panelinden yeni Android / Google TV (.apk) dosyasını yükler ve tüm TV'lere bildirir.
    /// </summary>
    [HttpPost("upload-android-update")]
    [RequestSizeLimit(300_000_000)]
    [RequestFormLimits(MultipartBodyLengthLimit = 300_000_000)]
    public async Task<IActionResult> UploadAndroidUpdate(
        [FromForm] IFormFile file,
        [FromForm] string? version = null,
        [FromForm] int versionCode = 0,
        [FromForm] string? notes = null)
    {
        if (file == null || file.Length == 0)
            return BadRequest(new { success = false, message = "Lütfen bir .apk dosyası seçin." });

        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        if (ext != ".apk")
            return BadRequest(new { success = false, message = "Yalnızca .apk kurulum dosyaları kabul edilir." });

        var ver = (version ?? "").Trim();
        if (string.IsNullOrWhiteSpace(ver)) ver = DateTime.UtcNow.ToString("yyyy.MM.dd");
        if (versionCode <= 0)
        {
            // Otomatik artan versionCode hesapla (mevcut + 1 veya en az 11)
            var existingPath = Path.Combine(GetUpdatesDirectory(), "latest-android.json");
            int prevCode = 10;
            if (System.IO.File.Exists(existingPath))
            {
                try
                {
                    var prev = JsonSerializer.Deserialize<AndroidUpdateMetadata>(System.IO.File.ReadAllText(existingPath), new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
                    if (prev != null && prev.VersionCode >= 10) prevCode = prev.VersionCode;
                }
                catch { }
            }
            versionCode = prevCode + 1;
        }

        var updatesDir = GetUpdatesDirectory();
        var safeVer = System.Text.RegularExpressions.Regex.Replace(ver, @"[^a-zA-Z0-9._\-]", "_");
        var fileName = $"KDYS-Android-GoogleTV-v{safeVer}.apk";
        var fullPath = Path.Combine(updatesDir, fileName);

        using (var fs = new FileStream(fullPath, FileMode.Create))
        {
            await file.CopyToAsync(fs);
        }

        // Sabit indirme yolu olarak da kopyala (kolay erişim için)
        var latestCopy = Path.Combine(updatesDir, "KDYS-Android-GoogleTV.apk");
        System.IO.File.Copy(fullPath, latestCopy, true);

        var metadata = new AndroidUpdateMetadata
        {
            Version = ver,
            VersionCode = versionCode,
            FileName = fileName,
            DownloadUrl = $"/media/updates/{fileName}",
            FileSizeBytes = new FileInfo(fullPath).Length,
            Notes = (notes ?? "").Trim(),
            UploadedAt = DateTime.UtcNow
        };

        var metaPath = Path.Combine(updatesDir, "latest-android.json");
        await System.IO.File.WriteAllTextAsync(metaPath, JsonSerializer.Serialize(metadata, new JsonSerializerOptions { WriteIndented = true }));

        await _hub.Clients.All.SendAsync("AndroidUpdateAvailable", metadata);
        return Ok(new
        {
            success = true,
            metadata,
            message = $"Android TV v{ver} (kod: {versionCode}) yüklendi ve tüm Google TV'lere bildirim gönderildi."
        });
    }

    /// <summary>
    /// Güvenlik duvarı / proxy engeline takılmadan JSON Base64 ile Android APK yükler.
    /// </summary>
    [HttpPost("upload-android-base64")]
    [RequestSizeLimit(100_000_000)]
    public async Task<IActionResult> UploadAndroidUpdateBase64([FromBody] AndroidBase64UploadRequest req)
    {
        if (req == null || string.IsNullOrWhiteSpace(req.Base64Data))
            return BadRequest(new { success = false, message = "APK verisi boş." });

        byte[] bytes;
        try
        {
            var raw = req.Base64Data.Contains(",") ? req.Base64Data.Substring(req.Base64Data.IndexOf(',') + 1) : req.Base64Data;
            bytes = Convert.FromBase64String(raw);
        }
        catch
        {
            return BadRequest(new { success = false, message = "Geçersiz APK dosya verisi." });
        }

        if (bytes.Length == 0)
            return BadRequest(new { success = false, message = "APK dosyası boş." });

        var ver = (req.Version ?? "").Trim();
        if (string.IsNullOrWhiteSpace(ver)) ver = DateTime.UtcNow.ToString("yyyy.MM.dd");
        var versionCode = req.VersionCode;
        if (versionCode <= 0)
        {
            var existingPath = Path.Combine(GetUpdatesDirectory(), "latest-android.json");
            int prevCode = 10;
            if (System.IO.File.Exists(existingPath))
            {
                try
                {
                    var prev = JsonSerializer.Deserialize<AndroidUpdateMetadata>(System.IO.File.ReadAllText(existingPath), new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
                    if (prev != null && prev.VersionCode >= 10) prevCode = prev.VersionCode;
                }
                catch { }
            }
            versionCode = prevCode + 1;
        }

        var updatesDir = GetUpdatesDirectory();
        var safeVer = System.Text.RegularExpressions.Regex.Replace(ver, @"[^a-zA-Z0-9._\-]", "_");
        var fileName = $"KDYS-Android-GoogleTV-v{safeVer}.apk";
        var fullPath = Path.Combine(updatesDir, fileName);

        await System.IO.File.WriteAllBytesAsync(fullPath, bytes);
        var latestCopy = Path.Combine(updatesDir, "KDYS-Android-GoogleTV.apk");
        await System.IO.File.WriteAllBytesAsync(latestCopy, bytes);

        var metadata = new AndroidUpdateMetadata
        {
            Version = ver,
            VersionCode = versionCode,
            FileName = fileName,
            DownloadUrl = $"/media/updates/{fileName}",
            FileSizeBytes = bytes.Length,
            Notes = (req.Notes ?? "").Trim(),
            UploadedAt = DateTime.UtcNow
        };

        var metaPath = Path.Combine(updatesDir, "latest-android.json");
        await System.IO.File.WriteAllTextAsync(metaPath, JsonSerializer.Serialize(metadata, new JsonSerializerOptions { WriteIndented = true }));

        await _hub.Clients.All.SendAsync("AndroidUpdateAvailable", metadata);
        return Ok(new
        {
            success = true,
            metadata,
            message = $"Android TV v{ver} (kod: {versionCode}) yüklendi ve tüm Google TV'lere bildirim gönderildi."
        });
    }

    /// <summary>
    /// Tüm Google TV'lerin sunucudaki güncel APK'yı yeniden denetlemesini tetikler.
    /// </summary>
    [HttpPost("trigger-android-update")]
    public async Task<IActionResult> TriggerAndroidUpdateCheck()
    {
        var metaPath = Path.Combine(GetUpdatesDirectory(), "latest-android.json");
        if (!System.IO.File.Exists(metaPath))
            return NotFound(new { message = "Önce sunucuya bir Android .apk dosyası yükleyin." });

        var json = await System.IO.File.ReadAllTextAsync(metaPath);
        var metadata = JsonSerializer.Deserialize<AndroidUpdateMetadata>(json, new JsonSerializerOptions
        {
            PropertyNameCaseInsensitive = true
        });

        await _hub.Clients.All.SendAsync("AndroidUpdateAvailable", metadata);
        return Ok(new { success = true, message = $"Tüm Google TV'lere v{metadata?.Version} güncelleme sinyali gönderildi." });
    }

    /// <summary>
    /// Tek bir ekranın adını, grubunu, türünü ve kendi bağımsız davranış/kayan yazı profilini kaydeder.
    /// </summary>
    [HttpPut("by-code/{deviceCode}/config")]
    public async Task<IActionResult> UpdateScreenBehaviorConfig(string deviceCode, [FromBody] UpdateScreenBehaviorRequest req)
    {
        var screen = await _db.Screens.FirstOrDefaultAsync(s => s.DeviceCode == deviceCode);
        if (screen == null)
        {
            return NotFound(new { success = false, message = "Ekran bulunamadı." });
        }

        if (!string.IsNullOrWhiteSpace(req.Name)) screen.Name = req.Name.Trim();
        if (!string.IsNullOrWhiteSpace(req.GroupName))
        {
            screen.GroupName = req.GroupName.Trim();
            await EnsureScreenGroupExistsAsync(screen.GroupName);
        }
        if (req.Type.HasValue) screen.Type = req.Type.Value;
        if (req.Orientation.HasValue) screen.Orientation = req.Orientation.Value;
        if (req.CurrentConfigJson != null) screen.CurrentConfigJson = req.CurrentConfigJson;
        screen.UpdatedAt = DateTime.UtcNow;

        await _db.SaveChangesAsync();

        await _hub.Clients.Group($"device_{screen.DeviceCode}").SendAsync("ScreenConfigUpdated", new
        {
            deviceCode = screen.DeviceCode,
            groupName = screen.GroupName
        });

        return Ok(new
        {
            success = true,
            screen,
            message = $"\"{screen.Name}\" ekran davranışı ve ayarları kaydedildi."
        });
    }

    /// <summary>
    /// Veritabanındaki tüm ekran gruplarını ve üye ekran sayılarını döndürür.
    /// </summary>
    [HttpGet("groups")]
    public async Task<IActionResult> GetScreenGroups()
    {
        var groups = await _db.ScreenGroups.OrderBy(g => g.Name).ToListAsync();
        var screens = await _db.Screens.ToListAsync();

        // Ekranlarda olup ScreenGroups'ta olmayan grup adları varsa otomatik ekle
        bool added = false;
        var existingNames = groups.Select(g => g.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var gName in screens.Select(s => s.GroupName).Where(n => !string.IsNullOrWhiteSpace(n)).Distinct())
        {
            var trimmed = gName.Trim();
            if (!existingNames.Contains(trimmed))
            {
                var ng = new ScreenGroup
                {
                    Name = trimmed,
                    IsSynchronized = true,
                    SyncEpochMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()
                };
                _db.ScreenGroups.Add(ng);
                groups.Add(ng);
                existingNames.Add(trimmed);
                added = true;
            }
        }
        if (added) await _db.SaveChangesAsync();

        var result = groups
            .OrderBy(g => g.Name)
            .Select(g =>
            {
                var members = screens.Where(s => string.Equals((s.GroupName ?? "Genel").Trim(), g.Name, StringComparison.OrdinalIgnoreCase)).ToList();
                return new
                {
                    id = g.Id,
                    name = g.Name,
                    description = g.Description,
                    isSynchronized = g.IsSynchronized,
                    syncEpochMs = g.SyncEpochMs,
                    screenCount = members.Count,
                    onlineCount = members.Count(m => m.IsOnline),
                    deviceCodes = members.Select(m => m.DeviceCode).ToList()
                };
            });

        return Ok(result);
    }

    [HttpPost("groups")]
    public async Task<IActionResult> CreateScreenGroup([FromBody] UpsertScreenGroupRequest req)
    {
        var name = (req.Name ?? "").Trim();
        if (string.IsNullOrWhiteSpace(name))
            return BadRequest(new { success = false, message = "Lütfen grup adını girin." });

        var exists = await _db.ScreenGroups.AnyAsync(g => g.Name.ToLower() == name.ToLower());
        if (exists)
            return Conflict(new { success = false, message = $"\"{name}\" adında bir grup zaten mevcut." });

        var grp = new ScreenGroup
        {
            Name = name,
            Description = (req.Description ?? "").Trim(),
            IsSynchronized = req.IsSynchronized,
            SyncEpochMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };
        _db.ScreenGroups.Add(grp);
        await _db.SaveChangesAsync();

        return Ok(new { success = true, group = grp, message = $"\"{name}\" grubu oluşturuldu." });
    }

    [HttpPut("groups/{id:guid}")]
    public async Task<IActionResult> UpdateScreenGroup(Guid id, [FromBody] UpsertScreenGroupRequest req)
    {
        var grp = await _db.ScreenGroups.FindAsync(id);
        if (grp == null) return NotFound(new { success = false, message = "Grup bulunamadı." });

        var oldName = grp.Name;
        var newName = (req.Name ?? "").Trim();
        if (string.IsNullOrWhiteSpace(newName))
            return BadRequest(new { success = false, message = "Grup adı boş olamaz." });

        if (!string.Equals(oldName, newName, StringComparison.OrdinalIgnoreCase))
        {
            var dup = await _db.ScreenGroups.AnyAsync(g => g.Id != id && g.Name.ToLower() == newName.ToLower());
            if (dup) return Conflict(new { success = false, message = $"\"{newName}\" adında başka bir grup var." });
        }

        grp.Name = newName;
        grp.Description = (req.Description ?? "").Trim();
        grp.IsSynchronized = req.IsSynchronized;
        grp.UpdatedAt = DateTime.UtcNow;

        var affected = await _db.Screens.Where(s => s.GroupName == oldName).ToListAsync();
        foreach (var s in affected)
        {
            s.GroupName = newName;
            s.UpdatedAt = DateTime.UtcNow;
        }
        await _db.SaveChangesAsync();

        foreach (var s in affected)
        {
            await _hub.Clients.Group($"device_{s.DeviceCode}").SendAsync("ScreenConfigUpdated", new
            {
                deviceCode = s.DeviceCode,
                groupName = newName
            });
        }

        return Ok(new { success = true, group = grp, message = $"\"{newName}\" grubu güncellendi." });
    }

    [HttpDelete("groups/{id:guid}")]
    public async Task<IActionResult> DeleteScreenGroup(Guid id)
    {
        var grp = await _db.ScreenGroups.FindAsync(id);
        if (grp == null) return NotFound(new { success = false, message = "Grup bulunamadı." });
        if (string.Equals(grp.Name, "Genel", StringComparison.OrdinalIgnoreCase))
            return BadRequest(new { success = false, message = "Varsayılan \"Genel\" grubu silinemez." });

        await EnsureScreenGroupExistsAsync("Genel");
        var members = await _db.Screens.Where(s => s.GroupName == grp.Name).ToListAsync();
        foreach (var m in members)
        {
            m.GroupName = "Genel";
            m.UpdatedAt = DateTime.UtcNow;
        }
        _db.ScreenGroups.Remove(grp);
        await _db.SaveChangesAsync();

        foreach (var m in members)
        {
            await _hub.Clients.Group($"device_{m.DeviceCode}").SendAsync("ScreenConfigUpdated", new
            {
                deviceCode = m.DeviceCode,
                groupName = "Genel"
            });
        }

        return Ok(new { success = true, message = $"\"{grp.Name}\" grubu silindi, ekranları Genel grubuna taşındı." });
    }

    [HttpPost("groups/{id:guid}/sync-now")]
    public async Task<IActionResult> SyncGroupPlaybackNow(Guid id)
    {
        var grp = await _db.ScreenGroups.FindAsync(id);
        if (grp == null) return NotFound(new { success = false, message = "Grup bulunamadı." });

        var nowMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        grp.IsSynchronized = true;
        grp.SyncEpochMs = nowMs;
        grp.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync();

        var members = await _db.Screens.Where(s => s.GroupName == grp.Name).ToListAsync();
        foreach (var m in members)
        {
            await _hub.Clients.Group($"device_{m.DeviceCode}").SendAsync("GroupSyncReset", new
            {
                groupName = grp.Name,
                syncEpochMs = nowMs,
                serverNowMs = nowMs
            });
        }

        return Ok(new { success = true, syncEpochMs = nowMs, count = members.Count, message = $"\"{grp.Name}\" grubundaki {members.Count} ekran aynı anda sıfırdan senkronize edildi." });
    }

    private async Task EnsureScreenGroupExistsAsync(string groupName)
    {
        var trimmed = (groupName ?? "").Trim();
        if (string.IsNullOrEmpty(trimmed)) return;
        var exists = await _db.ScreenGroups.AnyAsync(g => g.Name.ToLower() == trimmed.ToLower());
        if (!exists)
        {
            _db.ScreenGroups.Add(new ScreenGroup
            {
                Name = trimmed,
                IsSynchronized = true,
                SyncEpochMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()
            });
            await _db.SaveChangesAsync();
        }
    }

    /// <summary>
    /// Seçilen ekranları tek seferde belirtilen gruba dahil eder (Yeni grup oluşturma veya grup üyelerini düzenleme).
    /// </summary>
    [HttpPost("groups/assign")]
    public async Task<IActionResult> AssignScreensToGroup([FromBody] AssignScreenGroupRequest req)
    {
        var grp = (req.GroupName ?? "").Trim();
        if (string.IsNullOrWhiteSpace(grp))
            return BadRequest(new { success = false, message = "Lütfen grup adını girin." });

        await EnsureScreenGroupExistsAsync(grp);

        var codes = (req.DeviceCodes ?? new List<string>()).Where(c => !string.IsNullOrWhiteSpace(c)).Select(c => c.Trim()).ToHashSet();
        if (codes.Count == 0)
            return Ok(new { success = true, updatedCount = 0, groupName = grp, message = $"\"{grp}\" grubu kaydedildi." });

        var screens = await _db.Screens.Where(s => codes.Contains(s.DeviceCode)).ToListAsync();
        foreach (var s in screens)
        {
            s.GroupName = grp;
            s.UpdatedAt = DateTime.UtcNow;
        }
        await _db.SaveChangesAsync();

        foreach (var s in screens)
        {
            await _hub.Clients.Group($"device_{s.DeviceCode}").SendAsync("ScreenConfigUpdated", new
            {
                deviceCode = s.DeviceCode,
                groupName = grp
            });
        }

        return Ok(new { success = true, updatedCount = screens.Count, groupName = grp, message = $"{screens.Count} ekran \"{grp}\" grubuna atandı." });
    }

    /// <summary>
    /// Bir ekran grubundaki tüm ekranlara tek seferde davranış modu, özel duyuru, canlı yayın veya kayan yazı ayarı aktarır.
    /// </summary>
    [HttpPost("groups/apply-config")]
    public async Task<IActionResult> ApplyGroupBehaviorConfig([FromBody] ApplyGroupConfigRequest req)
    {
        var grp = (req.GroupName ?? "").Trim();
        if (string.IsNullOrWhiteSpace(grp))
            return BadRequest(new { success = false, message = "Grup adı belirtilmedi." });

        var screens = await _db.Screens.Where(s => s.GroupName == grp).ToListAsync();
        if (screens.Count == 0)
            return NotFound(new { success = false, message = $"\"{grp}\" grubunda kayıtlı ekran bulunamadı." });

        var patchDict = new Dictionary<string, JsonElement>();
        if (!string.IsNullOrWhiteSpace(req.ConfigPatchJson))
        {
            using var doc = JsonDocument.Parse(req.ConfigPatchJson);
            foreach (var prop in doc.RootElement.EnumerateObject())
            {
                patchDict[prop.Name] = prop.Value.Clone();
            }
        }

        foreach (var s in screens)
        {
            var merged = new Dictionary<string, object?>();
            if (!string.IsNullOrWhiteSpace(s.CurrentConfigJson))
            {
                try
                {
                    using var curDoc = JsonDocument.Parse(s.CurrentConfigJson);
                    foreach (var p in curDoc.RootElement.EnumerateObject())
                    {
                        merged[p.Name] = JsonSerializer.Deserialize<object>(p.Value.GetRawText());
                    }
                }
                catch { }
            }

            foreach (var kv in patchDict)
            {
                merged[kv.Key] = JsonSerializer.Deserialize<object>(kv.Value.GetRawText());
            }

            s.CurrentConfigJson = JsonSerializer.Serialize(merged);
            s.UpdatedAt = DateTime.UtcNow;
        }

        await _db.SaveChangesAsync();

        foreach (var s in screens)
        {
            await _hub.Clients.Group($"device_{s.DeviceCode}").SendAsync("ScreenConfigUpdated", new
            {
                deviceCode = s.DeviceCode,
                groupName = grp
            });
        }

        return Ok(new
        {
            success = true,
            updatedCount = screens.Count,
            message = $"\"{grp}\" grubundaki {screens.Count} ekrana yeni yayın/davranış ayarları aktarıldı."
        });
    }
}

public class UpsertScreenGroupRequest
{
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; } = string.Empty;
    public bool IsSynchronized { get; set; } = true;
}

public class UpdateScreenBehaviorRequest
{
    public string? Name { get; set; }
    public string? GroupName { get; set; }
    public ScreenType? Type { get; set; }
    public ScreenOrientation? Orientation { get; set; }
    public string? CurrentConfigJson { get; set; }
}

public class AssignScreenGroupRequest
{
    public string GroupName { get; set; } = string.Empty;
    public List<string> DeviceCodes { get; set; } = new();
}

public class ApplyGroupConfigRequest
{
    public string GroupName { get; set; } = string.Empty;
    public string ConfigPatchJson { get; set; } = "{}";
}

public class RemoteReloadRequest
{
    public string? DeviceCode { get; set; }
    public string? Reason { get; set; }
}

public class ClientUpdateMetadata
{
    public string Version { get; set; } = string.Empty;
    public string FileName { get; set; } = string.Empty;
    public string DownloadUrl { get; set; } = string.Empty;
    public long FileSizeBytes { get; set; }
    public string Notes { get; set; } = string.Empty;
    public DateTime UploadedAt { get; set; }
}

public class AndroidUpdateMetadata
{
    public string Version { get; set; } = string.Empty;
    public int VersionCode { get; set; }
    public string FileName { get; set; } = string.Empty;
    public string DownloadUrl { get; set; } = string.Empty;
    public long FileSizeBytes { get; set; }
    public string Notes { get; set; } = string.Empty;
    public DateTime UploadedAt { get; set; }
}

public class AndroidBase64UploadRequest
{
    public string Base64Data { get; set; } = string.Empty;
    public string? Version { get; set; }
    public int VersionCode { get; set; }
    public string? Notes { get; set; }
}

public class ScreenTelemetryRequest
{
    public string? CurrentSlide { get; set; }
    public string? PlaybackEngine { get; set; }
    public string? LastError { get; set; }
    public bool IsPreview { get; set; } = false;
}

public class ScreenLiveTelemetry
{
    public string CurrentSlide { get; set; } = string.Empty;
    public string PlaybackEngine { get; set; } = string.Empty;
    public string LastError { get; set; } = string.Empty;
    public DateTime ReportedAtUtc { get; set; } = DateTime.UtcNow;
}

public class CommitClientUpdateRequest
{
    public string UploadId { get; set; } = string.Empty;
    public string Version { get; set; } = string.Empty;
    public string? Notes { get; set; }
    public long ExpectedSize { get; set; }
}

public class KioskHandshakeRequest
{
    public string? MacAddress { get; set; }
    public string? DeviceCode { get; set; }
    public string? IpAddress { get; set; }
    public string? Resolution { get; set; }
    public string? PairingCode { get; set; }
    public bool ForceDeviceCode { get; set; } = false;
    public bool IsPreview { get; set; } = false;
}

public class PairScreenRequest
{
    public string DeviceCode { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? GroupName { get; set; } = "Genel";
    public ScreenType Type { get; set; } = ScreenType.General;
    public ScreenOrientation Orientation { get; set; } = ScreenOrientation.Horizontal;
    public int? DeskNumber { get; set; }
    public string? MacAddress { get; set; }
    public string? IpAddress { get; set; }
    public string? Resolution { get; set; }
}

public class PendingKioskDevice
{
    public string MacAddress { get; set; } = string.Empty;
    public string IpAddress { get; set; } = string.Empty;
    public string Resolution { get; set; } = string.Empty;
    public string PairingCode { get; set; } = string.Empty;
    public DateTime DiscoveredAt { get; set; }
    public DateTime LastSeen { get; set; }
}
