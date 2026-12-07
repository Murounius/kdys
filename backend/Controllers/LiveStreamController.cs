using System.Collections.Concurrent;
using Kdys.Api.Data;
using Kdys.Api.Hubs;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;

namespace Kdys.Api.Controllers;

/// <summary>
/// OBS Mantığı Canlı Ekran / Pencere / Bölge Yayını Kontrolcüsü.
/// Hem anında tam ekran canlı yayın (Override) hem de slayt döngüsü içinde
/// belirli süreyle canlı yayın gösterimi için bellek-içi düşük gecikmeli
/// akış tamponu ve kanal durum yönetimi sağlar.
/// </summary>
[ApiController]
[Route("api/[controller]")]
public class LiveStreamController : ControllerBase
{
    private readonly IHubContext<ScreenHub> _hub;
    private readonly KdysDbContext _db;

    private static readonly ConcurrentDictionary<string, LiveStreamChannelState> _channels = new();

    public LiveStreamController(IHubContext<ScreenHub> hub, KdysDbContext db)
    {
        _hub = hub;
        _db = db;
    }

    [HttpGet("channels")]
    public IActionResult GetChannels()
    {
        var now = DateTime.UtcNow;
        var list = _channels.Values
            .Select(c => new
            {
                streamId = c.StreamId,
                title = c.Title,
                target = c.Target,
                mode = c.Mode,
                isLive = c.IsLive && (now - c.LastFrameAt).TotalSeconds < 20,
                startedAt = c.StartedAt,
                lastFrameAt = c.LastFrameAt,
                frameCount = c.FrameCount,
                hasFrame = c.LatestFrameBytes != null && c.LatestFrameBytes.Length > 0,
                width = c.Width,
                height = c.Height
            })
            .OrderByDescending(c => c.isLive)
            .ThenBy(c => c.streamId)
            .ToList();

        return Ok(list);
    }

    [HttpGet("status/{streamId}")]
    public IActionResult GetStatus(string streamId)
    {
        var key = NormalizeId(streamId);
        if (_channels.TryGetValue(key, out var ch))
        {
            var alive = ch.IsLive && (DateTime.UtcNow - ch.LastFrameAt).TotalSeconds < 20;
            return Ok(new
            {
                streamId = ch.StreamId,
                title = ch.Title,
                target = ch.Target,
                mode = ch.Mode,
                isLive = alive,
                hasFrame = ch.LatestFrameBytes != null && ch.LatestFrameBytes.Length > 0,
                frameCount = ch.FrameCount
            });
        }
        return Ok(new { streamId = key, isLive = false, hasFrame = false });
    }

    [HttpPost("start")]
    public async Task<IActionResult> StartStream([FromBody] StartLiveStreamRequest req)
    {
        var key = NormalizeId(string.IsNullOrWhiteSpace(req.StreamId) ? "canli-1" : req.StreamId);
        var state = _channels.GetOrAdd(key, id => new LiveStreamChannelState { StreamId = id });

        state.Title = string.IsNullOrWhiteSpace(req.Title) ? "Canlı Ekran Yayını" : req.Title.Trim();
        state.Target = string.IsNullOrWhiteSpace(req.Target) ? "SLIDE_ONLY" : req.Target.Trim();
        state.Mode = string.IsNullOrWhiteSpace(req.Mode) ? "slide" : req.Mode.Trim();
        state.IsLive = true;
        state.StartedAt = DateTime.UtcNow;
        state.LastFrameAt = DateTime.UtcNow;
        state.FrameCount = 0;

        var payload = new
        {
            streamId = state.StreamId,
            title = state.Title,
            target = state.Target,
            mode = state.Mode
        };

        if (string.Equals(state.Target, "ALL", StringComparison.OrdinalIgnoreCase))
        {
            await _hub.Clients.All.SendAsync("LiveStreamStarted", payload);
        }
        else if (state.Target.StartsWith("GROUP:", StringComparison.OrdinalIgnoreCase))
        {
            var grpName = state.Target.Substring(6).Trim();
            var codes = await _db.Screens.Where(s => s.GroupName == grpName).Select(s => s.DeviceCode).ToListAsync();
            foreach (var code in codes)
            {
                await _hub.Clients.Group($"device_{code}").SendAsync("LiveStreamStarted", payload);
            }
        }
        else if (!string.Equals(state.Target, "SLIDE_ONLY", StringComparison.OrdinalIgnoreCase))
        {
            await _hub.Clients.Group($"device_{state.Target}").SendAsync("LiveStreamStarted", payload);
        }
        else
        {
            // Slayt döngüsündeki ekranlara canlı kanalın hazır olduğunu bildir
            await _hub.Clients.All.SendAsync("LiveStreamChannelUpdated", payload);
        }

        return Ok(new { success = true, channel = payload });
    }

