#!/usr/bin/env bash
set -euo pipefail

# InsureCore PostgreSQL Backup Script
BACKUP_DIR="${BACKUP_DIR:-./backups}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_FILE="${BACKUP_DIR}/insurecore_${TIMESTAMP}.dump"

mkdir -p "${BACKUP_DIR}"

if [ -z "${DATABASE_URL:-}" ]; then
  echo "ERROR: DATABASE_URL must be set" >&2
  exit 1
fi

echo "Creating compressed custom-format backup at ${BACKUP_FILE}..."
pg_dump --format=custom --compress=9 --no-owner --no-privileges --dbname="${DATABASE_URL}" --file="${BACKUP_FILE}"

if [ -n "${BACKUP_ENCRYPTION_PASSPHRASE:-}" ]; then
  echo "Encrypting backup with OpenSSL AES-256-CBC..."
  openssl enc -aes-256-cbc -salt -pbkdf2 -in "${BACKUP_FILE}" -out "${BACKUP_FILE}.enc" -pass env:BACKUP_ENCRYPTION_PASSPHRASE
  rm -f "${BACKUP_FILE}"
  echo "Encrypted backup created: ${BACKUP_FILE}.enc"
else
  echo "Backup created: ${BACKUP_FILE}"
fi
