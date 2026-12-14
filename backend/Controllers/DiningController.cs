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
public class DiningController : ControllerBase
{
    private readonly KdysDbContext _db;
    private readonly IHubContext<ScreenHub> _hub;
    private readonly IConfiguration _configuration;
    private readonly ILogger<DiningController> _logger;

    public DiningController(
        KdysDbContext db, 
        IHubContext<ScreenHub> hub, 
        IConfiguration configuration,
        ILogger<DiningController> logger)
    {
        _db = db;
        _hub = hub;
        _configuration = configuration;
        _logger = logger;
    }

    /// <summary>
    /// Yemekhane ekranı için canlı yayın verisi.
    /// Günlük 3 Öğün Sistemi (Kahvaltı, Öğle, Akşam)
    /// Aktif öğün büyük kartta, sıradaki 2 öğün 1 sütun 2 satır şeklinde yan yana döner.
    /// </summary>
    [HttpGet("screen-data")]
    public async Task<IActionResult> GetDiningScreenData([FromQuery] string deviceCode = "KDYS-DINE-01", [FromQuery] string? refDate = null)
    {
        var screen = await _db.Screens.FirstOrDefaultAsync(s => s.DeviceCode == deviceCode);
        var grpName = (screen?.GroupName ?? "Genel").Trim();
        var screenGroup = await _db.ScreenGroups.FirstOrDefaultAsync(g => g.Name == grpName);
        var config = await _db.DiningScreenConfigs.FirstOrDefaultAsync() ?? new DiningScreenConfig();

        var nowTurkey = TimeZoneInfo.ConvertTimeFromUtc(
            DateTime.UtcNow, 
            TimeZoneInfo.FindSystemTimeZoneById("Turkey Standard Time")
        );

        var curTime = nowTurkey.TimeOfDay;
        var today = DateOnly.FromDateTime(nowTurkey);
        var tomorrow = today.AddDays(1);

        TimeSpan bStart = TimeSpan.TryParse(config.BreakfastStartTime, out var bt) ? bt : new TimeSpan(22, 0, 0);
        TimeSpan lStart = TimeSpan.TryParse(config.LunchStartTime, out var lt) ? lt : new TimeSpan(10, 0, 0);
        TimeSpan dStart = TimeSpan.TryParse(config.DinnerStartTime, out var dt) ? dt : new TimeSpan(15, 0, 0);

        // Hangi öğün aktif ve sıradaki 2 öğün hangileri?
        DateOnly activeDate;
        string activeMealType;

        DateOnly next1Date, next2Date;
        string next1MealType, next2MealType;

        if (curTime >= bStart)
        {
            // Gece 22:00 sonrası -> Yarının Kahvaltısı
            activeDate = tomorrow;
            activeMealType = "Breakfast";

            next1Date = tomorrow; next1MealType = "Lunch";
            next2Date = tomorrow; next2MealType = "Dinner";
        }
        else if (curTime < lStart)
        {
            // Sabah 00:00 - 10:00 -> Bugünün Kahvaltısı
            activeDate = today;
            activeMealType = "Breakfast";

            next1Date = today; next1MealType = "Lunch";
            next2Date = today; next2MealType = "Dinner";
        }
        else if (curTime >= lStart && curTime < dStart)
        {
            // Saat 10:00 - 15:00 -> Bugünün Öğle Yemeği
            activeDate = today;
            activeMealType = "Lunch";

            next1Date = today; next1MealType = "Dinner";
            next2Date = tomorrow; next2MealType = "Breakfast";
        }
        else
        {
            // Saat 15:00 - 22:00 -> Bugünün Akşam Yemeği
            activeDate = today;
            activeMealType = "Dinner";

            next1Date = tomorrow; next1MealType = "Breakfast";
            next2Date = tomorrow; next2MealType = "Lunch";
        }

        // İlgili günlerin menülerini çek
        var datesToFetch = new HashSet<DateOnly> { activeDate, next1Date, next2Date, today, tomorrow };
        var menus = await _db.DailyMenus
            .Where(m => datesToFetch.Contains(m.MenuDate))
            .ToDictionaryAsync(m => m.MenuDate);

        var allDishesList = await _db.Dishes.Where(d => d.IsActive).ToListAsync();
        var allDishes = allDishesList
            .GroupBy(d => (d.Name ?? "").Trim().ToLowerInvariant())
            .ToDictionary(g => g.Key, g => g.First());

        var activeMenu = menus.GetValueOrDefault(activeDate);
        var next1Menu = menus.GetValueOrDefault(next1Date);
        var next2Menu = menus.GetValueOrDefault(next2Date);

        var activeMealPkg = BuildMealPackage(activeDate, activeMealType, activeMenu, allDishes, config);
        var next1MealPkg = BuildMealPackage(next1Date, next1MealType, next1Menu, allDishes, config);
        var next2MealPkg = BuildMealPackage(next2Date, next2MealType, next2Menu, allDishes, config);

        // Haftalık tablo her zaman içinde bulunulan günün (today) haftasını gösterir;
        // Pazar 22:00'de yeni haftaya zıplayıp Pazar akşam menüsünü kaybetmez.
        DateOnly weekBaseDate = today;
        if (!string.IsNullOrWhiteSpace(refDate) && DateOnly.TryParse(refDate, out var parsedRef))
        {
            weekBaseDate = parsedRef;
        }
        int diff = (7 + (weekBaseDate.DayOfWeek - DayOfWeek.Monday)) % 7;
        var monday = weekBaseDate.AddDays(-diff);
        var sunday = monday.AddDays(6);

        var rawWeeklyMenus = await _db.DailyMenus
            .Where(m => m.MenuDate >= monday && m.MenuDate <= sunday)
            .ToDictionaryAsync(m => m.MenuDate);

        // Eğer bu haftada hiç menü yoksa ama yarın yeni haftaysa (Pazar 22:00+) yeni haftayı yedek olarak kontrol et
        if (rawWeeklyMenus.Count == 0 && string.IsNullOrWhiteSpace(refDate) && activeDate > sunday)
        {
            int nextDiff = (7 + (activeDate.DayOfWeek - DayOfWeek.Monday)) % 7;
            monday = activeDate.AddDays(-nextDiff);
            sunday = monday.AddDays(6);
            rawWeeklyMenus = await _db.DailyMenus
                .Where(m => m.MenuDate >= monday && m.MenuDate <= sunday)
                .ToDictionaryAsync(m => m.MenuDate);
        }

        var trCulture = new System.Globalization.CultureInfo("tr-TR");
        var weeklyMenus = new List<object>();

        for (int i = 0; i < 7; i++)
        {
            var dayDate = monday.AddDays(i);
            var dayMenu = rawWeeklyMenus.GetValueOrDefault(dayDate);
            
            string breakfastText = "--";
            string lunchText = "--";
            string dinnerText = "--";

            if (dayMenu != null)
            {
                breakfastText = SummarizeMeal(dayMenu.BreakfastItemsJson);

                if (!string.IsNullOrWhiteSpace(dayMenu.LunchItemsJson) && dayMenu.LunchItemsJson != "[]")
                {
                    lunchText = SummarizeMeal(dayMenu.LunchItemsJson);
                }
                else
                {
                    var lunchItemsList = new List<string>();
                    if (!string.IsNullOrWhiteSpace(dayMenu.Soup)) lunchItemsList.Add(dayMenu.Soup);
                    if (!string.IsNullOrWhiteSpace(dayMenu.MainDish)) lunchItemsList.Add(dayMenu.MainDish);
                    if (!string.IsNullOrWhiteSpace(dayMenu.SideDish)) lunchItemsList.Add(dayMenu.SideDish);
                    if (!string.IsNullOrWhiteSpace(dayMenu.DessertOrFruit)) lunchItemsList.Add(dayMenu.DessertOrFruit);
                    if (lunchItemsList.Count > 0) lunchText = string.Join(" / ", lunchItemsList);
                }

                dinnerText = SummarizeMeal(dayMenu.DinnerItemsJson);
            }

            weeklyMenus.Add(new
            {
                date = dayDate.ToString("yyyy-MM-dd"),
                dayName = dayDate.ToString("dddd", trCulture),
                menuDate = dayDate.ToString("dd MMM dddd", trCulture),
                breakfast = breakfastText,
                lunch = lunchText,
                dinner = dinnerText,
                mainDish = lunchText != "--" ? lunchText : (dinnerText != "--" ? dinnerText : breakfastText),
                hasMenu = dayMenu != null
            });
        }

        // Bölünmüş ekran (bugünden itibaren N gün) için bugünden başlayarak 14 günlük (sonraki haftayı da kapsayan) menü listesi
        var upcomingStart = weekBaseDate;
        var upcomingEnd = weekBaseDate.AddDays(13);
        var rawUpcomingMenus = await _db.DailyMenus
            .Where(m => m.MenuDate >= upcomingStart && m.MenuDate <= upcomingEnd)
            .ToDictionaryAsync(m => m.MenuDate);

        var upcomingMenus = new List<object>();
        for (int i = 0; i < 14; i++)
        {
            var dayDate = upcomingStart.AddDays(i);
            var dayMenu = rawUpcomingMenus.GetValueOrDefault(dayDate);

            string breakfastText = "--";
            string lunchText = "--";
            string dinnerText = "--";

            if (dayMenu != null)
            {
                breakfastText = SummarizeMeal(dayMenu.BreakfastItemsJson);
                if (!string.IsNullOrWhiteSpace(dayMenu.LunchItemsJson) && dayMenu.LunchItemsJson != "[]")
                {
                    lunchText = SummarizeMeal(dayMenu.LunchItemsJson);
                }
                else
                {
                    var lunchItemsList = new List<string>();
                    if (!string.IsNullOrWhiteSpace(dayMenu.Soup)) lunchItemsList.Add(dayMenu.Soup);
                    if (!string.IsNullOrWhiteSpace(dayMenu.MainDish)) lunchItemsList.Add(dayMenu.MainDish);
                    if (!string.IsNullOrWhiteSpace(dayMenu.SideDish)) lunchItemsList.Add(dayMenu.SideDish);
                    if (!string.IsNullOrWhiteSpace(dayMenu.DessertOrFruit)) lunchItemsList.Add(dayMenu.DessertOrFruit);
                    if (lunchItemsList.Count > 0) lunchText = string.Join(" / ", lunchItemsList);
                }
                dinnerText = SummarizeMeal(dayMenu.DinnerItemsJson);
            }

            upcomingMenus.Add(new
            {
                date = dayDate.ToString("yyyy-MM-dd"),
                dayName = dayDate.ToString("dddd", trCulture),
                menuDate = dayDate.ToString("dd MMM dddd", trCulture),
                breakfast = breakfastText,
                lunch = lunchText,
                dinner = dinnerText,
                mainDish = lunchText != "--" ? lunchText : (dinnerText != "--" ? dinnerText : breakfastText),
                hasMenu = dayMenu != null
            });
        }

        var announcements = await _db.Announcements
            .Where(a => a.IsActive && (a.TargetGroup == "Tümü" || a.TargetGroup == "Yemekhane"))
            .OrderByDescending(a => a.Priority)
            .Take(5)
            .ToListAsync();

        return Ok(new
        {
            config = new
            {
                institutionName = config.InstitutionName,
                logoUrl = config.LogoUrl,
                showDishImages = config.ShowDishImages,
                showAllergens = config.ShowAllergens,
                showCalories = config.ShowCalories,
                showMarqueeTicker = config.ShowMarqueeTicker,
                showWeeklySummaryInSideZone = config.ShowWeeklySummaryInSideZone,
                showAnnouncementsInSideZone = config.ShowAnnouncementsInSideZone,
                weeklyMenuSlideTitle = config.WeeklyMenuSlideTitle ?? "Haftalık Menü Takvimi",
                announcementSlideTitle = config.AnnouncementSlideTitle ?? "Kurumsal Duyuru & Sağlık",
                announcementSlideText = config.AnnouncementSlideText ?? "Dengeli beslenme bağışıklığınızı güçlendirir. Günde en az 2 litre su tüketmeyi unutmayınız.",
                breakfastStartTime = config.BreakfastStartTime,
                lunchStartTime = config.LunchStartTime,
                dinnerStartTime = config.DinnerStartTime,
                sideZoneCustomMediaJson = config.SideZoneCustomMediaJson ?? "[]",
                mainZoneRatioPercent = config.MainZoneRatioPercent,
                sideZoneSlideIntervalSeconds = config.SideZoneSlideIntervalSeconds,
                marqueeTickerText = config.MarqueeTickerText,
                themeColor = config.ThemeColor,
                accentColor = config.AccentColor,
                mainZoneDisplayMode = config.MainZoneDisplayMode ?? "daily",
                mainZoneCustomMediaJson = config.MainZoneCustomMediaJson ?? "[]",
                externalEmbedHtml = config.ExternalEmbedHtml ?? "",
                showExternalEmbed = config.ShowExternalEmbed,
                externalEmbedSlideTitle = config.ExternalEmbedSlideTitle ?? "Duyuru & Haber",
                weeklyTableFontSize = config.WeeklyTableFontSize,
                externalEmbedsJson = config.ExternalEmbedsJson ?? "[]",
                seminarProgramsJson = config.SeminarProgramsJson ?? "[]"
            },
            currentServerTime = nowTurkey.ToString("yyyy-MM-dd HH:mm:ss"),
            serverNowMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
            screenGroup = screenGroup == null ? new { name = grpName, isSynchronized = true, syncEpochMs = 0L } : new
            {
                name = screenGroup.Name,
                isSynchronized = screenGroup.IsSynchronized,
                syncEpochMs = screenGroup.SyncEpochMs
            },
            screenProfile = screen == null ? null : new
            {
                id = screen.Id,
                deviceCode = screen.DeviceCode,
                name = screen.Name,
                groupName = screen.GroupName,
                type = screen.Type.ToString(),
                orientation = screen.Orientation.ToString(),
                currentConfigJson = screen.CurrentConfigJson
            },
            activeMeal = activeMealPkg,
            nextMeals = new[] { next1MealPkg, next2MealPkg },
            weeklyMenus,
            upcomingMenus,
            announcements
        });
    }

