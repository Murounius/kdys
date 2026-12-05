using System.Collections.Concurrent;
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

    // Keşfedilen ancak henüz onaylanmamış Kiosk cihazları
    private static readonly ConcurrentDictionary<string, PendingKioskDevice> _pendingDevices = new();

    public ScreensController(KdysDbContext db, IHubContext<ScreenHub> hub)
    {
        _db = db;
        _hub = hub;
    }

    [HttpGet]
    public async Task<IActionResult> GetAllScreens()
    {
        var screens = await _db.Screens.OrderBy(s => s.GroupName).ThenBy(s => s.Name).ToListAsync();
        return Ok(screens);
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

        // 1. ÖNCE MAC ADRESİNE GÖRE KONTROL ET (MAC Eşleştirme Modu Önceliklidir)
        Screen? screen = null;
        if (!string.IsNullOrWhiteSpace(cleanMac))
        {
            screen = await _db.Screens.FirstOrDefaultAsync(s => s.MacAddress != null && s.MacAddress.ToUpper() == cleanMac);
        }

        // 2. MAC ile eşleşmediyse ve Acil Durum Sabit Cihaz Kodu (?device=...) zorunlu kılınmışsa veya MAC hiç yoksa DeviceCode ile bul
        if (screen == null && !string.IsNullOrWhiteSpace(request.DeviceCode) && (request.ForceDeviceCode || string.IsNullOrWhiteSpace(cleanMac)))
        {
            screen = await _db.Screens.FirstOrDefaultAsync(s => s.DeviceCode == request.DeviceCode);
        }

        if (screen != null)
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
}

public class KioskHandshakeRequest
{
    public string? MacAddress { get; set; }
    public string? DeviceCode { get; set; }
    public string? IpAddress { get; set; }
    public string? Resolution { get; set; }
    public string? PairingCode { get; set; }
    public bool ForceDeviceCode { get; set; } = false;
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
