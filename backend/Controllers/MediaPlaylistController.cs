using Kdys.Api.Data;
using Kdys.Api.Hubs;
using Kdys.Api.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;

namespace Kdys.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class MediaPlaylistController : ControllerBase
{
    private readonly KdysDbContext _db;
    private readonly IHubContext<ScreenHub> _hub;

    public MediaPlaylistController(KdysDbContext db, IHubContext<ScreenHub> hub)
    {
        _db = db;
        _hub = hub;
    }

    /// <summary>
    /// Google TV, Akıllı Tahta, Sinevizyon veya Koridor Ekranları için Yayın Listesi
    /// </summary>
    [HttpGet("{deviceCode}")]
    public async Task<IActionResult> GetScreenPlaylist(string deviceCode)
    {
        var screen = await _db.Screens.FirstOrDefaultAsync(s => s.DeviceCode == deviceCode);
        
        // Ekran henüz kayıtlı değilse otomatik genel ekran olarak kaydet (Plug & Play)
        if (screen == null)
        {
            screen = new Screen
            {
                DeviceCode = deviceCode,
                Name = deviceCode.Contains("TV") ? "Akıllı TV Ekranı" :
                       deviceCode.Contains("BOARD") ? "Akıllı Tahta Ekranı" :
                       deviceCode.Contains("SINE") ? "Sinevizyon Ekranı" : "Genel Yayın Ekranı",
                GroupName = "Genel",
                Type = ScreenType.General,
                Orientation = ScreenOrientation.Horizontal,
                Resolution = "1920x1080",
                IsOnline = true,
                LastHeartbeat = DateTime.UtcNow
            };
            _db.Screens.Add(screen);
            await _db.SaveChangesAsync();
        }

        // Aktif Duyurular
        var announcements = await _db.Announcements
            .Where(a => a.IsActive)
            .OrderByDescending(a => a.Priority)
            .ToListAsync();

        // Örnek Oynatma Listesi (Video ve Afiş Akışı)
        var playlistItems = new List<object>
        {
            new
            {
                id = 1,
                type = "image",
                title = "Kurumsal Bilgilendirme",
                subtitle = "Dijital Yayın ve Etkinlik Sistemi",
                url = "/media/announcements/sample-banner.jpg",
                durationSeconds = 12,
                backgroundColor = "#0f172a"
            },
            new
            {
                id = 2,
                type = "notice",
                title = "Önemli Kurum Duyurusu",
                subtitle = "Tüm personel ve ziyaretçilerimizin dikkatine",
                contentText = announcements.FirstOrDefault()?.ContentText ?? "Kurumumuz konferans ve seminer programları güncellenmiştir. Detaylı bilgiye web sitemizden ulaşabilirsiniz.",
                durationSeconds = 15,
                backgroundColor = "#1e1b4b"
            }
        };

        return Ok(new
        {
            deviceCode = screen.DeviceCode,
            screenName = screen.Name,
            screenType = screen.Type.ToString(),
            orientation = screen.Orientation.ToString(),
            showHeader = true,
            institutionName = "KURUMSAL DİJİTAL YAYIN SİSTEMİ",
            marqueeText = "Kurumumuza hoş geldiniz • Güncel etkinlik ve duyurular için ekranlarımızı takip edebilirsiniz.",
            items = playlistItems
        });
    }

    /// <summary>
    /// Belirli bir TV, Akıllı Tahta veya Sinevizyona anlık video / sunum / yayın tetikleme
    /// </summary>
    [HttpPost("{deviceCode}/push")]
    public async Task<IActionResult> PushContent(string deviceCode, [FromBody] object payload)
    {
        await _hub.Clients.Group($"device_{deviceCode}").SendAsync("PlaylistUpdated", payload);
        return Ok(new { success = true, message = $"{deviceCode} ekranına yayın güncellemesi iletildi." });
    }
}
