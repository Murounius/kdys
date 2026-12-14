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
public class ConferenceController : ControllerBase
{
    private readonly KdysDbContext _db;
    private readonly IHubContext<ScreenHub> _hub;

    public ConferenceController(KdysDbContext db, IHubContext<ScreenHub> hub)
    {
        _db = db;
        _hub = hub;
    }

    private static string MakeDeskDeviceCode(string hallCode, int deskNumber)
    {
        var hc = string.IsNullOrWhiteSpace(hallCode) ? "CONF" : hallCode.Trim().ToUpperInvariant();
        return $"KDYS-{hc}-DESK-{deskNumber:D2}";
    }

    private static string MakeLecternDeviceCode(string hallCode)
    {
        var hc = string.IsNullOrWhiteSpace(hallCode) ? "CONF" : hallCode.Trim().ToUpperInvariant();
        return $"KDYS-{hc}-LECTERN";
    }

    private async Task EnsureScreenExists(string deviceCode, string name, string groupName, ScreenType type, ScreenOrientation orient, int? deskNumber = null)
    {
        var existing = await _db.Screens.FirstOrDefaultAsync(s => s.DeviceCode == deviceCode);
        if (existing == null)
        {
            _db.Screens.Add(new Screen
            {
                DeviceCode = deviceCode,
                Name = name,
                GroupName = groupName,
                Type = type,
                Orientation = orient,
                DeskNumber = deskNumber,
                Resolution = orient == ScreenOrientation.Vertical ? "1080x1920" : "1920x1080",
                IsOnline = false,
                CreatedAt = DateTime.UtcNow
            });
        }
    }

    /// <summary>
    /// Sistemdeki TÜM konferans salonlarını, masalarını ve kürsülerini listeler.
    /// </summary>
    [HttpGet("halls")]
    public async Task<IActionResult> GetAllHalls()
    {
        var halls = await _db.Seminars
            .Include(s => s.Speakers)
            .Include(s => s.LecternConfig)
            .OrderBy(s => s.CreatedAt)
            .ToListAsync();

        if (halls.Count == 0)
        {
            var defaultHall = new Seminar
            {
                HallName = "1. Konferans Salonu",
                HallCode = "CONF",
                Title = "Kurumsal Toplantı ve Seminer",
                Subtitle = "1. Konferans Salonu",
                DeskCount = 0,
                HasLectern = false,
                IsActive = true,
                IsDraft = false
            };
            _db.Seminars.Add(defaultHall);
            await _db.SaveChangesAsync();
            halls.Add(defaultHall);
        }

        // Eksik HallCode/HallName varsa geriye dönük doldur
        bool dirty = false;
        int idx = 1;
        foreach (var h in halls)
        {
            if (string.IsNullOrWhiteSpace(h.HallCode))
            {
                h.HallCode = idx == 1 ? "CONF" : $"SALON{idx}";
                dirty = true;
            }
            if (string.IsNullOrWhiteSpace(h.HallName))
            {
                h.HallName = idx == 1 ? "1. Konferans Salonu" : $"{idx}. Konferans Salonu";
                dirty = true;
            }
            idx++;
        }
        if (dirty) await _db.SaveChangesAsync();

        var allScreens = await _db.Screens.ToDictionaryAsync(s => s.DeviceCode);

        var result = halls.Select(h =>
        {
            var deskCount = Math.Max(0, h.DeskCount);
            var desks = new List<object>();
            for (int d = 1; d <= deskCount; d++)
            {
                var code = MakeDeskDeviceCode(h.HallCode, d);
                var sp = h.Speakers.FirstOrDefault(x => x.AssignedDeskNumber == d);
                allScreens.TryGetValue(code, out var scr);
                desks.Add(new
                {
                    deskNumber = d,
                    deviceCode = code,
                    macAddress = scr?.MacAddress,
                    isOnline = scr?.IsOnline ?? false,
                    fullName = sp?.FullName ?? "",
                    title = sp?.Title ?? "",
                    institution = sp?.Institution ?? "",
                    displayMode = sp?.DisplayMode ?? "speaker",
                    mediaUrl = sp?.MediaUrl,
                    customText = sp?.CustomText,
                    scalePercent = sp?.ScalePercent > 0 ? sp.ScalePercent : 100
                });
            }

            var lecCode = MakeLecternDeviceCode(h.HallCode);
            allScreens.TryGetValue(lecCode, out var lecScr);

            var generalScreens = allScreens.Values
                .Where(s => s.Type != ScreenType.ConferenceDesk && s.Type != ScreenType.ConferenceLectern &&
                            string.Equals(s.GroupName?.Trim(), h.HallName?.Trim(), StringComparison.OrdinalIgnoreCase))
                .OrderBy(s => s.DeviceCode)
                .Select(s => new
                {
                    id = s.Id,
                    deviceCode = s.DeviceCode,
                    name = s.Name,
                    macAddress = s.MacAddress,
                    isOnline = s.IsOnline,
                    orientation = s.Orientation.ToString()
                })
                .ToList();

            return new
            {
                id = h.Id,
                hallName = h.HallName,
                hallCode = h.HallCode,
                title = h.Title,
                subtitle = h.Subtitle,
                deskCount,
                hasLectern = h.HasLectern,
                lecternDeviceCode = lecCode,
                lecternMacAddress = lecScr?.MacAddress,
                lecternIsOnline = lecScr?.IsOnline ?? false,
                lectern = h.LecternConfig,
                desks,
                generalScreens,
                themeColor = h.ThemeColor,
                accentColor = h.AccentColor
            };
        }).ToList();

        return Ok(result);
    }

