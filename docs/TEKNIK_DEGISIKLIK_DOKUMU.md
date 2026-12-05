# KDYS — Teknik Değişiklik ve Arka Plan İşlemleri Dökümü

Bu belge, KDYS projesinin son sürümüne ulaşması için arka planda yapılan tüm mimari, sunucu (backend), arayüz (frontend), oynatıcı (player), istemci (client) ve GitHub düzenlemelerinin kapsamlı dökümünü içerir.

---

## 1. Sunucu (Backend — ASP.NET Core 8 & SignalR)

### 1.1 Canlı Ekran / Pencere / Bölge Yayını Altyapısı (`backend/Controllers/LiveStreamController.cs`)
* Bilgisayardan seçilen bir pencere, ekran veya kırpılmış alanın harici RTMP/OBS sunucusuna gerek kalmadan yayınlanabilmesi için bellek içi düşük gecikmeli akış tamponu (`ConcurrentDictionary<string, LiveStreamChannelState>`) oluşturuldu.
* Eklenen REST uç noktaları:
  * `GET /api/livestream/channels` — Aktif yayın kanallarının durumunu listeler.
  * `GET /api/livestream/status/{streamId}` — Belirli bir kanalın yayında olup olmadığını bildirir.
  * `POST /api/livestream/start` — Kanalı başlatır; mod `"fullscreen"` ise hedef ekranlara SignalR üzerinden `LiveStreamStarted` sinyali gönderir, `"slide"` ise slayt döngüsü için kanalı aktif eder.
  * `POST /api/livestream/stop` — Kanalı durdurur, tamponu temizler ve `LiveStreamStopped` sinyali yollar.
  * `POST /api/livestream/frame/{streamId}` — Yönetici bilgisayarından gelen kırpılmış JPEG karelerini alır (maks. 10 MB, anlık güncelleme).
  * `GET /api/livestream/frame/{streamId}` — Ekranların en güncel kareyi `Cache-Control: no-store` ile çekmesini sağlar.

### 1.2 WebRTC Sinyalizasyon Genişlemesi (`backend/Hubs/ScreenHub.cs`)
* `JoinLiveStreamRoom`, `RequestLiveStreamOffer`, `SendRtcOffer`, `SendRtcAnswer`, `SendRtcIceCandidate` metodları `ScreenHub` içerisine eklendi.

### 1.3 Sınırsız Haftalık Yemek Menüsü API'leri (`backend/Controllers/DiningController.cs`)
* `GET /api/dining/weeks` — Veritabanında kayıtlı tüm haftaları (hafta sınırı olmaksızın) Pazartesi–Pazar grupları ve dolu gün sayılarıyla döndürür.
* `POST /api/dining/copy-week` — Herhangi bir kaynak haftanın 7 günlük 3 öğün menüsünü istenen herhangi bir hedef haftaya (Pazartesi hizalamalı) kopyalar.
* `DELETE /api/dining/week?mondayDate=YYYY-MM-DD` — Belirli bir haftanın menüsünü topluca temizler.

### 1.4 Otomatik Sunucu Keşfi ve MAC Eşleştirme (`backend/Controllers/ScreensController.cs`)
* `GET /api/screens/discover` uç noktası ile istemcilerin yerel ağda sunucu IP'sini otomatik bulması sağlandı.
* `PairScreen` metoduna mükerrer MAC temizliği eklendi (aynı MAC adresi yeni bir ekrana atandığında eski ekrandan otomatik kaldırılır).
* `KioskHandshakeRequest` içine `ForceDeviceCode` özelliği eklenerek hem MAC öncelikli eşleştirme hem de acil durum sabit cihaz kodu (`?device=KDYS-DINE-01`) birlikte desteklendi.

