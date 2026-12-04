#!/usr/bin/env bash
set -euo pipefail

# InsureCore PostgreSQL Restore Drill Verification Script
DUMP_FILE="${1:-}"
TARGET_DB_URL="${RESTORE_TARGET_DATABASE_URL:-}"

if [ -z "${DUMP_FILE}" ] || [ -z "${TARGET_DB_URL}" ]; then
  echo "Usage: RESTORE_TARGET_DATABASE_URL=... $0 <backup_file.dump>" >&2
  exit 1
fi

echo "Restoring ${DUMP_FILE} into verification database..."
pg_restore --clean --if-exists --no-owner --no-privileges --dbname="${TARGET_DB_URL}" "${DUMP_FILE}"

echo "Verifying critical table counts..."
psql "${TARGET_DB_URL}" -c "
  SELECT 'users' AS table_name, COUNT(*) FROM users
  UNION ALL SELECT 'insurance_products', COUNT(*) FROM insurance_products
  UNION ALL SELECT 'policies', COUNT(*) FROM policies
  UNION ALL SELECT 'claims', COUNT(*) FROM claims
  UNION ALL SELECT 'settlements', COUNT(*) FROM settlements
  UNION ALL SELECT 'audit_logs', COUNT(*) FROM audit_logs;
"
echo "Restore drill completed successfully."