    [HttpPost("stop")]
    public async Task<IActionResult> StopStream([FromBody] StopLiveStreamRequest req)
    {
        var key = NormalizeId(string.IsNullOrWhiteSpace(req.StreamId) ? "canli-1" : req.StreamId);
        if (_channels.TryGetValue(key, out var state))
        {
            state.IsLive = false;
            state.LatestFrameBytes = null;
        }

        var payload = new { streamId = key };
        await _hub.Clients.All.SendAsync("LiveStreamStopped", payload);
        return Ok(new { success = true, streamId = key });
    }

    /// <summary>
    /// Yönetici bilgisayarından kırpılmış/seçilmiş ekran karesini (JPEG) alır.
    /// </summary>
    [HttpPost("frame/{streamId}")]
    [RequestSizeLimit(10_485_760)]
    public async Task<IActionResult> UploadFrame(string streamId, [FromQuery] int w = 0, [FromQuery] int h = 0)
    {
        var key = NormalizeId(streamId);
        using var ms = new MemoryStream();
        await Request.Body.CopyToAsync(ms);
        var bytes = ms.ToArray();
        if (bytes.Length == 0)
        {
            return BadRequest(new { message = "Boş görüntü karesi." });
        }

        var state = _channels.GetOrAdd(key, id => new LiveStreamChannelState
        {
            StreamId = id,
            Title = "Canlı Ekran Yayını",
            Target = "SLIDE_ONLY",
            Mode = "slide",
            StartedAt = DateTime.UtcNow
        });

        state.LatestFrameBytes = bytes;
        state.IsLive = true;
        state.LastFrameAt = DateTime.UtcNow;
        state.FrameCount++;
        if (w > 0) state.Width = w;
        if (h > 0) state.Height = h;

        return Ok(new { ok = true, frameCount = state.FrameCount });
    }

    /// <summary>
    /// Oynatıcı ekranlar için en son canlı yayın karesini JPEG olarak döndürür.
    /// </summary>
    [HttpGet("frame/{streamId}")]
    public IActionResult GetLatestFrame(string streamId)
    {
        var key = NormalizeId(streamId);
        Response.Headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0";
        Response.Headers["Pragma"] = "no-cache";

        if (!_channels.TryGetValue(key, out var state) ||
            !state.IsLive ||
            state.LatestFrameBytes == null ||
            (DateTime.UtcNow - state.LastFrameAt).TotalSeconds > 20)
        {
            return NotFound();
        }

        return File(state.LatestFrameBytes, "image/jpeg");
    }

    private static string NormalizeId(string raw)
    {
        var clean = new string(raw.Trim().ToLowerInvariant().Where(c => char.IsLetterOrDigit(c) || c == '-' || c == '_').ToArray());
        return string.IsNullOrWhiteSpace(clean) ? "canli-1" : clean;
    }
}

public class LiveStreamChannelState
{
    public string StreamId { get; set; } = "canli-1";
    public string Title { get; set; } = "Canlı Ekran Yayını";
    public string Target { get; set; } = "SLIDE_ONLY";
    public string Mode { get; set; } = "slide";
    public bool IsLive { get; set; } = false;
    public DateTime StartedAt { get; set; } = DateTime.UtcNow;
    public DateTime LastFrameAt { get; set; } = DateTime.MinValue;
    public long FrameCount { get; set; } = 0;
    public int Width { get; set; } = 1280;
    public int Height { get; set; } = 720;
    public byte[]? LatestFrameBytes { get; set; }
}

public class StartLiveStreamRequest
{
    public string? StreamId { get; set; }
    public string? Title { get; set; }
    public string? Target { get; set; } // "ALL", "KDYS-DINE-01", "SLIDE_ONLY"
    public string? Mode { get; set; }   // "fullscreen" | "slide"
}

public class StopLiveStreamRequest
{
    public string? StreamId { get; set; }
}