### 1.5 Çoklu Konferans Salonu, Masa ve Kürsü Yönetimi (`backend/Models/Conference.cs`, `backend/Controllers/ConferenceController.cs`)
* `Seminar` modeline `HallName`, `HallCode`, `DeskCount` ve `HasLectern` kolonları (ve `Program.cs` içine otomatik idempotent `ALTER TABLE` şema uyumluluğu) eklendi.
* Eklenen çoklu salon uç noktaları:
  * `GET /api/conference/halls` — Tüm salonları, masalarını, kürsülerini ve MAC durumlarını listeler.
  * `POST /api/conference/halls` / `PUT /api/conference/halls/{hallId}` / `DELETE /api/conference/halls/{hallId}` — Sınırsız yeni konferans salonu oluşturma, düzenleme ve silme.
  * `POST /api/conference/halls/{hallId}/desks` ve `DELETE /api/conference/halls/{hallId}/desks/{deskNumber}` — Seçili salona sınırsız akıllı masa ekranı ekleme/çıkarma (otomatik `Screens` kaydıyla birlikte).
  * `POST /api/conference/halls/{hallId}/lectern/toggle` — Seçili salona dijital kürsü ekranı ekleme/kaldırma.
  * `GET /api/conference/by-device/{deviceCode}` — Evrensel cihaz kodu çözücüsü (`KDYS-CONF-DESK-01`, `KDYS-SALON2-DESK-01`, `KDYS-SALON2-LECTERN` vb.).

### 1.6 Otomatik Kurulum Dosyası Derleme (`.github/workflows/build-clients.yml`)
* GitHub Actions üzerinden tek tıkla Windows (`Setup.exe` / `Portable.exe`) ve Android / Google TV (`KDYS-Android-GoogleTV.apk`) kurulum dosyalarını üreten iş akışı eklendi.

---

## 2. Yönetim Paneli Yeniden Yapılandırması (`frontend/admin/`)

Tek dosyada 4.800 satıra ulaşan eski yapı, bakımı kolay ve sade 1 HTML + 1 CSS + 6 JS modülüne ayrıldı:

| Dosya | Sorumluluğu |
| :--- | :--- |
| `frontend/admin/index.html` | Sol ağaç menüsü, üst durum çubuğu, tek göreve odaklı 11 temiz sayfa ve 9 sade modal |
| `frontend/admin/styles.css` | Ferah açık tema (sıcak açık gri `#f4f6f8`, beyaz kartlar, petrol yeşili `#1f6e6c`, toprak kehribar `#b5651d`) ve isteğe bağlı yumuşak koyu tema (`[data-theme="dark"]`) |
| `frontend/admin/js/core.js` | Oturum (JWT login/logout/şifre), tema tercihi (`localStorage`), toast bildirimleri, tarih ve Türkçe yemek imla düzeltici (`TR_FOOD_FIX_MAP`) |
| `frontend/admin/js/dining.js` | Sınırsız aylık/haftalık takvim, Kayıtlı Haftalar listesi, Hafta Kopyalama, 3 öğün editörü, metinden ve görselden (sınırsız hedef hafta seçimli) aktarım, ekran görünüm ve saat ayarları |
| `frontend/admin/js/slides.js` | Sınırsız tarihli slayt takvimi, doğal sayısal sıralı toplu çoklu dosya yükleme ve günlere ardışık dağıtma (`sequential`, `same_date`, `date_range`, `always`), sürükle-bırak sıralama, tarih takası, canlı yayın ve web/embed slaytları |
| `frontend/admin/js/livestream.js` | OBS mantığı ekran/pencere yakalama (`getDisplayMedia` + Electron `desktopCapturer`), fareyle sürüklenebilir kırpma dikdörtgeni (`crop`), FPS/kalite seçimi, gizli `<canvas>` kırpma ve JPEG akışı, tam ekran veya slayt döngüsü modu, YouTube canlı link desteği |
| `frontend/admin/js/studio.js` | Dahili görsel kırpma, döndürme, yakınlaştırma, parlaklık/karartma ve metin ekleme aracı |
| `frontend/admin/js/conference_screens.js` | Özet istatistikleri, Medya Arşivi, Anlık Zorunlu Yayın, Konferans Masa 1–5 / Kürsü yönetimi, Ekran/MAC eşleştirme ve Canlı Önizleme |

---

