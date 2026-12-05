# KDYS — Kullanım Kılavuzu

Bu kılavuz, Kurumsal Dijital Yayın Sistemi (KDYS) sunucusunun kurulumunu, istemci uygulamalarının (Windows, Android, Google TV, Pardus) devreye alınmasını ve yönetim panelinin günlük kullanımını adım adım anlatır.

---

## 1. Sunucu Kurulumu

### Linux (Ubuntu / Debian / Pardus) Sunucu
1. Projeyi sunucuya indirin:
   ```bash
   git clone https://github.com/<kullanici-adi>/kdys.git
   cd kdys
   ```
2. Kurulum betiğini çalıştırın:
   ```bash
   chmod +x server/install-server.sh
   ./server/install-server.sh
   ```
3. İşlem bittiğinde ekranda görünen adresten yönetim paneline ulaşabilirsiniz:
   * Yönetim Paneli: `http://<SUNUCU_IP>/admin/`
   * Varsayılan Yönetici Hesabı: **Kullanıcı:** `admin` — **Şifre:** `KdysAdmin2026!`

### Windows Sunucu (Docker Desktop)
1. Bilgisayarda Docker Desktop'ın çalıştığından emin olun.
2. `server\install-server.bat` dosyasına çift tıklayın.
3. Yönetim paneli `http://localhost/admin/` adresinde açılacaktır.

> **Güvenlik Notu:** İlk girişten sonra sol menüden **Ayarlar ve Hesap** bölümüne girip yönetici şifresini değiştirmeniz önerilir.

---

## 2. İstemci Uygulamalarının Kurulumu ve Kullanımı

### 2.1 Windows Masaüstü Uygulaması (Tarayıcı Gerektirmez)
1. `clients\windows\Calistir.bat` dosyasını çalıştırarak uygulamayı hemen açabilir veya `clients\windows\Derle_EXE.bat` ile kurulum dosyası (`dist\KDYS Ekran Setup.exe`) oluşturup diğer bilgisayarlara kurabilirsiniz.
2. Uygulama açıldığında yerel ağdaki KDYS sunucusunu otomatik bulur ve cihazın MAC adresini gösterir.
3. Başlangıç penceresinden seçebilirsiniz:
   * **Yayın Ekranı Modu:** Televizyon / yemekhane / konferans ekranı olarak açılır.
   * **Yönetim Paneli Modu:** Yöneticinin bilgisayarında paneli ayrı bir masaüstü programı olarak açar (Canlı Ekran Yayını özelliği bu modda kısıtsız çalışır).
   * **Tam Ekran / Pencere Modu:** Uygulama çalışırken istediğiniz zaman **`F11`** tuşuna basarak tam ekran ve pencere modu arasında geçiş yapabilirsiniz.
   * Üst menüdeki **Bağlantı ve Ayarlar** altından **Windows Açılışında Otomatik Başlat** seçeneğini işaretleyebilirsiniz.