    /// <summary>
    /// Yeni Konferans Salonu oluşturur ve seçilen masa sayısı + kürsü için ekran kayıtlarını otomatik açar.
    /// </summary>
    [HttpPost("halls")]
    public async Task<IActionResult> CreateHall([FromBody] CreateHallDto dto)
    {
        if (string.IsNullOrWhiteSpace(dto.HallName))
            return BadRequest(new { message = "Salon adı zorunludur." });

        var existingCodes = await _db.Seminars.Select(s => s.HallCode).ToListAsync();
        string baseCode;
        if (!string.IsNullOrWhiteSpace(dto.HallCode))
        {
            baseCode = Regex.Replace(dto.HallCode.Trim().ToUpperInvariant(), @"[^A-Z0-9]", "");
        }
        else
        {
            int nextNum = existingCodes.Count + 1;
            baseCode = $"SALON{nextNum}";
            while (existingCodes.Contains(baseCode))
            {
                nextNum++;
                baseCode = $"SALON{nextNum}";
            }
        }
        if (string.IsNullOrWhiteSpace(baseCode)) baseCode = $"SALON{existingCodes.Count + 1}";
        if (existingCodes.Contains(baseCode))
            return BadRequest(new { message = $"'{baseCode}' salon kodu zaten kullanılıyor." });

        int deskCount = Math.Clamp(dto.DeskCount, 0, 30);

        var hall = new Seminar
        {
            HallName = dto.HallName.Trim(),
            HallCode = baseCode,
            Title = string.IsNullOrWhiteSpace(dto.Title) ? dto.HallName.Trim() : dto.Title.Trim(),
            Subtitle = dto.Subtitle?.Trim(),
            DeskCount = deskCount,
            HasLectern = dto.HasLectern,
            IsActive = true,
            IsDraft = false,
            CreatedAt = DateTime.UtcNow,
            LecternConfig = dto.HasLectern ? new LecternConfig
            {
                Mode = LecternMode.InstitutionLogo,
                CustomTitle = dto.HallName.Trim(),
                RemainingMinutes = 15,
                ScalePercent = 100
            } : null
        };

        _db.Seminars.Add(hall);

        for (int i = 1; i <= deskCount; i++)
        {
            await EnsureScreenExists(
                MakeDeskDeviceCode(baseCode, i),
                $"{hall.HallName} — Masa {i}",
                hall.HallName,
                ScreenType.ConferenceDesk,
                ScreenOrientation.Horizontal,
                i
            );
        }

        if (dto.HasLectern)
        {
            await EnsureScreenExists(
                MakeLecternDeviceCode(baseCode),
                $"{hall.HallName} — Kürsü Ekranı",
                hall.HallName,
                ScreenType.ConferenceLectern,
                ScreenOrientation.Vertical,
                null
            );
        }

        await _db.SaveChangesAsync();
        return Ok(new { success = true, hallId = hall.Id, hallCode = hall.HallCode, message = $"'{hall.HallName}' oluşturuldu ({deskCount} masa" + (dto.HasLectern ? " + 1 kürsü)." : ").") });
    }

