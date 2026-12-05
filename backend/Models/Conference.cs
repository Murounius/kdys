using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace Kdys.Api.Models;

public class Seminar
{
    [Key]
    public Guid Id { get; set; } = Guid.NewGuid();

    [Required]
    [MaxLength(200)]
    public string Title { get; set; } = string.Empty;

    [MaxLength(120)]
    public string HallName { get; set; } = "1. Konferans Salonu";

    [MaxLength(40)]
    public string HallCode { get; set; } = "CONF";

    public int DeskCount { get; set; } = 5;

    public bool HasLectern { get; set; } = true;

    [MaxLength(300)]
    public string? Subtitle { get; set; }

    public DateTime EventDate { get; set; } = DateTime.UtcNow;

    [MaxLength(50)]
    public string ThemeColor { get; set; } = "#1E3A8A"; // Varsayılan kurumsal lacivert

    [MaxLength(50)]
    public string AccentColor { get; set; } = "#D97706"; // Altın / Amber vurgu

    public string? LogoUrl { get; set; }

    public string? BackgroundImageUrl { get; set; }

    public bool IsActive { get; set; } = false; // Canlıda olan seminer

    public bool IsDraft { get; set; } = true;

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public List<Speaker> Speakers { get; set; } = new();

    public LecternConfig? LecternConfig { get; set; }
}

public class Speaker
{
    [Key]
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid SeminarId { get; set; }
    [ForeignKey(nameof(SeminarId))]
    public Seminar? Seminar { get; set; }

    [Required]
    [MaxLength(100)]
    public string FullName { get; set; } = string.Empty; // Örn: Prof. Dr. Ahmet Yılmaz

    [MaxLength(150)]
    public string Title { get; set; } = string.Empty; // Örn: Başhekim / Daire Başkanı

    [MaxLength(200)]
    public string Institution { get; set; } = string.Empty; // Örn: Kurum / Üniversite Adı

    public string? PhotoUrl { get; set; }

    [MaxLength(20)]
    public string DisplayMode { get; set; } = "speaker"; // "speaker", "image", "video", "logo"

    public string? MediaUrl { get; set; } // Resim veya video URL

    public string? CustomText { get; set; }

    public int ScalePercent { get; set; } = 100; // İçerik / Font boyutu ölçeği (%70 - %150)

    public int? AssignedDeskNumber { get; set; } // 1, 2, 3, 4, 5 (Masa ekranı ataması)

    public bool IsVisible { get; set; } = true;

    public int OrderIndex { get; set; } = 0;
}

public enum LecternMode
{
    SpeakerInfo = 1,       // Aktif kürsü konuşmacısının adı ve unvanı
    CountdownTimer = 2,    // Kalan konuşma süresi sayacı
    InstitutionLogo = 3,   // Kurum logosu ve oturum başlığı
    EmergencyMessage = 4   // Acil duyuru
}

public class LecternConfig
{
    [Key]
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid SeminarId { get; set; }

    public LecternMode Mode { get; set; } = LecternMode.SpeakerInfo;

    [MaxLength(150)]
    public string? SpeakerName { get; set; }

    [MaxLength(200)]
    public string? SpeakerTitle { get; set; }

    [MaxLength(200)]
    public string? CustomTitle { get; set; }

    public int RemainingMinutes { get; set; } = 20;

    public bool IsTimerRunning { get; set; } = false;

    public string? BackgroundImageUrl { get; set; }

    public string? MediaUrl { get; set; } // Resim veya video URL

    public int ScalePercent { get; set; } = 100; // İçerik / Font boyutu ölçeği (%70 - %150)
}
