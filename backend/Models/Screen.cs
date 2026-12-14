using System.ComponentModel.DataAnnotations;

namespace Kdys.Api.Models;

public enum ScreenType
{
    ConferenceDesk = 1,     // Konferans 5 Yatay Masa Ekranı (1..5)
    ConferenceLectern = 2,  // Konferans 1 Dikey Kürsü Ekranı
    DiningHall = 3,         // Yemekhane Bölünmüş (Split-Zone) Ekranı
    Corridor = 4,           // Kurum Koridor ve Bilgilendirme Ekranları
    LedWall = 5,            // Ana Giriş / Büyük LED Ekran
    General = 6             // Genel Yayın Ekranı
}

public enum ScreenOrientation
{
    Horizontal = 1, // Yatay (16:9, 16:10)
    Vertical = 2    // Dikey (9:16)
}

public class Screen
{
    [Key]
    public Guid Id { get; set; } = Guid.NewGuid();

    [Required]
    [MaxLength(50)]
    public string DeviceCode { get; set; } = string.Empty; // Örn: KDYS-CONF-DESK-01, KDYS-DINE-01

    [Required]
    [MaxLength(100)]
    public string Name { get; set; } = string.Empty; // Örn: Konferans Salonu Masa 1, Yemekhane Ana Giriş

    [MaxLength(100)]
    public string GroupName { get; set; } = "Genel"; // Örn: Konferans, Yemekhane, Kat-1

    public ScreenType Type { get; set; } = ScreenType.General;

    public ScreenOrientation Orientation { get; set; } = ScreenOrientation.Horizontal;

    [MaxLength(50)]
    public string? IpAddress { get; set; }

    [MaxLength(50)]
    public string? MacAddress { get; set; }

    [MaxLength(20)]
    public string Resolution { get; set; } = "1920x1080";

    public bool IsOnline { get; set; } = false;

    public DateTime? LastHeartbeat { get; set; }

    public int? DeskNumber { get; set; } // Konferans masaları için 1, 2, 3, 4, 5

    public string? CurrentConfigJson { get; set; } // Ekranın aktif yayın konfigürasyonu

    public string? ActiveOverrideJson { get; set; } // İçerik merkezinden anlık süreli/sınırsız zorunlu yayın

    [MaxLength(20)]
    public string? PairingCode { get; set; } // Kiosk ilk eşleştirme PIN kodu

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}

/// <summary>
/// Ekran Grubu (Veritabanından seçilebilir ve aynı gruptaki ekranlar saat tabanlı senkronize oynayabilir).
/// </summary>
public class ScreenGroup
{
    [Key]
    public Guid Id { get; set; } = Guid.NewGuid();

    [Required]
    [MaxLength(100)]
    public string Name { get; set; } = string.Empty;

    [MaxLength(300)]
    public string Description { get; set; } = string.Empty;

    public bool IsSynchronized { get; set; } = true;

    public long SyncEpochMs { get; set; } = 0;

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}