    /// <summary>
    /// Salon bilgilerini (ad, etkinlik başlığı, alt başlık) günceller.
    /// </summary>
    [HttpPut("halls/{hallId:guid}")]
    public async Task<IActionResult> UpdateHall(Guid hallId, [FromBody] UpdateHallDto dto)
    {
        var hall = await _db.Seminars.FindAsync(hallId);
        if (hall == null) return NotFound(new { message = "Salon bulunamadı." });

        if (!string.IsNullOrWhiteSpace(dto.HallName)) hall.HallName = dto.HallName.Trim();
        if (!string.IsNullOrWhiteSpace(dto.Title)) hall.Title = dto.Title.Trim();
        if (dto.Subtitle != null) hall.Subtitle = dto.Subtitle.Trim();

        await _db.SaveChangesAsync();
        await _hub.Clients.All.SendAsync("ConferenceScreensReload");
        return Ok(new { success = true, message = "Salon bilgileri güncellendi." });
    }

    /// <summary>
    /// Cihaz Eşleştirme Sihirbazı üzerinden salona Kürsü, Masa veya Genel Ekran ekler/eşleştirir.
    /// </summary>
    [HttpPost("halls/{hallId:guid}/register-device")]
    public async Task<IActionResult> RegisterHallDevice(Guid hallId, [FromBody] RegisterHallDeviceDto dto)
    {
        var hall = await _db.Seminars.Include(s => s.LecternConfig).FirstOrDefaultAsync(s => s.Id == hallId);
        if (hall == null) return NotFound(new { message = "Salon bulunamadı." });

        var role = (dto.Role ?? "screen").Trim().ToLowerInvariant();
        var cleanMac = string.IsNullOrWhiteSpace(dto.MacAddress) ? null : dto.MacAddress.Trim().ToUpperInvariant();
        string deviceCode;
        string defaultName;
        ScreenType scrType;
        ScreenOrientation orient;
        int? deskNum = null;

        if (role == "lectern")
        {
            hall.HasLectern = true;
            if (hall.LecternConfig == null)
            {
                hall.LecternConfig = new LecternConfig
                {
                    Mode = LecternMode.InstitutionLogo,
                    CustomTitle = hall.HallName,
                    RemainingMinutes = 15,
                    ScalePercent = 100
                };
            }
            deviceCode = MakeLecternDeviceCode(hall.HallCode);
            defaultName = $"{hall.HallName} — Kürsü";
            scrType = ScreenType.ConferenceLectern;
            orient = ScreenOrientation.Vertical;
        }
        else if (role == "desk")
        {
            hall.DeskCount = Math.Max(0, hall.DeskCount) + 1;
            deskNum = hall.DeskCount;
            deviceCode = MakeDeskDeviceCode(hall.HallCode, deskNum.Value);
            defaultName = $"{hall.HallName} — Masa {deskNum.Value}";
            scrType = ScreenType.ConferenceDesk;
            orient = ScreenOrientation.Horizontal;
        }
        else
        {
            var prefix = $"KDYS-{hall.HallCode}-SCR-";
            var existingCnt = await _db.Screens.CountAsync(s => s.DeviceCode.StartsWith(prefix));
            int seq = existingCnt + 1;
            deviceCode = $"{prefix}{seq:D2}";
            while (await _db.Screens.AnyAsync(s => s.DeviceCode == deviceCode))
            {
                seq++;
                deviceCode = $"{prefix}{seq:D2}";
            }
            defaultName = $"{hall.HallName} — Ekran {seq}";
            scrType = ScreenType.General;
            orient = string.Equals(dto.Orientation, "Vertical", StringComparison.OrdinalIgnoreCase)
                ? ScreenOrientation.Vertical
                : ScreenOrientation.Horizontal;
        }

        // Aynı MAC başka bir ekranda tanımlıysa temizle
        if (!string.IsNullOrEmpty(cleanMac))
        {
            var prevMacScreens = await _db.Screens.Where(s => s.MacAddress == cleanMac && s.DeviceCode != deviceCode).ToListAsync();
            foreach (var p in prevMacScreens) p.MacAddress = null;
        }

        var existing = await _db.Screens.FirstOrDefaultAsync(s => s.DeviceCode == deviceCode);
        if (existing == null)
        {
            _db.Screens.Add(new Screen
            {
                DeviceCode = deviceCode,
                Name = string.IsNullOrWhiteSpace(dto.Name) ? defaultName : dto.Name.Trim(),
                GroupName = hall.HallName,
                MacAddress = cleanMac,
                Type = scrType,
                Orientation = orient,
                DeskNumber = deskNum,
                Resolution = orient == ScreenOrientation.Vertical ? "1080x1920" : "1920x1080",
                IsOnline = false,
                CreatedAt = DateTime.UtcNow
            });
        }
        else
        {
            existing.Name = string.IsNullOrWhiteSpace(dto.Name) ? defaultName : dto.Name.Trim();
            existing.GroupName = hall.HallName;
            existing.Type = scrType;
            existing.Orientation = orient;
            existing.DeskNumber = deskNum;
            if (!string.IsNullOrEmpty(cleanMac)) existing.MacAddress = cleanMac;
        }

        await _db.SaveChangesAsync();
        await _hub.Clients.All.SendAsync("ConferenceScreensReload");
        return Ok(new { success = true, deviceCode, message = $"'{(string.IsNullOrWhiteSpace(dto.Name) ? defaultName : dto.Name.Trim())}' ({deviceCode}) '{hall.HallName}' salonuna eklendi." });
    }