    /// <summary>
    /// Takvim için aylık menü özetlerini getirir
    /// </summary>
    [HttpGet("calendar")]
    public async Task<IActionResult> GetMonthlyCalendar([FromQuery] int year, [FromQuery] int month)
    {
        if (year <= 0) year = DateTime.Today.Year;
        if (month < 1 || month > 12) month = DateTime.Today.Month;

        var startDate = new DateOnly(year, month, 1);
        var endDate = startDate.AddMonths(1).AddDays(-1);

        var menus = await _db.DailyMenus
            .Where(m => m.MenuDate >= startDate && m.MenuDate <= endDate)
            .ToListAsync();

        var result = menus.Select(m => new
        {
            date = m.MenuDate.ToString("yyyy-MM-dd"),
            hasBreakfast = !string.IsNullOrWhiteSpace(m.BreakfastItemsJson) && m.BreakfastItemsJson != "[]",
            hasLunch = !string.IsNullOrWhiteSpace(m.MainDish) || (!string.IsNullOrWhiteSpace(m.LunchItemsJson) && m.LunchItemsJson != "[]"),
            hasDinner = !string.IsNullOrWhiteSpace(m.DinnerItemsJson) && m.DinnerItemsJson != "[]",
            totalCalories = m.TotalCalories
        });

        return Ok(result);
    }

