using Kdys.Api.Data;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;

namespace Kdys.Api.Hubs;

public class ScreenHub : Hub
{
    private readonly KdysDbContext _db;
    private readonly ILogger<ScreenHub> _logger;

    public ScreenHub(KdysDbContext db, ILogger<ScreenHub> logger)
    {
        _db = db;
        _logger = logger;
    }

    /// <summary>
    /// Ekran ilk bağlandığında Cihaz Kodu ile kendini Hub'a kaydeder
    /// </summary>
    public async Task RegisterScreen(string deviceCode)
    {
        var screen = await _db.Screens.FirstOrDefaultAsync(s => s.DeviceCode == deviceCode);
        if (screen != null)
        {
            screen.IsOnline = true;
            screen.LastHeartbeat = DateTime.UtcNow;
            await _db.SaveChangesAsync();

            // Cihazı kendi özel grubuna ve genel grubuna dahil et
            await Groups.AddToGroupAsync(Context.ConnectionId, $"device_{deviceCode}");
            await Groups.AddToGroupAsync(Context.ConnectionId, $"group_{screen.GroupName}");

            _logger.LogInformation("Ekran bağlandı: {DeviceCode} ({Name})", screen.DeviceCode, screen.Name);

            // Yönetim paneline ekranın çevrimiçi olduğunu bildir
            await Clients.Group("admin_dashboard").SendAsync("ScreenStatusChanged", new
            {
                deviceCode = screen.DeviceCode,
                isOnline = true,
                lastSeen = screen.LastHeartbeat
            });
        }
    }

    /// <summary>
    /// Ekranın hayatta olduğunu bildiren düzenli Kalp Atışı (Ping)
    /// </summary>
    public async Task Heartbeat(string deviceCode)
    {
        var screen = await _db.Screens.FirstOrDefaultAsync(s => s.DeviceCode == deviceCode);
        if (screen != null)
        {
            screen.IsOnline = true;
            screen.LastHeartbeat = DateTime.UtcNow;
            await _db.SaveChangesAsync();
        }
    }

    /// <summary>
    /// Yönetici paneli dinleme odası
    /// </summary>
    public async Task JoinAdminDashboard()
    {
        await Groups.AddToGroupAsync(Context.ConnectionId, "admin_dashboard");
    }

    /// <summary>
    /// Canlı Ekran Yayını (WebRTC Sinyalizasyon Odası)
    /// </summary>
    public async Task JoinLiveStreamRoom(string streamId)
    {
        await Groups.AddToGroupAsync(Context.ConnectionId, $"stream_{streamId}");
    }

    public async Task RequestLiveStreamOffer(string streamId)
    {
        await Clients.OthersInGroup($"stream_{streamId}").SendAsync("ViewerJoinedStream", new
        {
            streamId,
            viewerConnectionId = Context.ConnectionId
        });
    }

    public async Task NotifyPublisherReady(string streamId)
    {
        await Clients.OthersInGroup($"stream_{streamId}").SendAsync("PublisherReady", new
        {
            streamId,
            publisherConnectionId = Context.ConnectionId
        });
    }

    public async Task SendRtcOffer(string targetConnectionId, string streamId, string sdpJson)
    {
        await Clients.Client(targetConnectionId).SendAsync("ReceiveRtcOffer", new
        {
            streamId,
            publisherConnectionId = Context.ConnectionId,
            sdp = sdpJson
        });
    }

    public async Task SendRtcAnswer(string targetConnectionId, string streamId, string sdpJson)
    {
        await Clients.Client(targetConnectionId).SendAsync("ReceiveRtcAnswer", new
        {
            streamId,
            viewerConnectionId = Context.ConnectionId,
            sdp = sdpJson
        });
    }

    public async Task SendRtcIceCandidate(string targetConnectionId, string streamId, string candidateJson)
    {
        await Clients.Client(targetConnectionId).SendAsync("ReceiveRtcIceCandidate", new
        {
            streamId,
            fromConnectionId = Context.ConnectionId,
            candidate = candidateJson
        });
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        // Bağlantı koptuğunda kontrol
        await base.OnDisconnectedAsync(exception);
    }
}