## 3. Oynatıcı Ekranı (`frontend/player/index.html`)

* **Tarihli Slayt Filtreleme (`isPlayerSlideVisibleToday`):** Her slayt için `always`, `single_date` (sadece o tarih) ve `date_range` (tarih aralığı) kuralları eklendi. Gece `00:00` geçişinde `lastRenderedDiningDayIso` kontrolü ile yeni günün menüsü ve slaytları otomatik yüklenir.
* **Canlı Ekran Yayını Oynatıcısı:**
  * Slayt döngüsünde `type === "livestream"` slaytına sıra geldiğinde `/api/livestream/frame/{streamId}` uç noktasından yüksek hızlı kare akışı başlatılır. Yayın kapalıysa 2 başarısız istekte otomatik sonraki slayta geçilir (siyah ekran oluşmaz).
  * SignalR üzerinden `LiveStreamStarted (mode: "fullscreen")` geldiğinde tüm ekranı kaplayan canlı yayın katmanı açılır, `LiveStreamStopped` geldiğinde normal yayına dönülür.
* **Kiosk Güvenlik & MAC Eşleştirme:** Fonksiyon kapsam hatası giderildi; `?mac=` ile otomatik eşleşme bekleme ve onaylandığı anda yayına başlama mekanizması kararlı hale getirildi.

---

## 4. Çoklu Platform İstemci Uygulamaları (`clients/`)

### 4.1 Windows Masaüstü Uygulaması (`clients/windows/`)
* `package.json`, `main.js`, `preload.js`, `launcher.html`, `Calistir.bat`, `Derle_EXE.bat`.
* Web tarayıcı gerektirmeden Electron penceresi içinde hem **Tam Ekran** hem de **Pencere Modunda** (`F11` ile anında geçiş) çalışır.
* Hem **Yayın Ekranı (Player)** hem **Yönetim Paneli (Admin)** olarak açılabilir.
* `desktopCapturer` IPC köprüsü sayesinde yerel HTTP sunucuda bile HTTPS gerektirmeden pencere ve ekran yakalayarak canlı yayın yapabilir.
* `powerSaveBlocker` ile ekran uyku/kararmasını engeller, açılışta yerel `/24` ağını tarayarak KDYS sunucusunu otomatik bulur.
* `electron-builder` ile `Setup.exe` ve portable `.exe` paketlemeye hazırdır.

### 4.2 Android & Google TV Uygulaması (`clients/android-tv/`)
* Tam Android Studio / Gradle proje yapısı (`settings.gradle`, `build.gradle`, `gradle.properties`, `app/build.gradle`, `AndroidManifest.xml`, `strings.xml`, `ic_launcher.xml`, `tv_banner.xml`, `BootReceiver.java`, `MainActivity.java`).
* Google TV ve Android TV ana ekran afişi (`tv_banner`), `LEANBACK_LAUNCHER` ve D-Pad kumanda (MENU/INFO/SETTINGS) uyumluluğu eklendi.
* **Tam Ekran Modu ↔ Pencere Modu** geçişi (`setFullscreenMode`), **Yayın Ekranı ↔ Yönetim Paneli** geçişi, otomatik `/24` sunucu IP keşfi ve cihaz açılışında otomatik başlama eklendi.

### 4.3 Pardus Masaüstü (`clients/pardus/`)
* Otomatik `/24` sunucu IP keşfi, `/sys/class/net` MAC okuma, XFCE/GNOME uyku önleyici ve masaüstü dönüş çubuğu içeren kurulum betiği.

---

## 5. GitHub ve Dağıtım Düzenlemeleri

* `.gitignore`, `.env.example`, `LICENSE` (MIT) ve ana `README.md` eklendi.
* `server/install-server.sh` (Linux/Ubuntu/Pardus) ve `server/install-server.bat` (Windows Docker Desktop) kurulum betikleri ayrıştırıldı.
* Tüm `.bat` / `.ps1` dosyaları Windows `CRLF` + ASCII, `.sh` dosyaları Unix `LF` + UTF-8 (BOM'suz) olarak normalize edildi.