    /// <summary>
    /// Veritabanında kayıtlı TÜM haftaları (sınırsız) Pazartesi-Pazar özetleri olarak döndürür
    /// </summary>
    [HttpGet("weeks")]
    public async Task<IActionResult> GetAllPlannedWeeks()
    {
        var allMenus = await _db.DailyMenus
            .OrderBy(m => m.MenuDate)
            .ToListAsync();

        var trCulture = new System.Globalization.CultureInfo("tr-TR");
        var grouped = allMenus
            .GroupBy(m =>
            {
                int diff = (7 + (m.MenuDate.DayOfWeek - DayOfWeek.Monday)) % 7;
                return m.MenuDate.AddDays(-diff);
            })
            .Select(g =>
            {
                var mon = g.Key;
                var sun = mon.AddDays(6);
                int filledDays = g.Count(m =>
                    (!string.IsNullOrWhiteSpace(m.BreakfastItemsJson) && m.BreakfastItemsJson != "[]") ||
                    (!string.IsNullOrWhiteSpace(m.LunchItemsJson) && m.LunchItemsJson != "[]") ||
                    (!string.IsNullOrWhiteSpace(m.MainDish)) ||
                    (!string.IsNullOrWhiteSpace(m.DinnerItemsJson) && m.DinnerItemsJson != "[]"));

                return new
                {
                    mondayDate = mon.ToString("yyyy-MM-dd"),
                    sundayDate = sun.ToString("yyyy-MM-dd"),
                    label = $"{mon.ToString("dd MMM", trCulture)} - {sun.ToString("dd MMM yyyy", trCulture)}",
                    filledDays,
                    totalDays = 7
                };
            })
            .Where(w => w.filledDays > 0)
            .OrderByDescending(w => w.mondayDate)
            .ToList();

        return Ok(grouped);
    }

