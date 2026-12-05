# GitHub'a İlk Kez Proje Yükleme ve Otomatik APK / EXE Alma Rehberi

Bu rehber, daha önce hiç GitHub kullanmamış olsanız bile **KDYS** projesini kendi GitHub hesabınıza güvenle yüklemeniz ve **Android / Google TV `.apk`** ile **Windows `.exe`** kurulum dosyalarını otomatik oluşturmanız için adım adım hazırlanmıştır.

---

## Adım 1: GitHub Hesabı Oluşturma ve Yeni Depo (Repository) Açma

1. Tarayıcınızda **https://github.com** adresine gidin ve ücretsiz bir hesap oluşturun (**Sign up**).
2. Giriş yaptıktan sonra sağ üst köşedeki **`+`** işaretine tıklayıp **New repository** (Yeni depo) seçin.
3. Şu alanları doldurun:
   * **Repository name:** `kdys`
   * **Description:** `Kurumsal Dijital Yayin Sistemi (Yemekhane, Konferans ve Kiosk)`
   * **Public** (Herkese açık) veya **Private** (Sadece size özel) seçeneğini belirleyin.
   * **Önemli:** Alttaki *"Add a README file"* ve *".gitignore"* kutucuklarını **İŞARETLEMEYİN** (projemizin içinde zaten hazır var).
4. **Create repository** butonuna basın.
5. Açılan sayfada deponuzun adresi görünecektir, örneğin: `https://github.com/KULLANICI_ADINIZ/kdys.git` (bu adres lazım olacak).

---

## Adım 2: Projeyi GitHub'a Yükleme (İki Yöntemden Birini Seçin)

### Yöntem A — En Kolay Yol: GitHub Desktop (Komut Yazmadan, Tıklayarak)

1. **https://desktop.github.com** adresinden **GitHub Desktop** programını indirip kurun.
2. Programı açın ve **Sign in to GitHub.com** diyerek GitHub hesabınızla giriş yapın.
3. Üst menüden **File > Add local repository...** seçin.
4. **Choose...** butonuna basıp bilgisayarınızdaki proje klasörünü seçin:
   `C:\Users\TeknikerPc\Desktop\Antigravity\kdys`
5. *"This directory does not appear to be a Git repository"* uyarısı çıkarsa hemen altındaki mavi **`create a repository`** linkine tıklayın:
   * Name: `kdys`
   * Git Ignore: `None` (bizim `.gitignore` dosyamız hazır!)
   * License: `None` (bizim `LICENSE` dosyamız hazır!)
   * **Create Repository** butonuna basın.
6. Sol altta **Summary** kutusuna `Ilk surum yuklendi` yazın ve **Commit to main** butonuna tıklayın.
7. Üst çubuktaki **Publish repository** butonuna basın:
   * İstiyorsanız *"Keep this code private"* kutucuğunu işaretleyin (özel depo) veya boş bırakın (herkese açık).
   * **Publish Repository** butonuna tıklayın.

Tebrikler! Birkaç saniye içinde tüm KDYS projeniz GitHub'a yüklenmiş olur.
*(`.gitignore` dosyamız sayesinde `node_modules`, geçici derleme dosyaları ve `.env` şifre dosyaları otomatik olarak hariç tutulur; şifreleriniz asla GitHub'a gitmez.)*

---

### Yöntem B — Komut Satırı (Git) ile Yükleme

1. **https://git-scm.com/download/win** adresinden **Git for Windows** indirip (tüm adımlarda Next diyerek) kurun.
2. `C:\Users\TeknikerPc\Desktop\Antigravity\kdys` klasörünün içine girin, adres çubuğuna `cmd` yazıp Enter'a basın.
3. Sırayla şu komutları çalıştırın (ilk iki satıra kendi adınızı ve GitHub e-postanızı yazın):

```bash
git config --global user.name "Adiniz Soyadiniz"
git config --global user.email "eposta@ornek.com"

git init
git add .
git commit -m "KDYS v2.0 ilk surum"
git branch -M main
git remote add origin https://github.com/KULLANICI_ADINIZ/kdys.git
git push -u origin main
```

Tarayıcı penceresi açılıp GitHub giriş onayı isteyecektir; onayladığınızda proje yüklenir.

---

## Adım 3: GitHub Üzerinden Tek Tıkla Android / Google TV `.APK` ve Windows `.EXE` İndirme

Bilgisayarınıza Android Studio kurmanıza hiç gerek yok! Projenin içine eklediğimiz `.github/workflows/build-clients.yml` dosyası sayesinde GitHub kurulum dosyalarınızı sizin yerinize otomatik derler:

1. GitHub'da `kdys` deponuzu açın.
2. Üst sekmelerden **Actions** sekmesine tıklayın.
3. Sol menüden **"KDYS Kurulum Dosyalarini Derle (Windows EXE & Android/Google TV APK)"** seçeneğine tıklayın.
4. Sağ taraftaki **Run workflow** butonuna, ardından açılan yeşil **Run workflow** butonuna basın.
5. Yaklaşık **3–5 dakika** içinde iki iş de yeşil tik (`✓`) ile tamamlanacaktır.
6. Tamamlanan işin adına tıklayın ve sayfanın en altındaki **Artifacts** bölümünden hazır kurulum dosyalarınızı indirin:
   * **`KDYS-Android-GoogleTV-APK`** → İçinden çıkan `KDYS-Android-GoogleTV.apk` dosyasını Android tablet veya Google TV cihazınıza kurabilirsiniz.
   * **`KDYS-Windows-Kurulum`** → İçinden çıkan `KDYS Ekran Setup 2.0.0.exe` dosyasını Windows bilgisayarlara kurabilirsiniz.

---

## Adım 4: İleride Projede Değişiklik Yapınca Güncelleme

* **GitHub Desktop ile:** Programı açtığınızda değişen dosyalar sol tarafta otomatik görünür. Alttaki kutuya kısa bir açıklama (ör. `Yeni ozellik eklendi`) yazıp **Commit to main**, ardından üstten **Push origin** butonuna basmanız yeterlidir.
* **Komut satırı ile:**
  ```bash
  git add .
  git commit -m "Guncelleme"
  git push
  ```