    /// <summary>
    /// Salondaki MAC adresi atanmamış boş/varsayılan masa ve kürsü kayıtlarını temizler.
    /// </summary>
    [HttpPost("halls/{hallId:guid}/clear-empty")]
    public async Task<IActionResult> ClearEmptyHallDevices(Guid hallId)
    {
        var hall = await _db.Seminars.Include(s => s.Speakers).Include(s => s.LecternConfig).FirstOrDefaultAsync(s => s.Id == hallId);
        if (hall == null) return NotFound(new { message = "Salon bulunamadı." });

        var deskPrefix = $"KDYS-{hall.HallCode}-DESK-";
        var deskScreens = await _db.Screens.Where(s => s.DeviceCode.StartsWith(deskPrefix)).ToListAsync();
        int removedCount = 0;

        foreach (var ds in deskScreens)
        {
            if (string.IsNullOrWhiteSpace(ds.MacAddress) && !ds.IsOnline)
            {
                _db.Screens.Remove(ds);
                removedCount++;
            }
        }

        var remainingDesks = deskScreens.Where(ds => !string.IsNullOrWhiteSpace(ds.MacAddress) || ds.IsOnline).ToList();
        hall.DeskCount = remainingDesks.Count > 0 ? remainingDesks.Max(x => x.DeskNumber ?? 0) : 0;

        var lecCode = MakeLecternDeviceCode(hall.HallCode);
        var lecScr = await _db.Screens.FirstOrDefaultAsync(s => s.DeviceCode == lecCode);
        if (lecScr == null || (string.IsNullOrWhiteSpace(lecScr.MacAddress) && !lecScr.IsOnline))
        {
            if (lecScr != null)
            {
                _db.Screens.Remove(lecScr);
                removedCount++;
            }
            hall.HasLectern = false;
        }

        await _db.SaveChangesAsync();
        return Ok(new { success = true, removedCount, message = $"{hall.HallName} içindeki eşleşmemiş boş kayıtlar temizlendi ({removedCount} kayıt)." });
    }

    /// <summary>
    /// Salonu ve ona ait masa/kürsü ekran kayıtlarını siler.
    /// </summary>
    [HttpDelete("halls/{hallId:guid}")]
    public async Task<IActionResult> DeleteHall(Guid hallId)
    {
        var total = await _db.Seminars.CountAsync();
        if (total <= 1)
            return BadRequest(new { message = "Sistemde en az 1 konferans salonu bulunmalıdır." });

        var hall = await _db.Seminars.Include(s => s.Speakers).Include(s => s.LecternConfig).FirstOrDefaultAsync(s => s.Id == hallId);
        if (hall == null) return NotFound(new { message = "Salon bulunamadı." });

        var prefix = $"KDYS-{hall.HallCode}-";
        var hallScreens = await _db.Screens.Where(s => s.DeviceCode.StartsWith(prefix)).ToListAsync();
        if (hallScreens.Count > 0) _db.Screens.RemoveRange(hallScreens);

        _db.Seminars.Remove(hall);
        await _db.SaveChangesAsync();
        return Ok(new { success = true, message = $"'{hall.HallName}' ve bağlı ekranları silindi." });
    }