    /// <summary>
    /// Bir haftanın tüm menüsünü istenen herhangi bir hedef haftaya (sınırsız ileri/geri) kopyalar
    /// </summary>
    [HttpPost("copy-week")]
    public async Task<IActionResult> CopyWeek([FromBody] CopyWeekDto dto)
    {
        if (!DateOnly.TryParse(dto.SourceMonday, out var srcMon) || !DateOnly.TryParse(dto.TargetMonday, out var dstMon))
        {
            return BadRequest(new { message = "Geçerli kaynak ve hedef tarih giriniz (YYYY-MM-DD)." });
        }

        // Her iki tarihi de kendi haftasının Pazartesi gününe hizala
        srcMon = srcMon.AddDays(-((7 + (srcMon.DayOfWeek - DayOfWeek.Monday)) % 7));
        dstMon = dstMon.AddDays(-((7 + (dstMon.DayOfWeek - DayOfWeek.Monday)) % 7));

        if (srcMon == dstMon)
        {
            return BadRequest(new { message = "Kaynak ve hedef hafta aynı olamaz." });
        }

        var srcSun = srcMon.AddDays(6);
        var sourceMenus = await _db.DailyMenus
            .Where(m => m.MenuDate >= srcMon && m.MenuDate <= srcSun)
            .ToListAsync();

        if (sourceMenus.Count == 0)
        {
            return NotFound(new { message = "Kaynak haftada kopyalanacak menü bulunamadı." });
        }

        int copiedCount = 0;
        foreach (var src in sourceMenus)
        {
            int dayOffset = src.MenuDate.DayNumber - srcMon.DayNumber;
            var targetDate = dstMon.AddDays(dayOffset);
            var target = await _db.DailyMenus.FirstOrDefaultAsync(m => m.MenuDate == targetDate);
            if (target == null)
            {
                target = new DailyMenu { MenuDate = targetDate, IsPublished = true, CreatedAt = DateTime.UtcNow };
                _db.DailyMenus.Add(target);
            }

            target.BreakfastItemsJson = src.BreakfastItemsJson;
            target.BreakfastCalories = src.BreakfastCalories;
            target.BreakfastServiceHours = src.BreakfastServiceHours;
            target.LunchItemsJson = src.LunchItemsJson;
            target.Soup = src.Soup;
            target.MainDish = src.MainDish;
            target.SideDish = src.SideDish;
            target.DessertOrFruit = src.DessertOrFruit;
            target.ExtraItem = src.ExtraItem;
            target.TotalCalories = src.TotalCalories;
            target.LunchServiceHours = src.LunchServiceHours;
            target.DinnerItemsJson = src.DinnerItemsJson;
            target.DinnerCalories = src.DinnerCalories;
            target.DinnerServiceHours = src.DinnerServiceHours;
            target.DietaryNote = src.DietaryNote;
            copiedCount++;
        }

        await _db.SaveChangesAsync();
        await _hub.Clients.All.SendAsync("DiningContentUpdated");

        return Ok(new { success = true, copiedDays = copiedCount, targetMonday = dstMon.ToString("yyyy-MM-dd"), message = $"{copiedCount} günlük menü hedef haftaya kopyalandı." });
    }

    /// <summary>
    /// Belirli bir haftanın menüsünü siler
    /// </summary>
    [HttpDelete("week")]
    public async Task<IActionResult> DeleteWeek([FromQuery] string mondayDate)
    {
        if (!DateOnly.TryParse(mondayDate, out var mon))
            return BadRequest(new { message = "Geçersiz tarih." });

        mon = mon.AddDays(-((7 + (mon.DayOfWeek - DayOfWeek.Monday)) % 7));
        var sun = mon.AddDays(6);

        var toDelete = await _db.DailyMenus.Where(m => m.MenuDate >= mon && m.MenuDate <= sun).ToListAsync();
        if (toDelete.Count > 0)
        {
            _db.DailyMenus.RemoveRange(toDelete);
            await _db.SaveChangesAsync();
            await _hub.Clients.All.SendAsync("DiningContentUpdated");
        }
        return Ok(new { success = true, deletedDays = toDelete.Count });
    }

    /// <summary>
    /// Belirli bir günün tüm öğün detaylarını getirir
    /// </summary>
    [HttpGet("day-menu")]
    public async Task<IActionResult> GetDayMenu([FromQuery] string date)
    {
        if (!DateOnly.TryParse(date, out var parsedDate))
        {
            parsedDate = DateOnly.FromDateTime(DateTime.Today);
        }

        var menu = await _db.DailyMenus.FirstOrDefaultAsync(m => m.MenuDate == parsedDate);
        var config = await _db.DiningScreenConfigs.FirstOrDefaultAsync() ?? new DiningScreenConfig();
        var allDishesList = await _db.Dishes.Where(d => d.IsActive).ToListAsync();
        var allDishes = allDishesList
            .GroupBy(d => (d.Name ?? "").Trim().ToLowerInvariant())
            .ToDictionary(g => g.Key, g => g.First());

        // For admin panel: if no menu exists or item list is empty, return empty list [] instead of fake dummy food
        var breakfastItems = (menu != null && !string.IsNullOrWhiteSpace(menu.BreakfastItemsJson) && menu.BreakfastItemsJson != "[]")
            ? ParseMealItems(menu.BreakfastItemsJson, allDishes, "Breakfast", onlyActive: false)
            : new List<object>();

        var lunchItems = (menu != null && ((!string.IsNullOrWhiteSpace(menu.LunchItemsJson) && menu.LunchItemsJson != "[]") || !string.IsNullOrWhiteSpace(menu.MainDish)))
            ? ParseLunchItems(menu, allDishes, onlyActive: false)
            : new List<object>();

        var dinnerItems = (menu != null && !string.IsNullOrWhiteSpace(menu.DinnerItemsJson) && menu.DinnerItemsJson != "[]")
            ? ParseMealItems(menu.DinnerItemsJson, allDishes, "Dinner", onlyActive: false)
            : new List<object>();

        var (defBreakfast, defLunch, defDinner) = GetDefaultMealHoursForDate(parsedDate);

        return Ok(new
        {
            date = parsedDate.ToString("yyyy-MM-dd"),
            breakfast = breakfastItems,
            breakfastCalories = menu?.BreakfastCalories,
            breakfastServiceHours = !string.IsNullOrWhiteSpace(menu?.BreakfastServiceHours) ? menu.BreakfastServiceHours : defBreakfast,
            lunch = lunchItems,
            lunchCalories = menu?.TotalCalories,
            lunchServiceHours = !string.IsNullOrWhiteSpace(menu?.LunchServiceHours) ? menu.LunchServiceHours : defLunch,
            dinner = dinnerItems,
            dinnerCalories = menu?.DinnerCalories,
            dinnerServiceHours = !string.IsNullOrWhiteSpace(menu?.DinnerServiceHours) ? menu.DinnerServiceHours : defDinner,
            dietaryNote = menu?.DietaryNote
        });
    }

