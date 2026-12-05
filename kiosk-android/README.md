# 📱 KDYS Çoklu Platform Native Kiosk Uygulamaları (Windows 11, Pardus Linux, Android TV/Tablet)

Bu klasör ve üst dizindeki betikler, **sunucu IP adresi değişse bile etkilenmeyen Otomatik Sunucu Keşfi (`/api/screens/discover`)**, **Donanım MAC Adresi ile Eşleştirme (`?mac=XX:XX:XX:XX:XX:XX`)** ve **Acil Durum Sabit Ekran Kodu (`?device=KDYS-DINE-01`)** özelliklerine sahip Native Kiosk uygulamalarını içerir.

---

## 🚀 1. Nasıl Çalışır? (Sunucu IP Değişimine Karşı Tam Koruma)

1. **Otomatik Sunucu IP Keşfi (`Auto-Discovery`):**
   * Kiosk uygulaması açıldığında önce son bilinen sunucu IP adresini (`10.100.1.49`) `/api/screens/discover` uç noktasından kontrol eder.
   * Eğer sunucu IP adresi değişmişse (örneğin `10.100.1.85` olmuşsa), Kiosk uygulaması cihazın bulunduğu yerel `/24` alt ağını paralel olarak tarar, **~1.5 saniye içinde yeni KDYS sunucu IP adresini otomatik bulur**, hafızasına kaydeder ve yayını yeni IP üzerinden açar!
   * Yayın sırasında da her 60 saniyede bir arka planda sunucu erişimini kontrol eder; IP değişirse insan müdahalesine gerek kalmadan yeni IP'ye otomatik geçer.

2. **MAC Adresi ile Eşleştirme (`MAC-First Pairing`):**
   * Kiosk uygulaması cihazın gerçek ağ kartı MAC adresini (Örn: `E4:5F:01:2A:8B:C9`) otomatik okur ve `http://<SUNUCU_IP>/player/?mac=<GERCEK_MAC>` adresiyle bağlanır.
   * Yönetim Panelinde **`🖥️ Ekran Yönetimi`** sekmesine girdiğinizde:
     * **Yöntem A (Keşfedilen Cihazdan Onaylama):** Ekran ilk açıldığında *"Yeni Keşfedilen Kiosk Ekranları"* kutusuna düşer. **`✓ Onayla ve Eşle`** butonuna tıklayıp açılan pencerede **"🎯 Hızlı Ekran Rolü Seçimi"** listesinden **`🍽️ Yemekhane Ana Ekranı (KDYS-DINE-01)`** seçeneğini seçip kaydettiğiniz anda televizyon otomatik olarak Yemekhane yayınına başlar!
     * **Yöntem B (Mevcut Yemekhane Ekranına MAC Atama):** *Kayıtlı Ekranlar* tablosundaki `KDYS-DINE-01` satırında bulunan **`🔗 MAC Ata / Düzenle`** butonuna tıklayarak yemekhane ekranının MAC adresini doğrudan girebilirsiniz.

3. **Acil Durum Yedek Yöntemi (`Emergency Fallback Mode`):**
   * Herhangi bir acil durumda MAC eşleştirmesiyle uğraşmadan doğrudan sabit ekran koduyla (`KDYS-DINE-01`) açmak için:
     * **Windows 11'de:** `Baslat_Acil_Sabit_Kiosk.bat` dosyasına çift tıklayabilir,
     * **Pardus'ta:** Masaüstündeki `KDYS_Acil_Sabit_Kiosk` kısayoluna tıklayabilir,
     * **Kiosk Ekranı Üzerinde:** Ekranın sol üst köşesine **5 kez hızlıca dokunup** `1453` PIN şifresini girerek **`🆘 Mod Değiştir: Otomatik MAC <-> Acil Sabit Kod`** butonuna basabilirsiniz.

---

## 💻 2. Platformlara Göre Kurulum

### A) Windows 11 Dokunmatik / Mini PC Ekranlar
* `kdys\Otomatik_Baslangica_Ekle.bat` dosyasına sağ tıklayıp çalıştırın.
* `KDYS_Kiosk_Kalkan.ps1` otomatik olarak `%APPDATA%` ve Başlangıç klasörüne kurulur, masaüstüne `KDYS_Kiosk_Baslat.bat` kısayolu eklenir.

### B) Pardus Linux Masaüstü Ekranlar
* Pardus cihazda uçbirimi (Terminal) açıp `Pardus_Kiosk_Kurulum.sh` betiğini çalıştırın:
  ```bash
  chmod +x Pardus_Kiosk_Kurulum.sh
  ./Pardus_Kiosk_Kurulum.sh
  ```

### C) Android TV & Android Tabletler
* `kdys/kiosk-android` klasörünü **Android Studio** ile açıp **Build > Build Bundle(s) / APK(s) > Build APK(s)** menüsünden `kdys-kiosk.apk` dosyasını derleyerek Android TV veya tablete kurabilirsiniz.
