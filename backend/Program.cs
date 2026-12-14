using System.Text.Json.Serialization;
using Kdys.Api.Data;
using Kdys.Api.Hubs;
using Kdys.Api.Models;
using Kdys.Api.Services;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.UseUrls("http://0.0.0.0:5000");
builder.WebHost.ConfigureKestrel(options =>
{
    options.Limits.MaxRequestBodySize = 524_288_000; // 500 MB (video ve istemci .exe yüklemeleri için)
});
builder.Services.Configure<Microsoft.AspNetCore.Http.Features.FormOptions>(options =>
{
    options.MultipartBodyLengthLimit = 524_288_000;
    options.ValueLengthLimit = int.MaxValue;
    options.MultipartHeadersLengthLimit = int.MaxValue;
});

// 1. Veritabanı (PostgreSQL)
var connectionString = builder.Configuration.GetConnectionString("DefaultConnection") 
    ?? "Host=localhost;Port=5432;Database=kdys_db;Username=kdys_user;Password=KdysSecurePassword2026!";

builder.Services.AddDbContext<KdysDbContext>(options =>
    options.UseNpgsql(connectionString));

// 2. SignalR (Gerçek Zamanlı İletişim)
builder.Services.AddSignalR(hubOptions =>
{
    hubOptions.EnableDetailedErrors = true;
    hubOptions.KeepAliveInterval = TimeSpan.FromSeconds(15);
    hubOptions.ClientTimeoutInterval = TimeSpan.FromSeconds(30);
});

// 3. CORS Politikası (Ekranlar ve Yönetim Paneli İçin)
builder.Services.AddCors(options =>
{
    options.AddPolicy("KdysCorsPolicy", policy =>
    {
        policy.SetIsOriginAllowed(_ => true)
              .AllowAnyHeader()
              .AllowAnyMethod()
              .AllowCredentials();
    });
});

// 4. Controller & JSON
builder.Services.AddControllers()
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter());
        options.JsonSerializerOptions.PropertyNamingPolicy = System.Text.Json.JsonNamingPolicy.CamelCase;
        options.JsonSerializerOptions.ReferenceHandler = ReferenceHandler.IgnoreCycles;
    });

builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

var app = builder.Build();