    /// <summary>
    /// Seçili salona yeni bir akıllı masa ekranı ekler (sınır yoktur).
    /// </summary>
    [HttpPost("halls/{hallId:guid}/desks")]
    public async Task<IActionResult> AddDeskToHall(Guid hallId)
    {
        var hall = await _db.Seminars.FindAsync(hallId);
        if (hall == null) return NotFound(new { message = "Salon bulunamadı." });

        hall.DeskCount = Math.Max(0, hall.DeskCount) + 1;
        int newNum = hall.DeskCount;
        var code = MakeDeskDeviceCode(hall.HallCode, newNum);

        await EnsureScreenExists(
            code,
            $"{hall.HallName} — Masa {newNum}",
            hall.HallName,
            ScreenType.ConferenceDesk,
            ScreenOrientation.Horizontal,
            newNum
        );

        await _db.SaveChangesAsync();
        return Ok(new { success = true, deskNumber = newNum, deviceCode = code, message = $"{hall.HallName} için Masa {newNum} ({code}) eklendi." });
    }

    /// <summary>
    /// Seçili salondan son veya belirli bir masayı kaldırır.
    /// </summary>
    [HttpDelete("halls/{hallId:guid}/desks/{deskNumber:int}")]
    public async Task<IActionResult> RemoveDeskFromHall(Guid hallId, int deskNumber)
    {
        var hall = await _db.Seminars.Include(s => s.Speakers).FirstOrDefaultAsync(s => s.Id == hallId);
        if (hall == null) return NotFound(new { message = "Salon bulunamadı." });

        var code = MakeDeskDeviceCode(hall.HallCode, deskNumber);
        var scr = await _db.Screens.FirstOrDefaultAsync(s => s.DeviceCode == code);
        if (scr != null) _db.Screens.Remove(scr);

        var sp = hall.Speakers.FirstOrDefault(x => x.AssignedDeskNumber == deskNumber);
        if (sp != null) _db.Speakers.Remove(sp);

        if (deskNumber == hall.DeskCount && hall.DeskCount > 0)
        {
            hall.DeskCount--;
        }

        await _db.SaveChangesAsync();
        return Ok(new { success = true, message = $"Masa {deskNumber} kaldırıldı." });
    }

    /// <summary>
    /// Seçili salona Dijital Kürsü ekranı ekler veya kaldırır.
    /// </summary>
    [HttpPost("halls/{hallId:guid}/lectern/toggle")]
    public async Task<IActionResult> ToggleHallLectern(Guid hallId, [FromBody] ToggleLecternDto dto)
    {
        var hall = await _db.Seminars.Include(s => s.LecternConfig).FirstOrDefaultAsync(s => s.Id == hallId);
        if (hall == null) return NotFound(new { message = "Salon bulunamadı." });

        hall.HasLectern = dto.Enabled;
        var code = MakeLecternDeviceCode(hall.HallCode);

        if (dto.Enabled)
        {
            if (hall.LecternConfig == null)
            {
                hall.LecternConfig = new LecternConfig
                {
                    Mode = LecternMode.InstitutionLogo,
                    CustomTitle = hall.HallName,
                    RemainingMinutes = 15,
                    ScalePercent = 100
                };
            }
            await EnsureScreenExists(
                code,
                $"{hall.HallName} — Kürsü Ekranı",
                hall.HallName,
                ScreenType.ConferenceLectern,
                ScreenOrientation.Vertical,
                null
            );
        }
        else
        {
            var scr = await _db.Screens.FirstOrDefaultAsync(s => s.DeviceCode == code);
            if (scr != null) _db.Screens.Remove(scr);
        }

        await _db.SaveChangesAsync();
        return Ok(new { success = true, hasLectern = hall.HasLectern, lecternDeviceCode = code, message = dto.Enabled ? "Salona dijital kürsü ekranı eklendi." : "Dijital kürsü ekranı kaldırıldı." });
    }

