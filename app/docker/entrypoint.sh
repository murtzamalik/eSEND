#!/bin/bash
set -euo pipefail

export PGDATA="${PGDATA:-/var/lib/postgresql/data/pgdata}"
DB_USER="${POSTGRES_USER:-esend}"
DB_PASS="${POSTGRES_PASSWORD:-esend}"
DB_NAME="${POSTGRES_DB:-esend}"
PG_BIN=$(ls -d /usr/lib/postgresql/*/bin | head -1)

mkdir -p /run/postgresql "$PGDATA"
chown -R postgres:postgres /run/postgresql /var/lib/postgresql

if [ ! -s "$PGDATA/PG_VERSION" ]; then
  echo "[esend] Initialising PostgreSQL..."
  gosu postgres "$PG_BIN/initdb" -D "$PGDATA" --auth-local=trust --auth-host=md5
  {
    echo "host all all 127.0.0.1/32 md5"
    echo "host all all ::1/128 md5"
  } >> "$PGDATA/pg_hba.conf"
fi

echo "[esend] Starting PostgreSQL..."
gosu postgres "$PG_BIN/pg_ctl" -D "$PGDATA" -o "-c listen_addresses=127.0.0.1 -p 5432" -w start

for i in $(seq 1 60); do
  if gosu postgres "$PG_BIN/pg_isready" -h 127.0.0.1 -p 5432 >/dev/null 2>&1; then
    break
  fi
  sleep 0.5
done

echo "[esend] Ensuring database role..."
gosu postgres "$PG_BIN/psql" -v ON_ERROR_STOP=1 <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${DB_USER}') THEN
    CREATE ROLE ${DB_USER} LOGIN PASSWORD '${DB_PASS}';
  ELSE
    ALTER ROLE ${DB_USER} WITH LOGIN PASSWORD '${DB_PASS}';
  END IF;
END
\$\$;
SQL

DB_EXISTS=$(gosu postgres "$PG_BIN/psql" -tAc "SELECT 1 FROM pg_database WHERE datname='${DB_NAME}'" | tr -d '[:space:]')
if [ "$DB_EXISTS" != "1" ]; then
  gosu postgres "$PG_BIN/psql" -v ON_ERROR_STOP=1 -c "CREATE DATABASE ${DB_NAME} OWNER ${DB_USER};"
fi
gosu postgres "$PG_BIN/psql" -v ON_ERROR_STOP=1 -c "GRANT ALL PRIVILEGES ON DATABASE ${DB_NAME} TO ${DB_USER};"

export DATABASE_URL="postgresql://${DB_USER}:${DB_PASS}@127.0.0.1:5432/${DB_NAME}?schema=public"

echo "[esend] Applying Prisma schema..."
cd /app
npx prisma db push --skip-generate --accept-data-loss

# Demo seed is opt-in: it creates accounts with a known shared password.
if [ "${SEED_ON_START:-false}" = "true" ]; then
  COUNT=$(gosu postgres "$PG_BIN/psql" -d "$DB_NAME" -tAc 'SELECT COUNT(*) FROM "User";' 2>/dev/null || echo 0)
  COUNT=$(echo "$COUNT" | tr -d '[:space:]')
  if [ "$COUNT" = "0" ] || [ -z "$COUNT" ]; then
    echo "[esend] Seeding demo data..."
    ./node_modules/.bin/tsx prisma/seed.ts
  else
    echo "[esend] Seed skipped (${COUNT} users exist)"
  fi
fi

mkdir -p /app/storage
chown -R node:node /app/storage || true

echo "[esend] Starting Next.js on :${PORT:-3000}"
# standalone server may need to run as root to keep postgres child alive; run as node if possible
if [ "$(id -u)" = "0" ]; then
  exec gosu node node server.js
else
  exec node server.js
fi
