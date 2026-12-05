#!/usr/bin/env bash
# ==============================================================================
# KDYS - Günlük Otomatik Veritabanı ve Yapılandırma Yedekleme Betiği
# Cron ile her gece 02:30'da çalıştırılması önerilir:
# 30 2 * * * /opt/kdys/scripts/backup.sh >> /var/kdys/logs/backup.log 2>&1
# ==============================================================================
set -euo pipefail

BACKUP_DIR="/var/kdys/backups/daily"
DATE_TAG=$(date +"%Y%m%d_%H%M%S")
RETENTION_DAYS=14

mkdir -p "$BACKUP_DIR"

echo "[$(date)] Yedekleme işlemi başlatıldı..."

# 1. PostgreSQL Veritabanı Yedeği (Docker container üzerinden)
CONTAINER_NAME="kdys-postgres"
if docker ps --format '{{.Names}}' | grep -q "^${CONTAINER_NAME}$"; then
    echo "[+] PostgreSQL veritabanı yedeği alınıyor..."
    docker exec "$CONTAINER_NAME" pg_dumpall -U kdys_user | gzip > "${BACKUP_DIR}/kdys_db_${DATE_TAG}.sql.gz"
    echo "[+] Veritabanı yedeği tamamlandı: kdys_db_${DATE_TAG}.sql.gz"
else
    echo "[!] Uyarı: $CONTAINER_NAME konteyneri çalışmıyor, veritabanı yedeği atlandı."
fi

# 2. Sistem Yapılandırma ve Konferans Şablonları Yedeği
echo "[+] Yapılandırma ve şablonlar yedekleniyor..."
tar -czf "${BACKUP_DIR}/kdys_config_${DATE_TAG}.tar.gz" -C /opt/kdys app/docker-compose.yml app/.env 2>/dev/null || true

# 3. Eski Yedekleri Temizleme (14 günden eski dosyalar)
echo "[+] $RETENTION_DAYS günden eski yedekler temizleniyor..."
find "$BACKUP_DIR" -type f -name "kdys_*" -mtime +"$RETENTION_DAYS" -exec rm -f {} \;

echo "[$(date)] Yedekleme başarıyla tamamlandı. Mevcut yedekler:"
ls -lh "$BACKUP_DIR"
