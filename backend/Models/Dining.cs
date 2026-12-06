using System.ComponentModel.DataAnnotations;

namespace Kdys.Api.Models;

public enum DishCategory
{
    Soup = 1,           // Çorba
    MainDish = 2,       // Ana Yemek
    SideDish = 3,       // Yan Yemek (Pilav, Makarna, Börek)
    DessertOrFruit = 4, // Tatlı veya Meyve
    Extra = 5           // Salata, İçecek, Yoğurt
}

public enum DaySwitchMode
{
    DefaultAuto21 = 1,       // Varsayılan: Her gün 21:00'de otomatik devir
    ImmediateTomorrow = 2,   // Hemen Yarının Menüsüne Geç (Anlık Canlı)
    CustomTime = 3           // Belirtilen Özel Saatte Geç (Örn: 19:30)
}

/// <summary>
/// Kurumsal Yemek Kütüphanesi (Sözlüğü):
/// Bir yemeğin adı girildiğinde resmi, kalorisi ve alerjen bilgisi
/// buradan otomatik çekilir. Yeni girilen yemekler ve yüklenen fotoğraflar
/// otomatik buraya eklenir.
/// </summary>
public class Dish
{
    [Key]
    public Guid Id { get; set; } = Guid.NewGuid();

    [Required]
    [MaxLength(150)]
    public string Name { get; set; } = string.Empty; // Örn: Süzme Mercimek Çorbası

    public DishCategory Category { get; set; } = DishCategory.MainDish;

    public string? ImageUrl { get; set; } // Yerel medya diski yolu (/media/dishes/xxx.jpg) veya web URL

    public int Calories { get; set; } = 250;

    [MaxLength(200)]
    public string? Allergens { get; set; }

