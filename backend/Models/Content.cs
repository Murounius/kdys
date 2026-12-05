using System.ComponentModel.DataAnnotations;

namespace Kdys.Api.Models;

public enum UserRole
{
    Admin = 1,                 // Tam yetkili sistem yöneticisi
    ConferenceOperator = 2,    // Yalnızca konferans salonu yönetimi
    DiningOperator = 3         // Yalnızca yemekhane ekranı yönetimi
}

public class User
{
    [Key]
    public Guid Id { get; set; } = Guid.NewGuid();

    [Required]
    [MaxLength(50)]
    public string Username { get; set; } = string.Empty;

    [Required]
    public string PasswordHash { get; set; } = string.Empty;

    [MaxLength(100)]
    public string FullName { get; set; } = string.Empty;

    public UserRole Role { get; set; } = UserRole.Admin;

    public bool IsActive { get; set; } = true;

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public DateTime? LastLoginAt { get; set; }
}

public class Announcement
{
    [Key]
    public Guid Id { get; set; } = Guid.NewGuid();

    [Required]
    [MaxLength(200)]
    public string Title { get; set; } = string.Empty;

    [Required]
    public string ContentText { get; set; } = string.Empty;

    public string? ImageUrl { get; set; }

    public int Priority { get; set; } = 1; // 1: Normal, 2: Önemli, 3: Acil Flaş Duyuru

    public DateTime? StartDate { get; set; }

    public DateTime? EndDate { get; set; }

    public bool IsActive { get; set; } = true;

    [MaxLength(100)]
    public string TargetGroup { get; set; } = "Tümü"; // Tümü, Yemekhane, Konferans, Koridor

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class MediaFile
{
    [Key]
    public Guid Id { get; set; } = Guid.NewGuid();

    [Required]
    [MaxLength(255)]
    public string OriginalFileName { get; set; } = string.Empty;

    [Required]
    [MaxLength(255)]
    public string StoredFileName { get; set; } = string.Empty;

    [MaxLength(100)]
    public string ContentType { get; set; } = string.Empty;

    public long FileSizeBytes { get; set; }

    [MaxLength(50)]
    public string Category { get; set; } = "General"; // Logos, Backgrounds, Speakers, Menus, Announcements

    public DateTime UploadedAt { get; set; } = DateTime.UtcNow;
}

public class AuditLog
{
    [Key]
    public Guid Id { get; set; } = Guid.NewGuid();

    [MaxLength(100)]
    public string Action { get; set; } = string.Empty; // Örn: Konuşmacı Değiştirildi, Menü Güncellendi

    public string Details { get; set; } = string.Empty;

    [MaxLength(100)]
    public string PerformedBy { get; set; } = "Sistem";

    public DateTime Timestamp { get; set; } = DateTime.UtcNow;
}
