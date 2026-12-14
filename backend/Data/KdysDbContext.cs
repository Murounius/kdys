using Kdys.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace Kdys.Api.Data;

public class KdysDbContext : DbContext
{
    public KdysDbContext(DbContextOptions<KdysDbContext> options) : base(options)
    {
    }

    public DbSet<Screen> Screens => Set<Screen>();
    public DbSet<ScreenGroup> ScreenGroups => Set<ScreenGroup>();
    public DbSet<Seminar> Seminars => Set<Seminar>();
    public DbSet<Speaker> Speakers => Set<Speaker>();
    public DbSet<LecternConfig> LecternConfigs => Set<LecternConfig>();
    public DbSet<Dish> Dishes => Set<Dish>();
    public DbSet<DailyMenu> DailyMenus => Set<DailyMenu>();
    public DbSet<DiningScreenConfig> DiningScreenConfigs => Set<DiningScreenConfig>();
    public DbSet<Announcement> Announcements => Set<Announcement>();
    public DbSet<MediaFile> MediaFiles => Set<MediaFile>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    public DbSet<User> Users => Set<User>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        // Ekran Cihaz Kodu tekil olmalı
        modelBuilder.Entity<Screen>()
            .HasIndex(s => s.DeviceCode)
            .IsUnique();

        // Ekran Grup Adı tekil olmalı
        modelBuilder.Entity<ScreenGroup>()
            .HasIndex(g => g.Name)
            .IsUnique();

        // Kullanıcı Adına göre indeks (Tekil)
        modelBuilder.Entity<User>()
            .HasIndex(u => u.Username)
            .IsUnique();

        // Yemek Adına göre indeks (Tekil)
        modelBuilder.Entity<Dish>()
            .HasIndex(d => d.Name)
            .IsUnique();

        // Yemek menüsü tarihine göre indeks
        modelBuilder.Entity<DailyMenu>()
            .HasIndex(m => m.MenuDate)
            .IsUnique();

        // İlişkiler
        modelBuilder.Entity<Seminar>()
            .HasMany(s => s.Speakers)
            .WithOne(sp => sp.Seminar)
            .HasForeignKey(sp => sp.SeminarId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