    /// <summary>
    /// Belirli bir günün tek bir öğününü kaydetme / güncelleme
    /// </summary>
    [HttpPost("save-meal")]
    public async Task<IActionResult> SaveMeal([FromBody] SaveMealDto dto)
    {
        try
        {
            var existing = await _db.DailyMenus.FirstOrDefaultAsync(m => m.MenuDate == dto.Date);
            if (existing == null)
            {
                existing = new DailyMenu
                {
                    MenuDate = dto.Date,
                    IsPublished = true,
                    CreatedAt = DateTime.UtcNow
                };
                _db.DailyMenus.Add(existing);
            }

            var json = JsonSerializer.Serialize(dto.Items ?? new List<MealItemDto>());

            if (string.Equals(dto.MealType, "Breakfast", StringComparison.OrdinalIgnoreCase))
            {
                existing.BreakfastItemsJson = json;
                existing.BreakfastCalories = dto.Calories;
                if (!string.IsNullOrWhiteSpace(dto.ServiceHours)) existing.BreakfastServiceHours = dto.ServiceHours.Trim();
            }
            else if (string.Equals(dto.MealType, "Dinner", StringComparison.OrdinalIgnoreCase))
            {
                existing.DinnerItemsJson = json;
                existing.DinnerCalories = dto.Calories;
                if (!string.IsNullOrWhiteSpace(dto.ServiceHours)) existing.DinnerServiceHours = dto.ServiceHours.Trim();
            }
            else
            {
                // Lunch
                existing.LunchItemsJson = json;
                existing.TotalCalories = dto.Calories;
                if (!string.IsNullOrWhiteSpace(dto.ServiceHours)) existing.LunchServiceHours = dto.ServiceHours.Trim();

                // Geriye dönük uyumluluk için ilk 5 öğeyi Soup, MainDish vb. alanlara yaz (kolon sınırını aşmadan)
                if (dto.Items != null && dto.Items.Count > 0)
                {
                    static string Cut(string? s, int max) => string.IsNullOrWhiteSpace(s) ? string.Empty : (s.Length > max ? s[..max] : s);
                    existing.Soup = Cut(dto.Items.ElementAtOrDefault(0)?.Name, 100);
                    existing.MainDish = Cut(dto.Items.ElementAtOrDefault(1)?.Name, 150);
                    existing.SideDish = Cut(dto.Items.ElementAtOrDefault(2)?.Name, 100);
                    existing.DessertOrFruit = Cut(dto.Items.ElementAtOrDefault(3)?.Name, 100);
                    existing.ExtraItem = Cut(dto.Items.ElementAtOrDefault(4)?.Name, 100);
                }
            }

            if (!string.IsNullOrWhiteSpace(dto.DietaryNote))
            {
                existing.DietaryNote = dto.DietaryNote.Length > 200 ? dto.DietaryNote[..200] : dto.DietaryNote;
            }

            // 1. Önce asıl menüyü kesin olarak kaydet (Dish kütüphanesi olası unique/duplicate hatası menüyü asla engellemez!)
            await _db.SaveChangesAsync();

            // 2. Yemek kütüphanesine eklemeyi izole try/catch içinde yap
            if (dto.Items != null)
            {
                var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                foreach (var item in dto.Items)
                {
                    var clean = (item.Name ?? "").Trim();
                    if (string.IsNullOrWhiteSpace(clean)) continue;
                    if (clean.Length > 150) clean = clean[..150];
                    if (!seen.Add(clean)) continue;
                    try
                    {
                        await AutoRegisterDish(clean, DishCategory.MainDish, item.ImageUrl, item.Calories, item.Allergens);
                        await _db.SaveChangesAsync();
                    }
                    catch
                    {
                        // Duplicate veya kütüphane hatası menü kaydını etkilemez; takipten çıkar
                        foreach (var entry in _db.ChangeTracker.Entries<Dish>().Where(e => e.State == EntityState.Added).ToList())
                        {
                            entry.State = EntityState.Detached;
                        }
                    }
                }
            }

            await _hub.Clients.All.SendAsync("DiningContentUpdated");

            return Ok(new { success = true, message = $"{dto.MealType} menüsü başarıyla kaydedildi!" });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Öğün kaydedilemedi: {Date} {MealType}", dto.Date, dto.MealType);
            return StatusCode(500, new { success = false, message = "Öğün kaydedilemedi: " + (ex.InnerException?.Message ?? ex.Message) });
        }
    }

    /// <summary>
    /// Kurum Logosu Yükleme: Her türlü formatı kabul eder ve kaydeder.
    /// Disk yazma hatası durumunda otomatik Base64 fallback devreye girer.
    /// </summary>
    [HttpPost("upload-logo")]
    public async Task<IActionResult> UploadLogo([FromForm] IFormFile? file, [FromForm] string? base64Data)
    {
        var storageBase = _configuration["Storage:BasePath"] ?? "/var/kdys/media";
        var logoDir = Path.Combine(storageBase, "logos");
        try { Directory.CreateDirectory(logoDir); } catch { }

        string relativeUrl = "";

        if (file != null && file.Length > 0)
        {
            try
            {
                var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
                if (string.IsNullOrWhiteSpace(ext)) ext = ".png";
                var fileName = $"logo_{DateTime.UtcNow:yyyyMMdd_HHmmss}_{Guid.NewGuid().ToString("N")[..6]}{ext}";
                var fullPath = Path.Combine(logoDir, fileName);

                using (var stream = new FileStream(fullPath, FileMode.Create))
                {
                    await file.CopyToAsync(stream);
                }
                relativeUrl = $"/media/logos/{fileName}";
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Logo diske yazılamadı, Base64 saklanıyor.");
                using var ms = new MemoryStream();
                await file.CopyToAsync(ms);
                var bytes = ms.ToArray();
                var mime = file.ContentType ?? "image/png";
                relativeUrl = $"data:{mime};base64,{Convert.ToBase64String(bytes)}";
            }
        }
        else if (!string.IsNullOrWhiteSpace(base64Data))
        {
            relativeUrl = base64Data;
        }
        else
        {
            return BadRequest(new { success = false, message = "Lütfen bir logo dosyası seçiniz." });
        }

        var config = await _db.DiningScreenConfigs.FirstOrDefaultAsync();
        if (config == null)
        {
            config = new DiningScreenConfig();
            _db.DiningScreenConfigs.Add(config);
        }

        config.LogoUrl = relativeUrl;
        await _db.SaveChangesAsync();
        await _hub.Clients.All.SendAsync("DiningConfigUpdated");

        return Ok(new { success = true, logoUrl = relativeUrl, message = "Kurum logosu başarıyla güncellendi." });
    }

    /// <summary>
    /// Kurum Logosunu Kaldırma (Ekranda hiçbir logo çıkmaz, K harfi dahil alan tamamen boş kalır)
    /// </summary>
    [HttpPost("remove-logo")]
    public async Task<IActionResult> RemoveLogo()
    {
        var config = await _db.DiningScreenConfigs.FirstOrDefaultAsync();
        if (config != null)
        {
            config.LogoUrl = null;
            await _db.SaveChangesAsync();
            await _hub.Clients.All.SendAsync("DiningConfigUpdated");
        }
        return Ok(new { success = true, message = "Logo başarıyla kaldırıldı. Ekran alanı temizlendi." });
    }

