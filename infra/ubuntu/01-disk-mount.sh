#!/usr/bin/env bash
# ==============================================================================
# KDYS - 60 GB Medya Diski Formatlama ve Kalıcı Bağlama (fstab) Betiği
# ==============================================================================
set -euo pipefail

if [[ $EUID -ne 0 ]]; then
   echo "[HATA] Bu betik root (sudo) yetkileriyle çalıştırılmalıdır." 
   exit 1
fi

echo "=== 1. Mevcut Diskler Listeleniyor ==="
lsblk -o NAME,SIZE,TYPE,MOUNTPOINT,FSTYPE

# İkinci disk genellikle sdb'dir.
TARGET_DISK="/dev/sdb"

if [ ! -b "$TARGET_DISK" ]; then
    echo "[HATA] $TARGET_DISK diski bulunamadı! Lütfen lsblk çıktısını kontrol edin."
    exit 1
fi

echo ""
echo "[BİLGİ] Hedef disk: $TARGET_DISK (Medya Deposu)"
read -p "Bu disk ext4 formatında biçimlendirilecek ve /var/kdys/media altına bağlanacaktır. Devam edilsin mi? (e/h): " CONFIRM
if [[ "$CONFIRM" != "e" && "$CONFIRM" != "E" ]]; then
    echo "İşlem iptal edildi."
    exit 0
fi

# 1. Klasör oluşturma
MOUNT_POINT="/var/kdys/media"
echo "[+] Klasör oluşturuluyor: $MOUNT_POINT"
mkdir -p "$MOUNT_POINT"

# 2. Disk biçimlendirme (ext4)
echo "[+] $TARGET_DISK ext4 olarak biçimlendiriliyor..."
mkfs.ext4 -F -L "kdys_media" "$TARGET_DISK"

# 3. UUID tespiti
DISK_UUID=$(blkid -s UUID -o value "$TARGET_DISK")
echo "[+] Disk UUID: $DISK_UUID"

# 4. fstab yedekleme ve kalıcı bağlama ekleme
if grep -q "$DISK_UUID" /etc/fstab; then
    echo "[!] Bu UUID zaten /etc/fstab içerisinde kayıtlı."
else
    echo "[+] /etc/fstab yedekleniyor (/etc/fstab.bak)..."
    cp /etc/fstab /etc/fstab.bak
    echo "[+] /etc/fstab dosyasına ekleniyor..."
    echo "UUID=$DISK_UUID  $MOUNT_POINT  ext4  defaults,noatime  0  2" >> /etc/fstab
fi

# 5. Bağlantıyı test etme
echo "[+] Mount işlemi yapılıyor..."
mount -a

# 6. Yetkilendirme
chown -R 1000:1000 /var/kdys
chmod -R 775 /var/kdys

echo "=== [BAŞARILI] Medya Diski Başarıyla Bağlandı ==="
df -h "$MOUNT_POINT"