// 5. Otomatik Veritabanı Migration & Başlangıç Tohum Verisi (Seed Data)
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<KdysDbContext>();
    try
    {
        db.Database.EnsureCreated();

        // Şema Uyumluluğu: Yeni eklenen kolonları otomatik ekle (Idempotent)
        db.Database.ExecuteSqlRaw(@"
            ALTER TABLE IF EXISTS ""Screens"" ADD COLUMN IF NOT EXISTS ""ActiveOverrideJson"" text;
            ALTER TABLE IF EXISTS ""Screens"" ADD COLUMN IF NOT EXISTS ""PairingCode"" character varying(20);
            ALTER TABLE IF EXISTS ""DiningScreenConfigs"" ADD COLUMN IF NOT EXISTS ""ShowAllergens"" boolean DEFAULT true NOT NULL;
            ALTER TABLE IF EXISTS ""DiningScreenConfigs"" ADD COLUMN IF NOT EXISTS ""SideZoneCustomMediaJson"" text DEFAULT '[]';
            ALTER TABLE IF EXISTS ""Speakers"" ADD COLUMN IF NOT EXISTS ""DisplayMode"" character varying(20) DEFAULT 'speaker';
            ALTER TABLE IF EXISTS ""Speakers"" ADD COLUMN IF NOT EXISTS ""MediaUrl"" text;
            ALTER TABLE IF EXISTS ""Speakers"" ADD COLUMN IF NOT EXISTS ""CustomText"" text;
            ALTER TABLE IF EXISTS ""Speakers"" ADD COLUMN IF NOT EXISTS ""ScalePercent"" integer DEFAULT 100 NOT NULL;
            ALTER TABLE IF EXISTS ""LecternConfigs"" ADD COLUMN IF NOT EXISTS ""MediaUrl"" text;
            ALTER TABLE IF EXISTS ""LecternConfigs"" ADD COLUMN IF NOT EXISTS ""ScalePercent"" integer DEFAULT 100 NOT NULL;

            ALTER TABLE IF EXISTS ""Seminars"" ADD COLUMN IF NOT EXISTS ""HallName"" character varying(120) DEFAULT '1. Konferans Salonu' NOT NULL;
            ALTER TABLE IF EXISTS ""Seminars"" ADD COLUMN IF NOT EXISTS ""HallCode"" character varying(40) DEFAULT 'CONF' NOT NULL;
            ALTER TABLE IF EXISTS ""Seminars"" ADD COLUMN IF NOT EXISTS ""DeskCount"" integer DEFAULT 5 NOT NULL;
            ALTER TABLE IF EXISTS ""Seminars"" ADD COLUMN IF NOT EXISTS ""HasLectern"" boolean DEFAULT true NOT NULL;

            ALTER TABLE IF EXISTS ""DiningScreenConfigs"" ADD COLUMN IF NOT EXISTS ""BreakfastStartTime"" character varying(10) DEFAULT '22:00';
            ALTER TABLE IF EXISTS ""DiningScreenConfigs"" ADD COLUMN IF NOT EXISTS ""LunchStartTime"" character varying(10) DEFAULT '10:00';
            ALTER TABLE IF EXISTS ""DiningScreenConfigs"" ADD COLUMN IF NOT EXISTS ""DinnerStartTime"" character varying(10) DEFAULT '15:00';
            ALTER TABLE IF EXISTS ""DiningScreenConfigs"" ADD COLUMN IF NOT EXISTS ""DefaultBreakfastHours"" character varying(50) DEFAULT '07:30 - 09:00';
            ALTER TABLE IF EXISTS ""DiningScreenConfigs"" ADD COLUMN IF NOT EXISTS ""DefaultLunchHours"" character varying(50) DEFAULT '12:00 - 13:30';
            ALTER TABLE IF EXISTS ""DiningScreenConfigs"" ADD COLUMN IF NOT EXISTS ""DefaultDinnerHours"" character varying(50) DEFAULT '18:00 - 19:30';
            ALTER TABLE IF EXISTS ""DiningScreenConfigs"" ADD COLUMN IF NOT EXISTS ""ShowCalories"" boolean DEFAULT false NOT NULL;
            ALTER TABLE IF EXISTS ""DiningScreenConfigs"" ADD COLUMN IF NOT EXISTS ""ShowMarqueeTicker"" boolean DEFAULT true NOT NULL;
            ALTER TABLE IF EXISTS ""DiningScreenConfigs"" ADD COLUMN IF NOT EXISTS ""WeeklyMenuSlideTitle"" character varying(150) DEFAULT 'Haftalık Menü Takvimi' NOT NULL;
            ALTER TABLE IF EXISTS ""DiningScreenConfigs"" ADD COLUMN IF NOT EXISTS ""AnnouncementSlideTitle"" character varying(150) DEFAULT 'Kurumsal Duyuru & Sağlık' NOT NULL;
            ALTER TABLE IF EXISTS ""DiningScreenConfigs"" ADD COLUMN IF NOT EXISTS ""AnnouncementSlideText"" character varying(500) DEFAULT 'Dengeli beslenme bağışıklığınızı güçlendirir. Günde en az 2 litre su tüketmeyi unutmayınız.' NOT NULL;

            ALTER TABLE IF EXISTS ""DiningScreenConfigs"" ADD COLUMN IF NOT EXISTS ""MainZoneDisplayMode"" character varying(30) DEFAULT 'daily' NOT NULL;
            ALTER TABLE IF EXISTS ""DiningScreenConfigs"" ADD COLUMN IF NOT EXISTS ""MainZoneCustomMediaJson"" text DEFAULT '[]';
            ALTER TABLE IF EXISTS ""DiningScreenConfigs"" ADD COLUMN IF NOT EXISTS ""ExternalEmbedHtml"" text;
            ALTER TABLE IF EXISTS ""DiningScreenConfigs"" ADD COLUMN IF NOT EXISTS ""ShowExternalEmbed"" boolean DEFAULT false NOT NULL;
            ALTER TABLE IF EXISTS ""DiningScreenConfigs"" ADD COLUMN IF NOT EXISTS ""ExternalEmbedSlideTitle"" character varying(150) DEFAULT 'Duyuru & Haber' NOT NULL;
            ALTER TABLE IF EXISTS ""DiningScreenConfigs"" ADD COLUMN IF NOT EXISTS ""WeeklyTableFontSize"" integer DEFAULT 12 NOT NULL;
            ALTER TABLE IF EXISTS ""DiningScreenConfigs"" ADD COLUMN IF NOT EXISTS ""ExternalEmbedsJson"" text DEFAULT '[]';
            ALTER TABLE IF EXISTS ""DiningScreenConfigs"" ADD COLUMN IF NOT EXISTS ""SeminarProgramsJson"" text DEFAULT '[]';

            ALTER TABLE IF EXISTS ""DailyMenus"" ADD COLUMN IF NOT EXISTS ""BreakfastItemsJson"" text DEFAULT '[]';
            ALTER TABLE IF EXISTS ""DailyMenus"" ADD COLUMN IF NOT EXISTS ""BreakfastCalories"" integer;
            ALTER TABLE IF EXISTS ""DailyMenus"" ADD COLUMN IF NOT EXISTS ""BreakfastServiceHours"" character varying(50) DEFAULT '07:30 - 09:00';
            ALTER TABLE IF EXISTS ""DailyMenus"" ADD COLUMN IF NOT EXISTS ""LunchItemsJson"" text DEFAULT '[]';
            ALTER TABLE IF EXISTS ""DailyMenus"" ADD COLUMN IF NOT EXISTS ""LunchServiceHours"" character varying(50) DEFAULT '12:00 - 13:30';
            ALTER TABLE IF EXISTS ""DailyMenus"" ADD COLUMN IF NOT EXISTS ""DinnerItemsJson"" text DEFAULT '[]';
            ALTER TABLE IF EXISTS ""DailyMenus"" ADD COLUMN IF NOT EXISTS ""DinnerCalories"" integer;
            ALTER TABLE IF EXISTS ""DailyMenus"" ADD COLUMN IF NOT EXISTS ""DinnerServiceHours"" character varying(50) DEFAULT '18:00 - 19:30';

            CREATE TABLE IF NOT EXISTS ""ScreenGroups"" (
                ""Id"" uuid NOT NULL PRIMARY KEY,
                ""Name"" character varying(100) NOT NULL,
                ""Description"" character varying(300) NOT NULL DEFAULT '',
                ""IsSynchronized"" boolean NOT NULL DEFAULT true,
                ""SyncEpochMs"" bigint NOT NULL DEFAULT 0,
                ""CreatedAt"" timestamp with time zone NOT NULL DEFAULT NOW(),
                ""UpdatedAt"" timestamp with time zone NOT NULL DEFAULT NOW()
            );
            CREATE UNIQUE INDEX IF NOT EXISTS ""IX_ScreenGroups_Name"" ON ""ScreenGroups"" (""Name"");
        ");

        SeedInitialData(db);

        // Mevcut ekranların GroupName değerlerini ve varsayılan grupları ScreenGroups tablosuna aktar
        var existingGroupNames = db.ScreenGroups.Select(g => g.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var requiredDefaults = new[] { "Genel", "Yemekhane", "Konferans" };
        var screenGrpNames = db.Screens.Select(s => s.GroupName).Where(n => !string.IsNullOrWhiteSpace(n)).Distinct().ToList();
        foreach (var gName in requiredDefaults.Concat(screenGrpNames))
        {
            var trimmed = (gName ?? "").Trim();
            if (!string.IsNullOrEmpty(trimmed) && !existingGroupNames.Contains(trimmed))
            {
                db.ScreenGroups.Add(new Kdys.Api.Models.ScreenGroup
                {
                    Name = trimmed,
                    IsSynchronized = true,
                    SyncEpochMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()
                });
                existingGroupNames.Add(trimmed);
            }
        }
        db.SaveChanges();
    }
    catch (Exception ex)
    {
        var logger = scope.ServiceProvider.GetRequiredService<ILogger<Program>>();
        logger.LogError(ex, "Veritabanı başlatılırken hata oluştu.");
    }
}

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseCors("KdysCorsPolicy");
app.UseRouting();

app.MapControllers();
app.MapHub<ScreenHub>("/hub/screens");

app.Run();

// ==============================================================================
// Başlangıç Kurulum Tohum Verileri (5 Masa, 1 Kürsü, 1 Yemekhane Ekranı ve Menüler)
// ==============================================================================
static void SeedInitialData(KdysDbContext db)
{
    // 0. Başlangıç Kullanıcı Hesapları (Yönetici & Operatörler)
    if (!db.Users.Any())
    {
        db.Users.AddRange(
            new User
            {
                Username = "admin",
                PasswordHash = PasswordService.HashPassword("KdysAdmin2026!"),
                FullName = "Sistem Yöneticisi",
                Role = UserRole.Admin,
                IsActive = true
            },
            new User
            {
                Username = "yemekhane",
                PasswordHash = PasswordService.HashPassword("Yemekhane2026!"),
                FullName = "Yemekhane Sorumlusu",
                Role = UserRole.DiningOperator,
                IsActive = true
            },
            new User
            {
                Username = "konferans",
                PasswordHash = PasswordService.HashPassword("Konferans2026!"),
                FullName = "Konferans Salonu Operatörü",
                Role = UserRole.ConferenceOperator,
                IsActive = true
            }
        );
        db.SaveChanges();
    }

    if (!db.Screens.Any())
    {
        // 1. Konferans Masa Ekranları (1..5)
        for (int i = 1; i <= 5; i++)
        {
            db.Screens.Add(new Screen
            {
                DeviceCode = $"KDYS-CONF-DESK-0{i}",
                Name = $"Konferans Masa {i}",
                GroupName = "Konferans",
                Type = ScreenType.ConferenceDesk,
                Orientation = ScreenOrientation.Horizontal,
                DeskNumber = i,
                Resolution = "1920x1080"
            });
        }

        // 2. Dikey Kürsü Ekranı
        db.Screens.Add(new Screen
        {
            DeviceCode = "KDYS-CONF-LECTERN",
            Name = "Konferans Kürsü Ekranı",
            GroupName = "Konferans",
            Type = ScreenType.ConferenceLectern,
            Orientation = ScreenOrientation.Vertical,
            Resolution = "1080x1920"
        });

        // 3. Yemekhane Bölünmüş (Split-Zone) Ekranı
        db.Screens.Add(new Screen
        {
            DeviceCode = "KDYS-DINE-01",
            Name = "Yemekhane Ana Giriş Ekranı",
            GroupName = "Yemekhane",
            Type = ScreenType.DiningHall,
            Orientation = ScreenOrientation.Horizontal,
            Resolution = "1920x1080"
        });

        db.SaveChanges();
    }

    // Yemekhane Ekran Konfigürasyonu
    if (!db.DiningScreenConfigs.Any())
    {
        var dineScreen = db.Screens.FirstOrDefault(s => s.DeviceCode == "KDYS-DINE-01");
        db.DiningScreenConfigs.Add(new DiningScreenConfig
        {
            ScreenId = dineScreen?.Id ?? Guid.NewGuid(),
            InstitutionName = "KURUMSAL DİJİTAL YAYIN SİSTEMİ",
            SwitchMode = DaySwitchMode.DefaultAuto21, // Saat 21:00'de yarının menüsüne otomatik geçiş
            CustomSwitchTime = "21:00",
            MainZoneRatioPercent = 66, // 3'te 2'si Günün Menüsü
            ShowDishImages = true,
            SideZoneSlideIntervalSeconds = 10,
            ShowTomorrowMenuInSideZone = true,
            ShowWeeklySummaryInSideZone = true,
            ShowAnnouncementsInSideZone = true,
            MarqueeTickerText = "Afiyet olsun. Yemekhane çalışma saatleri: Öğle 12:00 - 13:30, Akşam 18:00 - 19:30"
        });
        db.SaveChanges();
    }

    // Yemek Kütüphanesi (Sözlük) Tohum Verisi
    if (!db.Dishes.Any())
    {
        db.Dishes.AddRange(
            new Dish { Name = "Süzme Mercimek Çorbası", Category = DishCategory.Soup, Calories = 180, ImageUrl = "https://images.unsplash.com/photo-1547592166-23ac45744acd?w=300", Allergens = "Glüten içermez" },
            new Dish { Name = "Fırın Güveç / İzmir Köfte", Category = DishCategory.MainDish, Calories = 420, ImageUrl = "https://images.unsplash.com/photo-1529042410759-befb1204b468?w=300", Allergens = "Glüten, Kırmızı Et" },
            new Dish { Name = "Şehriyeli Pirinç Pilavı", Category = DishCategory.SideDish, Calories = 240, ImageUrl = "https://images.unsplash.com/photo-1512058564366-18510be2db19?w=300", Allergens = "Glüten" },
            new Dish { Name = "Fırın Sütlaç", Category = DishCategory.DessertOrFruit, Calories = 260, ImageUrl = "https://images.unsplash.com/photo-1551024709-8f23befc6f87?w=300", Allergens = "Süt Ürünü (Laktoz)" },
            new Dish { Name = "Mevsim Salata & Ayran", Category = DishCategory.Extra, Calories = 110, ImageUrl = "https://images.unsplash.com/photo-1540420773420-3366772f4999?w=300", Allergens = "Süt Ürünü" },
            new Dish { Name = "Ezogelin Çorbası", Category = DishCategory.Soup, Calories = 175, ImageUrl = "https://images.unsplash.com/photo-1547592166-23ac45744acd?w=300", Allergens = "Glüten" },
            new Dish { Name = "Tavuk Sote / Sebzeli Piliç", Category = DishCategory.MainDish, Calories = 350, ImageUrl = "https://images.unsplash.com/photo-1604908176997-125f25cc6f3d?w=300", Allergens = "Beyaz Et" },
            new Dish { Name = "Bulgur Pilavı", Category = DishCategory.SideDish, Calories = 210, ImageUrl = "https://images.unsplash.com/photo-1512058564366-18510be2db19?w=300", Allergens = "Glüten" },
            new Dish { Name = "Yayla Çorbası", Category = DishCategory.Soup, Calories = 160, ImageUrl = "https://images.unsplash.com/photo-1547592166-23ac45744acd?w=300", Allergens = "Laktoz" },
            new Dish { Name = "Etli Kuru Fasulye", Category = DishCategory.MainDish, Calories = 450, ImageUrl = "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=300", Allergens = "Kırmızı Et" }
        );
        db.SaveChanges();
    }

    // Örnek Günlük Menüler (Bugün ve Yarın)
    var today = DateOnly.FromDateTime(DateTime.Today);
    if (!db.DailyMenus.Any())
    {
        db.DailyMenus.AddRange(
            new DailyMenu
            {
                MenuDate = today,
                Soup = "Süzme Mercimek Çorbası",
                MainDish = "Fırın Güveç / İzmir Köfte",
                SideDish = "Şehriyeli Pirinç Pilavı",
                DessertOrFruit = "Fırın Sütlaç",
                ExtraItem = "Mevsim Salata & Ayran",
                TotalCalories = 840,
                DietaryNote = "Glüten ve süt ürünü içerir."
            },
            new DailyMenu
            {
                MenuDate = today.AddDays(1),
                Soup = "Ezogelin Çorbası",
                MainDish = "Tavuk Sote / Sebzeli Piliç",
                SideDish = "Bulgur Pilavı",
                DessertOrFruit = "Mevsim Meyvesi (Mandalina / Elma)",
                ExtraItem = "Yoğurt",
                TotalCalories = 780,
                DietaryNote = "Glüten içerir."
            },
            new DailyMenu
            {
                MenuDate = today.AddDays(2),
                Soup = "Yayla Çorbası",
                MainDish = "Etli Kuru Fasulye",
                SideDish = "Tereyağlı Pirinç Pilavı",
                DessertOrFruit = "Kemalpaşa Tatlısı",
                ExtraItem = "Karışık Turşu",
                TotalCalories = 920,
                DietaryNote = "Geleneksel menü."
            }
        );
        db.SaveChanges();
    }

    // Örnek Seminer ve Konuşmacılar
    if (!db.Seminars.Any())
    {
        var sampleSeminar = new Seminar
        {
            Title = "2026 YILI STRATEJİK DEĞERLENDİRME VE VİZYON ÇALIŞTAYI",
            Subtitle = "I. Oturum: Dijitalleşme ve Kurumsal Dönüşüm",
            EventDate = DateTime.Today,
            ThemeColor = "#0f172a",
            AccentColor = "#3b82f6",
            IsActive = true,
            IsDraft = false,
            LecternConfig = new LecternConfig
            {
                Mode = LecternMode.SpeakerInfo,
                SpeakerName = "Prof. Dr. Mehmet Özkan",
                SpeakerTitle = "Açılış Konuşmacısı",
                RemainingMinutes = 20,
                IsTimerRunning = true
            },
            Speakers = new List<Speaker>
            {
                new() { FullName = "Prof. Dr. Mehmet Özkan", Title = "Rektör / Kurum Başkanı", Institution = "Yönetim Kurulu", AssignedDeskNumber = 1, OrderIndex = 1 },
                new() { FullName = "Doç. Dr. Ayşe Yılmaz", Title = "Genel Sekreter", Institution = "İdari ve Mali İşler", AssignedDeskNumber = 2, OrderIndex = 2 },
                new() { FullName = "Dr. Hasan Kaya", Title = "Daire Başkanı", Institution = "Bilgi İşlem Daire Başkanlığı", AssignedDeskNumber = 3, OrderIndex = 3 },
                new() { FullName = "Müh. Selin Demir", Title = "Yazılım Koordinatörü", Institution = "Dijital Dönüşüm Ofisi", AssignedDeskNumber = 4, OrderIndex = 4 },
                new() { FullName = "Av. Burak Çelik", Title = "Hukuk Müşaviri", Institution = "Hukuk Birimi", AssignedDeskNumber = 5, OrderIndex = 5 }
            }
        };

        db.Seminars.Add(sampleSeminar);
        db.SaveChanges();
    }
}