    [HttpPost("config")]
    public async Task<IActionResult> UpdateConfig([FromBody] DiningConfigUpdateDto dto)
    {
        var existing = await _db.DiningScreenConfigs.FirstOrDefaultAsync();
        if (existing == null)
        {
            existing = new DiningScreenConfig();
            _db.DiningScreenConfigs.Add(existing);
        }

        existing.InstitutionName = dto.InstitutionName ?? existing.InstitutionName;
        if (dto.LogoUrl != null)
        {
            existing.LogoUrl = (string.IsNullOrWhiteSpace(dto.LogoUrl) || dto.LogoUrl == "CLEAR") ? null : dto.LogoUrl;
        }
        existing.ShowDishImages = dto.ShowDishImages;
        existing.ShowAllergens = dto.ShowAllergens;
        existing.ShowCalories = dto.ShowCalories;
        existing.ShowMarqueeTicker = dto.ShowMarqueeTicker;
        existing.ShowWeeklySummaryInSideZone = dto.ShowWeeklySummaryInSideZone;
        existing.ShowAnnouncementsInSideZone = dto.ShowAnnouncementsInSideZone;
        existing.WeeklyMenuSlideTitle = dto.WeeklyMenuSlideTitle ?? existing.WeeklyMenuSlideTitle;
        existing.AnnouncementSlideTitle = dto.AnnouncementSlideTitle ?? existing.AnnouncementSlideTitle;
        existing.AnnouncementSlideText = dto.AnnouncementSlideText ?? existing.AnnouncementSlideText;
        existing.BreakfastStartTime = dto.BreakfastStartTime ?? existing.BreakfastStartTime;
        existing.LunchStartTime = dto.LunchStartTime ?? existing.LunchStartTime;
        existing.DinnerStartTime = dto.DinnerStartTime ?? existing.DinnerStartTime;
        existing.SideZoneSlideIntervalSeconds = dto.SideZoneSlideIntervalSeconds > 0 ? dto.SideZoneSlideIntervalSeconds : 10;
        existing.MarqueeTickerText = dto.MarqueeTickerText ?? existing.MarqueeTickerText;
        if (dto.SideZoneCustomMediaJson != null) existing.SideZoneCustomMediaJson = dto.SideZoneCustomMediaJson;

        // Ana Sol Alan Mod ve Dış Embed Ayarları
        if (dto.MainZoneDisplayMode != null) existing.MainZoneDisplayMode = dto.MainZoneDisplayMode;
        if (dto.MainZoneCustomMediaJson != null) existing.MainZoneCustomMediaJson = dto.MainZoneCustomMediaJson;
        if (dto.ExternalEmbedHtml != null) existing.ExternalEmbedHtml = dto.ExternalEmbedHtml;
        existing.ShowExternalEmbed = dto.ShowExternalEmbed;
        existing.ExternalEmbedSlideTitle = dto.ExternalEmbedSlideTitle ?? existing.ExternalEmbedSlideTitle;
        if (dto.WeeklyTableFontSize.HasValue) existing.WeeklyTableFontSize = dto.WeeklyTableFontSize.Value;
        if (dto.ExternalEmbedsJson != null) existing.ExternalEmbedsJson = dto.ExternalEmbedsJson;
        if (dto.SeminarProgramsJson != null) existing.SeminarProgramsJson = dto.SeminarProgramsJson;

        await _db.SaveChangesAsync();
        await _hub.Clients.All.SendAsync("DiningConfigUpdated");

        return Ok(new { success = true, message = "Yemekhane ekran ve öğün saat ayarları güncellendi." });
    }

    [HttpPost("upload-dish-image")]
    public async Task<IActionResult> UploadDishImage([FromForm] IFormFile file, [FromForm] string? dishName)
    {
        if (file == null || file.Length == 0)
            return BadRequest(new { success = false, message = "Lütfen bir resim dosyası seçiniz." });

        var basePath = _configuration["Storage:BasePath"] ?? "/var/kdys/media";
        var dishesDir = Path.Combine(basePath, "dishes");
        try { Directory.CreateDirectory(dishesDir); } catch { }

        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        if (string.IsNullOrWhiteSpace(ext)) ext = ".jpg";

        var safePrefix = !string.IsNullOrWhiteSpace(dishName)
            ? Regex.Replace(dishName.ToLower().Replace(" ", "_"), @"[^a-z0-9_]", "")
            : "yemek";
        
        var fileName = $"{safePrefix}_{Guid.NewGuid().ToString("N")[..8]}{ext}";
        var destinationPath = Path.Combine(dishesDir, fileName);

        using (var stream = new FileStream(destinationPath, FileMode.Create))
        {
            await file.CopyToAsync(stream);
        }

        var relativeUrl = $"/media/dishes/{fileName}";

        if (!string.IsNullOrWhiteSpace(dishName))
        {
            var cleanName = dishName.Trim();
            var existing = await _db.Dishes.FirstOrDefaultAsync(d => d.Name.ToLower() == cleanName.ToLower());
            if (existing != null)
            {
                existing.ImageUrl = relativeUrl;
            }
            else
            {
                _db.Dishes.Add(new Dish
                {
                    Name = cleanName,
                    ImageUrl = relativeUrl,
                    Category = DishCategory.MainDish,
                    Calories = 250,
                    IsActive = true
                });
            }
            await _db.SaveChangesAsync();
        }

        return Ok(new { success = true, imageUrl = relativeUrl, fileName });
    }

    [HttpGet("dishes")]
    public async Task<IActionResult> GetAllDishes()
    {
        var dishes = await _db.Dishes.OrderBy(d => d.Category).ThenBy(d => d.Name).ToListAsync();
        return Ok(dishes);
    }

    // =========================================================================
    // YARDIMCI METOTLAR
    // =========================================================================
    public static (string breakfast, string lunch, string dinner) GetDefaultMealHoursForDate(DateOnly date)
    {
        // Kahvaltı: Hafta içi 07:00 - 07:45, Hafta Sonu 08:00 - 09:00
        bool isWeekend = date.DayOfWeek == DayOfWeek.Saturday || date.DayOfWeek == DayOfWeek.Sunday;
        string breakfast = isWeekend ? "08:00 - 09:00" : "07:00 - 07:45";

        // Öğlen: Cuma Günü 11:30 - 12:15, Diğer günler 13:00 - 13:45
        string lunch = date.DayOfWeek == DayOfWeek.Friday ? "11:30 - 12:15" : "13:00 - 13:45";

        // Akşam: Tüm Günler 19:00 - 19:45
        string dinner = "19:00 - 19:45";

        return (breakfast, lunch, dinner);
    }

