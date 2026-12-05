# KDYS — Kurumsal Dijital Yayın Sistemi

Kurumların yemekhane bilgi ekranlarını, duyuru televizyonlarını ve konferans salonu ekranlarını tek merkezden yönetmesi için geliştirilmiş açık kaynaklı dijital yayın (digital signage) yazılımıdır.

---

## Temel Özellikler

* **Yemek Menüsü Planlama (Sınırsız Hafta):** İstediğiniz kadar ileri tarihe haftalık kahvaltı, öğle ve akşam menüsü planlama, kayıtlı haftaları başka haftalara kopyalama, metinden veya görselden menü aktarma.
* **Tarih Bazlı Slayt Takvimi:** Her slayta ayrı süre ve tarih atama. 30+ görseli tek seferde yükleyip belirlenen tarihten itibaren gün gün otomatik dağıtma (ör. Ramazan takvimi), sürükle-bırak sıralama, aynı güne birden fazla slayt ekleme.
* **Canlı Ekran ve Bölge Yayını:** Bilgisayardaki bir pencereyi (ör. YouTube canlı yayını) veya fareyle seçilen belirli bir ekran alanını hedef ekranlara tam ekran olarak ya da slayt döngüsü içinde belirlenen süre boyunca yayınlama.
* **Dahili Görsel Düzenleyici:** Ek programa ihtiyaç duymadan görsel kırpma, döndürme, parlaklık ayarı ve başlık ekleyerek doğrudan slaytlara gönderme.
* **Konferans Salonu Yönetimi:** 5 masa ekranı ve 1 dikey kürsü ekranını anlık olarak konuşmacı, afiş, video veya sayaç modunda yönetme.
* **Otomatik Sunucu Keşfi ve MAC Eşleştirme:** İstemci uygulamaları yerel ağda sunucuyu otomatik bulur; sunucu IP adresi değişse dahi ekranlar kesintisiz çalışmaya devam eder.
* **Çoklu Platform İstemci Uygulamaları:** Web tarayıcı gerektirmeden tam ekran veya pencere modunda çalışan **Windows**, **Android**, **Google TV** ve **Pardus** istemcileri.
* **Ferah Arayüz ve Tema Seçeneği:** Göz yormayan açık tema varsayılan olarak gelir; kullanıcı tek tıkla koyu temaya geçebilir.

---

## Proje Yapısı

```text
kdys/
├── backend/              # ASP.NET Core 8 Web API + SignalR + PostgreSQL
├── frontend/
│   ├── admin/            # Yönetim Paneli (HTML / CSS / Modüler JS)
│   └── player/           # Ekran Oynatıcı (Yemekhane, Slayt, Canlı Yayın, Konferans)
├── infra/                # Docker Compose, Nginx ve Ubuntu kurulum dosyaları
├── server/               # Sunucu tek tık kurulum betikleri (Linux & Windows)
├── clients/
│   ├── windows/          # Windows Masaüstü Uygulaması (Electron — Tam Ekran / Pencere)
│   ├── android-tv/       # Android ve Google TV Uygulaması (Gradle / APK projesi)
│   └── pardus/           # Pardus Linux Kiosk ve Masaüstü Kurulumu
├── docs/
│   ├── KULLANIM_KILAVUZU.md
│   └── TEKNIK_DEGISIKLIK_DOKUMU.md
├── .env.example
└── LICENSE
```

---

## Hızlı Kurulum

### 1. Sunucu Kurulumu (Server)

**Ubuntu / Debian / Pardus:**
```bash
git clone https://github.com/<kullanici-adi>/kdys.git
cd kdys
chmod +x server/install-server.sh
./server/install-server.sh
```

**Windows (Docker Desktop):**
`server\install-server.bat` dosyasını çalıştırın.

Kurulum sonrasında tarayıcıdan veya Windows uygulamasından panele ulaşın:
* Yönetim Paneli: `http://<SUNUCU_IP>/admin/`
* Varsayılan Yönetici: `admin` / `KdysAdmin2026!` *(İlk girişte Ayarlar bölümünden değiştirmeniz önerilir.)*

### 2. İstemci Kurulumları (Client)

* **Windows Masaüstü Uygulaması:** `clients/windows/Calistir.bat` ile doğrudan açabilir veya `clients/windows/Derle_EXE.bat` ile kurulum `.exe` dosyasını üretebilirsiniz. Açıldıktan sonra `F11` tuşuyla Tam Ekran ve Pencere modu arasında geçiş yapılır.
* **Android & Google TV Uygulaması:** `clients/android-tv/` klasörünü Android Studio ile açarak **Build > Build APK(s)** adımıyla APK üretin ve Android tablet veya Google TV cihazınıza kurun.
* **Pardus Masaüstü:** `Pardus_Kiosk_Kurulum.sh` betiğini çalıştırın.

---

## Belgeler

* [Kullanım Kılavuzu](docs/KULLANIM_KILAVUZU.md)
* [Teknik Değişiklik ve Arka Plan Dökümü](docs/TEKNIK_DEGISIKLIK_DOKUMU.md)

## Lisans

Bu proje [MIT Lisansı](LICENSE) altında sunulmaktadır.