    /// <summary>
    /// Seçili salonun belirli bir masasını anlık günceller.
    /// </summary>
    [HttpPost("halls/{hallId:guid}/desk/{deskNumber:int}/update")]
    public async Task<IActionResult> UpdateHallDesk(Guid hallId, int deskNumber, [FromBody] SpeakerUpdateDto dto)
    {
        var hall = await _db.Seminars.Include(s => s.Speakers).FirstOrDefaultAsync(s => s.Id == hallId);
        if (hall == null) return NotFound(new { message = "Salon bulunamadı." });

        return await SaveAndBroadcastDesk(hall, deskNumber, dto);
    }

    /// <summary>
    /// Seçili salonun kürsü ekranını anlık günceller.
    /// </summary>
    [HttpPost("halls/{hallId:guid}/lectern/mode")]
    public async Task<IActionResult> UpdateHallLectern(Guid hallId, [FromBody] LecternConfigDto dto)
    {
        var hall = await _db.Seminars.Include(s => s.LecternConfig).FirstOrDefaultAsync(s => s.Id == hallId);
        if (hall == null) return NotFound(new { message = "Salon bulunamadı." });

        return await SaveAndBroadcastLectern(hall, dto);
    }

    /// <summary>
    /// Evrensel Cihaz Kodu Çözücü (Player için):
    /// Herhangi bir salonun masa veya kürsü cihaz koduna göre ilgili içeriği döndürür.
    /// Örn: KDYS-CONF-DESK-01, KDYS-SALON2-DESK-03, KDYS-SALON2-LECTERN
    /// </summary>
    [HttpGet("by-device/{deviceCode}")]
    public async Task<IActionResult> GetByDeviceCode(string deviceCode)
    {
        var code = (deviceCode ?? string.Empty).Trim().ToUpperInvariant();

        // Format: KDYS-{HALLCODE}-DESK-{NN} veya KDYS-{HALLCODE}-LECTERN
        var deskMatch = Regex.Match(code, @"^KDYS-([A-Z0-9]+)-DESK-(\d+)$");
        if (deskMatch.Success)
        {
            var hallCode = deskMatch.Groups[1].Value;
            var deskNum = int.Parse(deskMatch.Groups[2].Value);
            var hall = await _db.Seminars.Include(s => s.Speakers)
                .FirstOrDefaultAsync(s => s.HallCode.ToUpper() == hallCode)
                ?? await _db.Seminars.Include(s => s.Speakers).FirstOrDefaultAsync(s => s.IsActive);

            if (hall == null) return Ok(new { active = false, message = "Salon bulunamadı." });
            var speaker = hall.Speakers.FirstOrDefault(s => s.AssignedDeskNumber == deskNum && s.IsVisible);

            return Ok(new
            {
                active = true,
                kind = "desk",
                hallName = hall.HallName,
                hallCode = hall.HallCode,
                deskNumber = deskNum,
                seminarTitle = hall.Title,
                seminarSubtitle = hall.Subtitle,
                themeColor = hall.ThemeColor,
                accentColor = hall.AccentColor,
                logoUrl = hall.LogoUrl,
                backgroundImageUrl = hall.BackgroundImageUrl,
                speaker = speaker != null ? new
                {
                    speaker.FullName,
                    speaker.Title,
                    speaker.Institution,
                    speaker.PhotoUrl,
                    displayMode = speaker.DisplayMode ?? "speaker",
                    mediaUrl = speaker.MediaUrl,
                    customText = speaker.CustomText,
                    scalePercent = speaker.ScalePercent > 0 ? speaker.ScalePercent : 100
                } : null
            });
        }

        var lecMatch = Regex.Match(code, @"^KDYS-([A-Z0-9]+)-LECTERN$");
        if (lecMatch.Success)
        {
            var hallCode = lecMatch.Groups[1].Value;
            var hall = await _db.Seminars.Include(s => s.LecternConfig)
                .FirstOrDefaultAsync(s => s.HallCode.ToUpper() == hallCode)
                ?? await _db.Seminars.Include(s => s.LecternConfig).FirstOrDefaultAsync(s => s.IsActive);

            if (hall == null) return Ok(new { active = false, message = "Salon bulunamadı." });
            var lectern = hall.LecternConfig ?? new LecternConfig { Mode = LecternMode.InstitutionLogo };

            return Ok(new
            {
                active = true,
                kind = "lectern",
                hallName = hall.HallName,
                hallCode = hall.HallCode,
                seminarTitle = hall.Title,
                seminarSubtitle = hall.Subtitle,
                themeColor = hall.ThemeColor,
                accentColor = hall.AccentColor,
                logoUrl = hall.LogoUrl,
                backgroundImageUrl = hall.BackgroundImageUrl,
                lecternMode = lectern.Mode.ToString(),
                speakerName = lectern.SpeakerName,
                speakerTitle = lectern.SpeakerTitle,
                remainingMinutes = lectern.RemainingMinutes,
                isTimerRunning = lectern.IsTimerRunning,
                customTitle = lectern.CustomTitle,
                mediaUrl = lectern.MediaUrl,
                scalePercent = lectern.ScalePercent > 0 ? lectern.ScalePercent : 100
            });
        }

        return NotFound(new { message = "Eşleşen salon cihazı bulunamadı." });
    }