    private object BuildMealPackage(DateOnly date, string mealType, DailyMenu? menu, Dictionary<string, Dish> allDishes, DiningScreenConfig config)
    {
        string label;
        string icon;
        string timeSlot;
        List<object> items;
        int totalCal = 0;

        var (defBreakfast, defLunch, defDinner) = GetDefaultMealHoursForDate(date);

        if (mealType == "Breakfast")
        {
            label = "KAHVALTI MENÜSÜ";
            icon = "🍳";
            timeSlot = !string.IsNullOrWhiteSpace(menu?.BreakfastServiceHours)
                ? menu.BreakfastServiceHours
                : defBreakfast;
            items = ParseMealItems(menu?.BreakfastItemsJson, allDishes, "Breakfast", onlyActive: true);
            totalCal = menu?.BreakfastCalories ?? CalculateItemsCalories(items);
        }
        else if (mealType == "Dinner")
        {
            label = "AKŞAM YEMEĞİ";
            icon = "🌙";
            timeSlot = !string.IsNullOrWhiteSpace(menu?.DinnerServiceHours)
                ? menu.DinnerServiceHours
                : defDinner;
            items = ParseMealItems(menu?.DinnerItemsJson, allDishes, "Dinner", onlyActive: true);
            totalCal = menu?.DinnerCalories ?? CalculateItemsCalories(items);
        }
        else
        {
            label = "ÖĞLE YEMEĞİ";
            icon = "🍲";
            timeSlot = !string.IsNullOrWhiteSpace(menu?.LunchServiceHours)
                ? menu.LunchServiceHours
                : defLunch;
            items = ParseLunchItems(menu, allDishes, onlyActive: true);
            totalCal = menu?.TotalCalories ?? CalculateItemsCalories(items);
        }

        return new
        {
            date = date.ToString("yyyy-MM-dd"),
            dateFormatted = date.ToString("dd MMMM dddd", new System.Globalization.CultureInfo("tr-TR")),
            mealType,
            mealLabel = label,
            mealIcon = icon,
            timeSlot,
            items,
            totalCalories = totalCal,
            dietaryNote = menu?.DietaryNote ?? "Afiyet olsun."
        };
    }

    private List<object> ParseLunchItems(DailyMenu? menu, Dictionary<string, Dish> allDishes, bool onlyActive = false)
    {
        if (menu != null && !string.IsNullOrWhiteSpace(menu.LunchItemsJson) && menu.LunchItemsJson != "[]")
        {
            return ParseMealItems(menu.LunchItemsJson, allDishes, "Lunch", onlyActive);
        }

        var list = new List<object>();
        if (menu != null)
        {
            if (!string.IsNullOrWhiteSpace(menu.Soup)) list.Add(EnrichDish(menu.Soup, DishCategory.Soup, allDishes));
            if (!string.IsNullOrWhiteSpace(menu.MainDish)) list.Add(EnrichDish(menu.MainDish, DishCategory.MainDish, allDishes));
            if (!string.IsNullOrWhiteSpace(menu.SideDish)) list.Add(EnrichDish(menu.SideDish, DishCategory.SideDish, allDishes));
            if (!string.IsNullOrWhiteSpace(menu.DessertOrFruit)) list.Add(EnrichDish(menu.DessertOrFruit, DishCategory.DessertOrFruit, allDishes));
            if (!string.IsNullOrWhiteSpace(menu.ExtraItem)) list.Add(EnrichDish(menu.ExtraItem, DishCategory.Extra, allDishes));
        }

        if (list.Count == 0 && !onlyActive)
        {
            list.Add(EnrichDish("Günün Çorbası", DishCategory.Soup, allDishes));
            list.Add(EnrichDish("Özel Ana Yemek", DishCategory.MainDish, allDishes));
            list.Add(EnrichDish("Pilav / Makarna", DishCategory.SideDish, allDishes));
            list.Add(EnrichDish("Günün Tatlısı", DishCategory.DessertOrFruit, allDishes));
            list.Add(EnrichDish("Salata & Ayran", DishCategory.Extra, allDishes));
        }

        return list;
    }

    private List<object> ParseMealItems(string? json, Dictionary<string, Dish> allDishes, string defaultCategory, bool onlyActive = false)
    {
        var list = new List<object>();
        if (!string.IsNullOrWhiteSpace(json) && json != "[]")
        {
            try
            {
                var options = new JsonSerializerOptions { PropertyNameCaseInsensitive = true };
                var parsed = JsonSerializer.Deserialize<List<MealItemDto>>(json, options);
                if (parsed != null)
                {
                    foreach (var p in parsed)
                    {
                        if (onlyActive && p.IsActive == false) continue;
                        if (!string.IsNullOrWhiteSpace(p.Name))
                        {
                            var enriched = EnrichDish(p.Name, DishCategory.MainDish, allDishes);
                            list.Add(new
                            {
                                name = p.Name,
                                category = defaultCategory,
                                title = !string.IsNullOrWhiteSpace(p.Title) ? p.Title : null,
                                imageUrl = !string.IsNullOrWhiteSpace(p.ImageUrl) ? p.ImageUrl : ((dynamic)enriched).imageUrl,
                                hasCustomImage = !string.IsNullOrWhiteSpace(p.ImageUrl) || ((dynamic)enriched).hasCustomImage,
                                defaultIcon = defaultCategory == "Breakfast" ? "🍳" : ((dynamic)enriched).defaultIcon,
                                calories = p.Calories > 0 ? p.Calories : ((dynamic)enriched).calories,
                                allergens = !string.IsNullOrWhiteSpace(p.Allergens) ? p.Allergens : ((dynamic)enriched).allergens,
                                isActive = p.IsActive
                            });
                        }
                    }
                }
            }
            catch { }
        }

        if (list.Count == 0 && !onlyActive)
        {
            if (defaultCategory == "Breakfast")
            {
                list.Add(EnrichDish("Haşlanmış Yumurta / Menemen", DishCategory.MainDish, allDishes));
                list.Add(EnrichDish("Beyaz Peynir & Kaşar", DishCategory.Extra, allDishes));
                list.Add(EnrichDish("Siyah & Yeşil Zeytin", DishCategory.Extra, allDishes));
                list.Add(EnrichDish("Bal & Tereyağı", DishCategory.Extra, allDishes));
                list.Add(EnrichDish("Domates & Salatalık Söğüş", DishCategory.Extra, allDishes));
            }
            else
            {
                list.Add(EnrichDish("Günün Çorbası", DishCategory.Soup, allDishes));
                list.Add(EnrichDish("Akşam Özel Menüsü", DishCategory.MainDish, allDishes));
                list.Add(EnrichDish("Garnitür / Yan Yemek", DishCategory.SideDish, allDishes));
                list.Add(EnrichDish("Tatlı veya Meyve", DishCategory.DessertOrFruit, allDishes));
                list.Add(EnrichDish("Yoğurt / İçecek", DishCategory.Extra, allDishes));
            }
        }

        return list;
    }

