#!/usr/bin/env sh
# Backs up the production example (docker-compose.prod.example.yml): the PostgreSQL database and,
# with filesystem storage, the asset files. See docs/modules/backend/operations.md "Backup and
# restore". The dump options are the ones BackupRestoreTest verifies.
#
# Usage (from the repository root):  infrastructure/backup/backup.sh [output-directory]
# Writes <output-directory>/<UTC timestamp>/{database.dump,assets.tar,SHA256SUMS}.
# COMPOSE overrides the compose command, for example for another project or env file.
# No credentials are read or written here: pg_dump runs inside the postgres container as its
# POSTGRES_USER, over the local socket.
set -eu

COMPOSE=${COMPOSE:-"docker compose --env-file infrastructure/.env.prod -f infrastructure/docker-compose.prod.example.yml"}
OUT=${1:-backups}
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
DIR="$OUT/$STAMP"
mkdir -p "$DIR"

echo "Backing up the database to $DIR/database.dump"
# One consistent snapshot (pg_dump runs in a single transaction); the app keeps running.
$COMPOSE exec -T postgres sh -c \
  'pg_dump --format=custom --no-owner --no-privileges --username="$POSTGRES_USER" --dbname="$POSTGRES_DB"' \
  > "$DIR/database.dump"

if [ "$($COMPOSE exec -T app sh -c 'printf %s "${STORAGE_TYPE:-filesystem}"')" = "filesystem" ]; then
  # After the database: a file uploaded in between has no row and is removed by the orphan sweep.
  echo "Backing up the asset files to $DIR/assets.tar"
  $COMPOSE exec -T app sh -c 'tar -C "$STORAGE_FILESYSTEM_ROOT" -cf - .' > "$DIR/assets.tar"
  FILES="database.dump assets.tar"
else
  echo "STORAGE_TYPE is not filesystem: back up the bucket with the provider (versioning or replication)."
  FILES="database.dump"
fi

(cd "$DIR" && sha256sum $FILES > SHA256SUMS)
echo "Backup complete: $DIR"