### 2.2 Android Tablet & Google TV Uygulaması
1. `clients\android-tv\` klasörünü Android Studio ile açıp **Build > Build Bundle(s) / APK(s) > Build APK(s)** menüsünden APK dosyasını oluşturun ve cihazınıza yükleyin.
2. Google TV ana ekranında **KDYS Ekran** afişiyle görünür.
3. Uygulama açıldığında yerel ağdaki sunucuyu otomatik keşfeder ve MAC adresiyle eşleşmeye hazır hale gelir.
4. **Ayarlara Ulaşma ve Tam Ekran / Pencere Geçişi:**
   * Dokunmatik tablette: Ekranın **sol üst köşesine 5 kez hızlıca dokunun**.
   * Google TV kumandasında: **MENU**, **INFO** veya **Ayarlar** tuşuna basın.
   * Varsayılan PIN: **`1453`**.
   * Açılan menüden **Pencere Moduna Geç / Tam Ekran Moduna Geç**, **Yönetim Panelini Aç**, **Sunucu IP Otomatik Tara** ve **Sabit Cihaz Kodu** ayarlarını tek tıkla yapabilirsiniz.

### 2.3 Pardus Masaüstü
```bash
chmod +x clients/pardus/Pardus_Kiosk_Kurulum.sh
./clients/pardus/Pardus_Kiosk_Kurulum.sh
```
* Sol üst köşeye 5 kez tıklayarak veya `Ctrl + Alt + K` ile (`1453`) yönetici menüsünü açabilirsiniz.

---

## 3. Ekranları MAC Adresi ile Eşleştirme (IP Değişimine Karşı Koruma)

Sunucu IP adresi ileride değişirse ekranların etkilenmemesi için MAC eşleştirmesi kullanmanız önerilir:
1. Ekran cihazında KDYS uygulamasını açın. Cihaz daha önce tanımlı değilse ekranda **MAC Adresi** ve 6 haneli kod görünür.
2. Yönetim Panelinde **Sistem > Ekranlar ve MAC** sayfasına gidin.
3. **Onay Bekleyen Yeni Cihazlar** kutusundaki cihazın yanındaki **Onayla ve Eşle** butonuna tıklayın.
4. **Hazır Ekran Rolü** listesinden örneğin **Yemekhane Ana Ekranı (KDYS-DINE-01)** seçip kaydedin.
5. Ekran birkaç saniye içinde otomatik olarak yayına geçecektir.

> **Acil Durum Yedeği:** Eşleştirme yapmadan doğrudan sabit ekran koduyla açmak gerekirse, Windows'ta `Baslat_Acil_Sabit_Kiosk.bat` dosyasını veya uygulama menüsündeki **Sabit Cihaz Kodu (KDYS-DINE-01)** seçeneğini kullanabilirsiniz.

---

## 4. Yemek Menüsü Planlama (Sınırsız Hafta)

1. Sol menüden **Yemekhane > Yemek Menüsü** sayfasını açın.
2. **Takvim veya Kayıtlı Haftalar:**
   * Sol üstteki aylık takvimden ileri/geri oklarıyla istediğiniz aya veya yıla gidip gün seçebilirsiniz.
   * **Kayıtlı Haftalar** kutusunda veritabanındaki tüm planlı haftalar listelenir. **+ Yeni Hafta** butonu sizi otomatik olarak sıradaki boş haftaya götürür. Hafta sayısı sınırı yoktur.
3. **Haftayı Kopyalama:**
   * Üstteki **Haftayı Kopyala** butonuna tıklayıp kaynak haftayı ve hedef haftayı seçerek 7 günlük menüyü tek tıkla çoğaltabilirsiniz.
4. **Hızlı Metin veya Görselden Aktarma:**
   * Seçili öğünde **Hızlı Metin ile Yemek Aktar** bölümüne yemekleri virgülle ayırıp yapıştırabilirsiniz.
   * **Görselden Menü Aktar** ile haftalık menü fotoğrafı yükleyebilir, inceleme penceresinde istediğiniz hedef Pazartesi tarihini seçip kaydedebilirsiniz.

---

## 5. Slayt Takvimi (30+ Günlük Ramazan vb. Tarihli Planlama)

1. Sol menüden **Yemekhane > Slayt Takvimi** sayfasını açın.
2. **Çoklu Slayt Yükleme ve Günlere Otomatik Dağıtma:**
   * **+ Çoklu Slayt Ekle / Günlere Dağıt** butonuna tıklayın.
   * Bilgisayarınızdan örneğin 30 adet Ramazan görselini (dosya adları `1.jpg, 2.jpg ... 30.jpg` olabilir) tek seferde seçin.
   * **Tarih Atama Şekli** olarak **"Her dosyayı sırayla bir sonraki güne ata"** seçeneğini, **Başlangıç Tarihi** olarak 1. günü (ör. `01.03.2027`) ve **Varsayılan Süre**yi (ör. `15 sn`) seçip yükleyin.
   * Sistem dosyaları doğal sıraya dizip 1. görseli 1. güne, 2. görseli 2. güne ... 30. görseli 30. güne otomatik yerleştirir.
3. **Otomatik Gün Geçişi:**
   * Bir slayta tek tarih verildiğinde yalnızca o gün boyunca yayınlanır. Gece saat `00:00` olduğunda otomatik devre dışı kalır ve yeni günün slaytı yayına girer.
4. **Aynı Güne Birden Fazla Slayt, Süre ve Sıra Değiştirme:**
   * Aynı tarihe dilediğiniz kadar slayt ekleyebilirsiniz (sınır yoktur).
   * Her slaytın kendi **Süre (sn)** ve **Tarih** alanını satır içinden anında değiştirebilirsiniz.
   * Sıralamayı değiştirmek için slaytları solundaki `⋮⋮` tutamacından **sürükleyip bırakabilir** veya **↑ / ↓** ve **Tarih Takas** butonlarını kullanabilirsiniz.
   * Düzenlemeler bittiğinde sağ üstteki **Değişiklikleri Yayınla** butonuna basın.

---

## 6. Canlı Ekran / Pencere / Bölge Yayını (OBS Mantığı)

Bilgisayarınızda açık olan bir YouTube canlı yayınını, sunumu veya belirli bir pencere bölgesini ekranlara yansıtmak için:

1. Sol menüden **Yayın Araçları > Canlı Ekran Yayını** sayfasını açın. *(Tarayıcı HTTP kısıtlaması yaşamamak için bu işlemde Windows Masaüstü Uygulamasının Yönetim Paneli modunu kullanmanız önerilir.)*
2. **Pencere / Ekran Seç** butonuna tıklayıp bilgisayarınızdan ilgili pencereyi (ör. YouTube açık tarayıcı penceresini) seçin.
3. **Bölge Kırpma (İsteğe Bağlı):** Önizleme görüntüsünün üzerinde fareyle sürükleyerek sadece video oynatıcı alanını içine alan bir dikdörtgen çizin. Böylece tarayıcı sekmeleri ve kenar çubukları ekrana gitmez. Tam ekran görüntüye dönmek için **Tam Pencere** butonuna basın.
4. **Yayın Modunu Seçin:**
   * **Slayt Döngüsü İçinde (Örn. 4. Slayt Olarak):** Süreyi (ör. `30 sn` veya `60 sn`) girip **Canlı Yayını Başlat** butonuna basın. Sistem kanalı otomatik olarak Slayt Takvimine ekler. Ekran 1., 2., 3. slaytları gösterdikten sonra belirlediğiniz süre boyunca bilgisayarınızdaki canlı yayını tam ekran gösterir, süre dolunca döngüye devam eder. Yayını durdurduğunuzda bu slayt otomatik atlanır.
   * **Anında Tam Ekran:** Hedef ekranı (Tüm Ekranlar veya Yemekhane) seçip **Canlı Yayını Başlat** dediğinizde mevcut içeriğin üzerine anında tam ekran canlı yayın açılır.
5. **Bilgisayar Açık Kalmadan YouTube Yayını:** Sağ alttaki **YouTube / Harici Canlı Yayın Bağlantısı** kutusuna YouTube linkini yapıştırıp süreyi girerek doğrudan slayt olarak ekleyebilirsiniz.

---

## 7. Çoklu Konferans Salonu, Akıllı Masa ve Dijital Kürsü Yönetimi

Kurumunuzda birden fazla konferans veya eğitim salonu olduğunda her salonu bağımsız olarak yönetebilirsiniz:

1. Sol menüden **Konferans Salonu > Masa ve Kürsü** sayfasını açın.
2. **Yeni Salon Ekleme:**
   * Sağ üstteki **+ Yeni Salon Ekle** butonuna tıklayın.
   * Salon adını (ör. *2. Konferans Salonu*), başlangıç masa sayısını (ör. `5`) ve **Dijital Kürsü Ekranı ekle** seçeneğini belirleyip kaydedin.
   * Sistem o salonun tüm masa ekranları (`KDYS-SALON2-DESK-01..05`) ve kürsü ekranı (`KDYS-SALON2-LECTERN`) için cihaz kayıtlarını otomatik açar.
3. **Salona Sonradan Masa veya Kürsü Ekleme / Çıkarma:**
   * Üstteki salon çubuğundan ilgili salonu seçin.
   * **+ Masa Ekranı Ekle** ile dilediğiniz kadar yeni akıllı masa ekranı ekleyebilir, kartlardaki **Sil** butonuyla kaldırabilirsiniz.
   * **+ Dijital Kürsü Ekle / Kürsüyü Kaldır** ile salonun kürsü ekranını açıp kapatabilirsiniz.
4. **MAC Eşleştirme:**
   * Her masa kartındaki **MAC** veya kürsü kutusundaki **MAC Ata** butonuna tıklayarak ilgili salon cihazını doğrudan MAC adresiyle eşleştirebilirsiniz.

---

## 8. Panel Teması (Açık / Koyu Tema)

* Yönetim paneli varsayılan olarak göz yormayan ferah **Açık Tema** ile açılır.
* Sağ üst çubuktaki **Koyu Tema / Açık Tema** butonuyla veya **Ayarlar ve Hesap** sayfasından istediğiniz zaman tema değiştirebilirsiniz. Seçiminiz tarayıcıda/uygulamada hatırlanır.
