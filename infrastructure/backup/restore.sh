#!/usr/bin/env sh
# Restores a backup made by backup.sh into the production example, replacing the current database
# and asset files. See docs/modules/backend/operations.md "Backup and restore". The restore options
# are the ones BackupRestoreTest verifies.
#
# Usage (from the repository root):  infrastructure/backup/restore.sh <backup-directory>
# COMPOSE overrides the compose command, as for backup.sh.
# The application is stopped during the restore. On start, Flyway validates the restored schema
# history and applies any newer migrations of the running version.
set -eu

DIR=${1:?usage: restore.sh <backup-directory>}
COMPOSE=${COMPOSE:-"docker compose --env-file infrastructure/.env.prod -f infrastructure/docker-compose.prod.example.yml"}

echo "Verifying $DIR"
(cd "$DIR" && sha256sum -c SHA256SUMS)

echo "Stopping the application"
$COMPOSE stop app

echo "Replacing the database"
$COMPOSE exec -T postgres sh -c \
  'dropdb --if-exists --username="$POSTGRES_USER" "$POSTGRES_DB" && createdb --username="$POSTGRES_USER" "$POSTGRES_DB"'
# The dump is streamed on stdin, so no file path is passed to the container.
$COMPOSE exec -T postgres sh -c \
  'pg_restore --no-owner --no-privileges --exit-on-error --single-transaction --username="$POSTGRES_USER" --dbname="$POSTGRES_DB"' \
  < "$DIR/database.dump"

if [ -f "$DIR/assets.tar" ]; then
  echo "Replacing the asset files"
  # The asset directory comes from the container's own STORAGE_FILESYSTEM_ROOT.
  $COMPOSE run --rm --no-deps -T --entrypoint sh app -c \
    'find "$STORAGE_FILESYSTEM_ROOT" -mindepth 1 -delete && tar -C "$STORAGE_FILESYSTEM_ROOT" -xf -' \
    < "$DIR/assets.tar"
fi

echo "Starting the application"
$COMPOSE start app
echo "Restore complete. Check: $COMPOSE ps app (healthy) and the application log."