    // =========================================================================
    // GERİYE DÖNÜK UYUMLULUK UÇ NOKTALARI (1. Salon / CONF)
    // =========================================================================
    [HttpGet("active")]
    public async Task<IActionResult> GetActiveSeminar()
    {
        var seminar = await _db.Seminars
            .Include(s => s.Speakers)
            .Include(s => s.LecternConfig)
            .OrderBy(s => s.CreatedAt)
            .FirstOrDefaultAsync(s => s.IsActive);

        if (seminar == null) return Ok(new { active = false, message = "Aktif seminer bulunmuyor." });

        return Ok(new
        {
            active = true,
            seminar = new
            {
                seminar.Id,
                seminar.HallName,
                seminar.HallCode,
                seminar.Title,
                seminar.Subtitle,
                seminar.EventDate,
                seminar.ThemeColor,
                seminar.AccentColor,
                seminar.LogoUrl,
                seminar.BackgroundImageUrl,
                speakers = seminar.Speakers.OrderBy(s => s.AssignedDeskNumber ?? 99).ToList(),
                lectern = seminar.LecternConfig
            }
        });
    }

    [HttpGet("desk/{deskNumber}")]
    public async Task<IActionResult> GetDeskContent(int deskNumber)
    {
        return await GetByDeviceCode($"KDYS-CONF-DESK-{deskNumber:D2}");
    }

    [HttpGet("lectern")]
    public async Task<IActionResult> GetLecternContent()
    {
        return await GetByDeviceCode("KDYS-CONF-LECTERN");
    }

    [HttpPost("desk/{deskNumber}/update")]
    public async Task<IActionResult> UpdateSingleDesk(int deskNumber, [FromBody] SpeakerUpdateDto dto)
    {
        var seminar = await _db.Seminars
            .Include(s => s.Speakers)
            .OrderBy(s => s.CreatedAt)
            .FirstOrDefaultAsync(s => s.IsActive);

        if (seminar == null) return NotFound("Aktif seminer bulunamadı.");
        return await SaveAndBroadcastDesk(seminar, deskNumber, dto);
    }

    [HttpPost("publish-all")]
    public async Task<IActionResult> PublishAllConferenceScreens()
    {
        await _hub.Clients.All.SendAsync("ConferenceScreensReload");
        return Ok(new { success = true, message = "Tüm salon ekranlarına yenileme sinyali gönderildi." });
    }

    [HttpPost("lectern/mode")]
    public async Task<IActionResult> UpdateLecternMode([FromBody] LecternConfigDto dto)
    {
        var seminar = await _db.Seminars
            .Include(s => s.LecternConfig)
            .OrderBy(s => s.CreatedAt)
            .FirstOrDefaultAsync(s => s.IsActive);

        if (seminar == null) return NotFound("Aktif seminer bulunamadı.");
        return await SaveAndBroadcastLectern(seminar, dto);
    }