    private static string SummarizeMeal(string? json)
    {
        if (string.IsNullOrWhiteSpace(json) || json == "[]") return "--";
        try
        {
            var options = new JsonSerializerOptions { PropertyNameCaseInsensitive = true };
            var items = JsonSerializer.Deserialize<List<MealItemDto>>(json, options);
            var names = items?.Where(i => i.IsActive != false && !string.IsNullOrWhiteSpace(i.Name))
                              .Select(i => i.Name.Trim())
                              .ToList();
            if (names != null && names.Count > 0)
            {
                return string.Join(" / ", names);
            }
        }
        catch { }
        return "--";
    }

    private static int CalculateItemsCalories(List<object> items)
    {
        int total = 0;
        foreach (var item in items)
        {
            try { total += (int)((dynamic)item).calories; } catch { }
        }
        return total > 0 ? total : 0;
    }

    private async Task AutoRegisterDish(string dishName, DishCategory category, string? imageUrl, int calories, string? allergens)
    {
        if (string.IsNullOrWhiteSpace(dishName)) return;

        var cleanName = dishName.Trim();
        if (cleanName.Length > 150) cleanName = cleanName[..150];
        var lower = cleanName.ToLower();
        var existing = _db.Dishes.Local.FirstOrDefault(d => string.Equals(d.Name, cleanName, StringComparison.OrdinalIgnoreCase))
            ?? await _db.Dishes.FirstOrDefaultAsync(d => d.Name == cleanName || d.Name.ToLower() == lower);
        if (existing == null)
        {
            _db.Dishes.Add(new Dish
            {
                Name = cleanName,
                Category = category,
                ImageUrl = imageUrl,
                Calories = calories > 0 ? calories : 0,
                Allergens = allergens,
                IsActive = true
            });
        }
        else
        {
            if (!string.IsNullOrWhiteSpace(imageUrl)) existing.ImageUrl = imageUrl;
            if (calories > 0) existing.Calories = calories;
            if (allergens != null) existing.Allergens = allergens;
        }
    }

    private static object EnrichDish(string name, DishCategory category, Dictionary<string, Dish> library)
    {
        var cleanName = (name ?? string.Empty).Trim().ToLower();
        string? imageUrl = null;
        string? allergens = null;
        int calories = 0;

        if (library.TryGetValue(cleanName, out var found))
        {
            imageUrl = found.ImageUrl;
            allergens = found.Allergens;
            calories = found.Calories;
        }

        return new
        {
            name = name,
            category = category.ToString(),
            imageUrl = imageUrl,
            hasCustomImage = !string.IsNullOrWhiteSpace(imageUrl),
            defaultIcon = "",
            calories = calories,
            allergens = allergens
        };
    }
}

public class DiningConfigUpdateDto
{
    public string? InstitutionName { get; set; }
    public string? LogoUrl { get; set; }
    public bool ShowDishImages { get; set; } = true;
    public bool ShowAllergens { get; set; } = true;
    public bool ShowCalories { get; set; } = false;
    public bool ShowMarqueeTicker { get; set; } = true;
    public bool ShowWeeklySummaryInSideZone { get; set; } = true;
    public bool ShowAnnouncementsInSideZone { get; set; } = true;
    public string? WeeklyMenuSlideTitle { get; set; } = "Haftalık Menü Takvimi";
    public string? AnnouncementSlideTitle { get; set; } = "Kurumsal Duyuru & Sağlık";
    public string? AnnouncementSlideText { get; set; }
    public string? BreakfastStartTime { get; set; } = "22:00";
    public string? LunchStartTime { get; set; } = "10:00";
    public string? DinnerStartTime { get; set; } = "15:00";
    public int SideZoneSlideIntervalSeconds { get; set; } = 10;
    public string? MarqueeTickerText { get; set; }
    public string? SideZoneCustomMediaJson { get; set; }
    // Ana Sol Alan Ayarları
    public string? MainZoneDisplayMode { get; set; } = "daily";
    public string? MainZoneCustomMediaJson { get; set; }
    // Dış Embed (Instagram/RSS/iframe)
    public string? ExternalEmbedHtml { get; set; }
    public bool ShowExternalEmbed { get; set; } = false;
    public string? ExternalEmbedSlideTitle { get; set; } = "Duyuru & Haber";
    public int? WeeklyTableFontSize { get; set; }
    public string? ExternalEmbedsJson { get; set; }
    public string? SeminarProgramsJson { get; set; }
}

public class SaveMealDto
{
    public DateOnly Date { get; set; }
    public string MealType { get; set; } = "Lunch"; // "Breakfast", "Lunch", "Dinner"
    public string? ServiceHours { get; set; } // Örn: "07:30 - 09:00"
    public List<MealItemDto> Items { get; set; } = new();
    public int? Calories { get; set; }
    public string? DietaryNote { get; set; }
}

public class MealItemDto
{
    public string Name { get; set; } = string.Empty;
    public string? Title { get; set; }
    public string? ImageUrl { get; set; }
    public int Calories { get; set; } = 0;
    public string? Allergens { get; set; }
    public bool IsActive { get; set; } = true;
}

public class CopyWeekDto
{
    public string SourceMonday { get; set; } = string.Empty;
    public string TargetMonday { get; set; } = string.Empty;
}
