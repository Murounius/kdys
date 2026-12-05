#!/usr/bin/env bash
# ==============================================================================
# KDYS Ubuntu 24.04 LTS Sunucu Hazırlık & Docker Kurulum Betiği
# ==============================================================================
set -euo pipefail

if [[ $EUID -ne 0 ]]; then
   echo "[HATA] Bu betik sudo ile çalıştırılmalıdır." 
   exit 1
fi

echo "=== 1. Saat Dilimi ve Sistem Güncellemesi ==="
timedatectl set-timezone Europe/Istanbul
apt-get update && apt-get upgrade -y

echo "=== 2. Temel Araçların Kurulumu ==="
apt-get install -y \
    ca-certificates \
    curl \
    gnupg \
    lsb-release \
    git \
    htop \
    ufw \
    fail2ban \
    jq \
    rsync \
    tar

echo "=== 3. Resmi Docker & Docker Compose Kurulumu ==="
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc

echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
  tee /etc/apt/sources.list.d/docker.list > /dev/null

apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

# Docker servisini başlatma ve açılışta etkinleştirme
systemctl enable --now docker

# Giriş yapan kullanıcıyı (SUDO_USER) docker grubuna ekleme
if [ -n "${SUDO_USER:-}" ]; then
    usermod -aG docker "$SUDO_USER"
    echo "[+] '$SUDO_USER' kullanıcısı docker grubuna eklendi."
fi

echo "=== 4. KDYS Dizin Hiyerarşisi Oluşturuluyor ==="
mkdir -p /var/kdys/media/uploads
mkdir -p /var/kdys/media/conference
mkdir -p /var/kdys/media/announcements
mkdir -p /var/kdys/media/menus
mkdir -p /var/kdys/db/postgres
mkdir -p /var/kdys/backups/daily
mkdir -p /var/kdys/logs
mkdir -p /opt/kdys/app
mkdir -p /opt/kdys/scripts

# İzinleri ayarla
chown -R 1000:1000 /var/kdys
chmod -R 775 /var/kdys

echo "=== 5. Güvenlik Duvarı (UFW) Yapılandırması ==="
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp comment 'SSH Port'
ufw allow 80/tcp comment 'KDYS Web & Player'
ufw allow 443/tcp comment 'KDYS SSL'
# Gerekirse kurum içi yönetim için kısıtlama uygulanabilir
ufw --force enable

echo "=== 6. Fail2Ban Servisi Başlatılıyor ==="
systemctl enable --now fail2ban

echo "=========================================================="
echo " [BAŞARILI] KDYS Sunucu Altyapı Hazırlığı Tamamlandı!    "
echo " Docker Sürümü: $(docker --version)"
echo " Compose Sürümü: $(docker compose version)"
echo " Saat Dilimi   : $(timedatectl | grep 'Time zone')"
echo "=========================================================="