    private async Task<IActionResult> SaveAndBroadcastDesk(Seminar hall, int deskNumber, SpeakerUpdateDto dto)
    {
        if (deskNumber > hall.DeskCount) hall.DeskCount = deskNumber;

        var existingSpeaker = hall.Speakers.FirstOrDefault(s => s.AssignedDeskNumber == deskNumber);
        if (existingSpeaker != null)
        {
            existingSpeaker.FullName = dto.FullName ?? string.Empty;
            existingSpeaker.Title = dto.Title ?? string.Empty;
            existingSpeaker.Institution = dto.Institution ?? string.Empty;
            existingSpeaker.PhotoUrl = dto.PhotoUrl;
            existingSpeaker.DisplayMode = dto.DisplayMode ?? "speaker";
            existingSpeaker.MediaUrl = dto.MediaUrl;
            existingSpeaker.CustomText = dto.CustomText;
            existingSpeaker.ScalePercent = dto.ScalePercent > 0 ? dto.ScalePercent : 100;
            existingSpeaker.IsVisible = true;
        }
        else
        {
            hall.Speakers.Add(new Speaker
            {
                FullName = dto.FullName ?? string.Empty,
                Title = dto.Title ?? string.Empty,
                Institution = dto.Institution ?? string.Empty,
                PhotoUrl = dto.PhotoUrl,
                DisplayMode = dto.DisplayMode ?? "speaker",
                MediaUrl = dto.MediaUrl,
                CustomText = dto.CustomText,
                ScalePercent = dto.ScalePercent > 0 ? dto.ScalePercent : 100,
                AssignedDeskNumber = deskNumber,
                IsVisible = true
            });
        }

        await _db.SaveChangesAsync();

        string targetDeviceCode = MakeDeskDeviceCode(hall.HallCode, deskNumber);
        await _hub.Clients.Group($"device_{targetDeviceCode}").SendAsync("DeskUpdated", new
        {
            hallCode = hall.HallCode,
            deskNumber,
            deviceCode = targetDeviceCode,
            fullName = dto.FullName,
            title = dto.Title,
            institution = dto.Institution,
            photoUrl = dto.PhotoUrl,
            displayMode = dto.DisplayMode ?? "speaker",
            mediaUrl = dto.MediaUrl,
            customText = dto.CustomText,
            scalePercent = dto.ScalePercent > 0 ? dto.ScalePercent : 100
        });

        return Ok(new { success = true, deviceCode = targetDeviceCode, message = $"{hall.HallName} — Masa {deskNumber} güncellendi." });
    }

    private async Task<IActionResult> SaveAndBroadcastLectern(Seminar hall, LecternConfigDto dto)
    {
        if (hall.LecternConfig == null)
        {
            hall.LecternConfig = new LecternConfig();
        }

        hall.LecternConfig.Mode = dto.Mode;
        hall.LecternConfig.SpeakerName = dto.SpeakerName;
        hall.LecternConfig.SpeakerTitle = dto.SpeakerTitle;
        hall.LecternConfig.RemainingMinutes = dto.RemainingMinutes;
        hall.LecternConfig.IsTimerRunning = dto.IsTimerRunning;
        hall.LecternConfig.CustomTitle = dto.CustomTitle;
        hall.LecternConfig.MediaUrl = dto.MediaUrl;
        hall.LecternConfig.ScalePercent = dto.ScalePercent > 0 ? dto.ScalePercent : 100;

        await _db.SaveChangesAsync();

        string lecternCode = MakeLecternDeviceCode(hall.HallCode);
        await _hub.Clients.Group($"device_{lecternCode}").SendAsync("LecternUpdated", dto);

        return Ok(new { success = true, deviceCode = lecternCode, message = $"{hall.HallName} kürsü ekranı güncellendi." });
    }
}

public record SpeakerUpdateDto(string? FullName, string? Title, string? Institution, string? PhotoUrl, string? DisplayMode = "speaker", string? MediaUrl = null, string? CustomText = null, int ScalePercent = 100);
public record LecternConfigDto(LecternMode Mode, string? SpeakerName, string? SpeakerTitle, int RemainingMinutes, bool IsTimerRunning, string? CustomTitle, string? MediaUrl = null, int ScalePercent = 100);
public record CreateHallDto(string HallName, string? HallCode, string? Title, string? Subtitle, int DeskCount = 0, bool HasLectern = false);
public record UpdateHallDto(string? HallName, string? Title, string? Subtitle);
public record ToggleLecternDto(bool Enabled);
public record RegisterHallDeviceDto(string Role, string? MacAddress, string? Name, string? Orientation = "Horizontal");