    public bool IsActive { get; set; } = true;

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class DailyMenu
{
    [Key]
    public Guid Id { get; set; } = Guid.NewGuid();

    [Required]
    public DateOnly MenuDate { get; set; } // YYYY-MM-DD

    // 1. KAHVALTI MENÜSÜ
    public string? BreakfastItemsJson { get; set; } = "[]"; // [{"name":"Haşlanmış Yumurta","category":"Breakfast","calories":75,"allergens":"Yumurta","imageUrl":""}]
    public int? BreakfastCalories { get; set; }
    [MaxLength(50)]
    public string? BreakfastServiceHours { get; set; } = "07:30 - 09:00"; // Gerçek kahvaltı yapılan saat

    // 2. ÖĞLE YEMEĞİ MENÜSÜ
    [MaxLength(100)]
    public string Soup { get; set; } = string.Empty;

    [MaxLength(150)]
    public string MainDish { get; set; } = string.Empty;

    [MaxLength(100)]
    public string SideDish { get; set; } = string.Empty;

    [MaxLength(100)]
    public string DessertOrFruit { get; set; } = string.Empty;

    [MaxLength(100)]
    public string? ExtraItem { get; set; }

    public string? LunchItemsJson { get; set; } = "[]";
    public int? TotalCalories { get; set; } = 850;
    [MaxLength(50)]
    public string? LunchServiceHours { get; set; } = "12:00 - 13:30"; // Gerçek öğle yemeği saati

    // 3. AKŞAM YEMEĞİ MENÜSÜ
    public string? DinnerItemsJson { get; set; } = "[]";
    public int? DinnerCalories { get; set; }
    [MaxLength(50)]
    public string? DinnerServiceHours { get; set; } = "18:00 - 19:30"; // Gerçek akşam yemeği saati

    [MaxLength(200)]
    public string? DietaryNote { get; set; }

    public bool IsPublished { get; set; } = true;

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class DiningScreenConfig
{
    [Key]
    public Guid Id { get; set; } = Guid.NewGuid();

    [Required]
    public Guid ScreenId { get; set; }

    [MaxLength(150)]
    public string InstitutionName { get; set; } = "KURUMSAL DİJİTAL YAYIN SİSTEMİ";

    public string? LogoUrl { get; set; }

    public bool ShowDishImages { get; set; } = false;

    public bool ShowAllergens { get; set; } = false; // Alerjen rozetleri kaldırıldı

    public bool ShowCalories { get; set; } = false; // Kalori bilgileri kaldırıldı

    public bool ShowMarqueeTicker { get; set; } = true; // Alt kayan duyuru bandını göster / gizle (İsteğe bağlı)

    public string? SideZoneCustomMediaJson { get; set; } = "[]"; // Yan alanda dönecek afiş, haftalık menü resmi veya dikey videolar listesi

    public int MainZoneRatioPercent { get; set; } = 66; // Ekranın ~%66'sı Menü Alanı

    // 3 Öğün Otomatik Gösterim Saatleri:
    [MaxLength(10)]
    public string BreakfastStartTime { get; set; } = "22:00"; // Önceki akşam 22:00'den itibaren sabah kahvaltısı gösterilir

    [MaxLength(10)]
    public string LunchStartTime { get; set; } = "10:00"; // Saat 10:00 - 15:00 arası öğle yemeği

    [MaxLength(10)]
    public string DinnerStartTime { get; set; } = "15:00"; // Saat 15:00 - 22:00 arası akşam yemeği

    // Varsayılan Öğün Yemek / Servis Saatleri (Ekranda görünecek asıl yemek saatleri)
    [MaxLength(50)]
    public string DefaultBreakfastHours { get; set; } = "07:30 - 09:00";

    [MaxLength(50)]
    public string DefaultLunchHours { get; set; } = "12:00 - 13:30";

    [MaxLength(50)]
    public string DefaultDinnerHours { get; set; } = "18:00 - 19:30";

    // Devir Seçenekleri:
    public DaySwitchMode SwitchMode { get; set; } = DaySwitchMode.DefaultAuto21;

    [MaxLength(10)]
    public string CustomSwitchTime { get; set; } = "21:00"; // Özel saat seçildiğinde geçerli (HH:mm)

    public int SideZoneSlideIntervalSeconds { get; set; } = 12;

    public bool ShowTomorrowMenuInSideZone { get; set; } = true;

    public bool ShowWeeklySummaryInSideZone { get; set; } = true;

    public bool ShowAnnouncementsInSideZone { get; set; } = true;

    [MaxLength(150)]
    public string WeeklyMenuSlideTitle { get; set; } = "Haftalık Menü Takvimi";

    [MaxLength(150)]
    public string AnnouncementSlideTitle { get; set; } = "Kurumsal Duyuru & Sağlık";

    [MaxLength(500)]
    public string AnnouncementSlideText { get; set; } = "Dengeli beslenme bağışıklığınızı güçlendirir. Günde en az 2 litre su tüketmeyi unutmayınız.";

    [MaxLength(300)]
    public string? MarqueeTickerText { get; set; } = "Afiyet olsun. Yemekhane çalışma saatleri: Kahvaltı 07:00 - 09:00, Öğle 12:00 - 13:30, Akşam 18:00 - 19:30";

    [MaxLength(50)]
    public string ThemeColor { get; set; } = "#0F172A";

    [MaxLength(50)]
    public string AccentColor { get; set; } = "#10B981";

    // Ana Ekran Görüntü Modu: "fullscreen_slideshow" (Tam Ekran Slayt), "weekly_table" (Bölünmüş Haftalık) veya "daily" (Bölünmüş Günlük)
    [MaxLength(40)]
    public string MainZoneDisplayMode { get; set; } = "fullscreen_slideshow";

    // Sol alan için slayt içerikleri (sağ panelle aynı yapı: JSON array)
    public string? MainZoneCustomMediaJson { get; set; } = "[]";

    // Dış Kaynak Embed Kodu (iframe/script - Instagram, RSS, bilgilendirme panosu vb.)
    public string? ExternalEmbedHtml { get; set; }

    public bool ShowExternalEmbed { get; set; } = false;

    [MaxLength(150)]
    public string ExternalEmbedSlideTitle { get; set; } = "Duyuru & Haber";

    // Haftalık Tablo Font Boyutu (px)
    public int WeeklyTableFontSize { get; set; } = 15;

    // Çoklu Dış Kaynak Embed Listesi (JSON array: [{id, title, html, isActive, durationSeconds}])
    public string? ExternalEmbedsJson { get; set; } = "[]";

    // Çok Günlü / Haftalık Seminer ve Eğitim Programları (JSON array)
    public string? SeminarProgramsJson { get; set; } = "[]";
}
