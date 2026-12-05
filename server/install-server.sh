#!/bin/bash
# KDYS Sunucu Kurulum Betiği (Ubuntu / Debian / Pardus)
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

echo "=================================================="
echo "  KDYS Sunucu Kurulumu (Docker)"
echo "=================================================="

if ! command -v docker >/dev/null 2>&1; then
    echo "Docker kurulu değil. Önce Docker Engine kurun: https://docs.docker.com/engine/install/"
    exit 1
fi

echo "[1/3] Veri klasörleri hazırlanıyor (/var/kdys)..."
sudo mkdir -p /var/kdys/db/postgres /var/kdys/media/uploads /var/kdys/media/logos /var/kdys/logs
sudo chmod -R 775 /var/kdys

if [ ! -f "$ROOT_DIR/infra/.env" ]; then
    echo "[2/3] .env dosyası .env.example şablonundan oluşturuluyor..."
    cp "$ROOT_DIR/.env.example" "$ROOT_DIR/infra/.env"
    echo "Not: Üretim ortamında infra/.env içindeki parolaları değiştirmeniz önerilir."
else
    echo "[2/3] Mevcut infra/.env kullanılıyor."
fi

echo "[3/3] Konteynerler derleniyor ve başlatılıyor..."
cd "$ROOT_DIR/infra"
sudo docker compose up -d --build

SERVER_IP=$(hostname -I | awk '{print $1}')
echo ""
echo "Kurulum tamamlandı."
echo "Yönetim Paneli : http://${SERVER_IP}/admin/"
echo "Yayın Ekranı   : http://${SERVER_IP}/player/"
echo "Varsayılan Hesap: admin / KdysAdmin2026!"
