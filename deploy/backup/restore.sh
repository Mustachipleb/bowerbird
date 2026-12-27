#!/usr/bin/env bash
#
# Bowerbird restore — recover a database and the photos from a backup
# directory produced by backup.sh. Fails loudly on any error.
#
# Usage:
#   deploy/backup/restore.sh <backup-dir> [options]
#
# Options:
#   --container <name>   Postgres container to restore into
#                        (default: $POSTGRES_CONTAINER or bowerbird-postgres-1)
#   --target-db <name>   database to restore into
#                        (default: $POSTGRES_DB or bowerbird)
#   --photos <dir>       also extract photos.tar.gz into this directory
#   --yes                non-interactive confirmation (required when stdin
#                        is not a TTY; see the safety note below)
#
# Safety: pg_restore --clean --if-exists DROPS the objects it recreates in
# the target database. The script prints the target and asks for explicit
# confirmation on a TTY; in non-interactive contexts --yes is required.
# For drills, restore into an obviously disposable database
# (restore-drill.sh uses `bowerbird_drill`), never the live one.
#
# Example (local drill shape — dev Postgres container, drill database):
#   deploy/backup/restore.sh backups/<stamp> \
#     --container bowerbird-dev-postgres-1 --target-db bowerbird_drill \
#     --photos /tmp/bowerbird-photos --yes
set -euo pipefail

BACKUP_DIR_ARG="${1:-}"
[ -n "$BACKUP_DIR_ARG" ] || {
  echo "[restore] usage: restore.sh <backup-dir> [--container <name>] [--target-db <name>] [--photos <dir>] [--yes]" >&2
  exit 1
}
shift || true

CONTAINER="${POSTGRES_CONTAINER:-bowerbird-postgres-1}"
TARGET_DB="${POSTGRES_DB:-bowerbird}"
PG_USER="${POSTGRES_USER:-bowerbird}"
PHOTOS_DIR=""
ASSUME_YES=0

while [ $# -gt 0 ]; do
  case "$1" in
    --container)
      [ -n "${2:-}" ] || { echo "[restore] ERROR: --container requires a value" >&2; exit 1; }
      CONTAINER="$2"
      shift 2
      ;;
    --target-db)
      [ -n "${2:-}" ] || { echo "[restore] ERROR: --target-db requires a value" >&2; exit 1; }
      TARGET_DB="$2"
      shift 2
      ;;
    --photos)
      [ -n "${2:-}" ] || { echo "[restore] ERROR: --photos requires a value" >&2; exit 1; }
      PHOTOS_DIR="$2"
      shift 2
      ;;
    --yes)
      ASSUME_YES=1
      shift
      ;;
    *)
      echo "[restore] ERROR: unknown argument: $1" >&2
      exit 1
      ;;
  esac
done

die() {
  echo "[restore] ERROR: $*" >&2
  exit 1
}

# --- preflight ----------------------------------------------------------------
BACKUP_DIR="$BACKUP_DIR_ARG"
[ -d "$BACKUP_DIR" ] || die "backup directory not found: $BACKUP_DIR"
[ -s "$BACKUP_DIR/db.dump" ] || die "missing/empty db.dump in $BACKUP_DIR"
[ -f "$BACKUP_DIR/manifest.txt" ] || die "missing manifest.txt in $BACKUP_DIR (not a backup directory?)"
[ -s "$BACKUP_DIR/photos.tar.gz" ] || die "missing/empty photos.tar.gz in $BACKUP_DIR"

command -v docker >/dev/null 2>&1 || die "docker is not on PATH — run this on the Docker host"
docker inspect "$CONTAINER" >/dev/null 2>&1 ||
  die "postgres container '$CONTAINER' not found (check --container)"

echo "[restore] ABOUT TO RESTORE INTO CONTAINER '$CONTAINER', DATABASE '$TARGET_DB'"
echo "[restore]   dump:   $BACKUP_DIR/db.dump"
echo "[restore]   photos: ${PHOTOS_DIR:-<skipped>}"
if [ "$ASSUME_YES" -eq 1 ]; then
  echo "[restore] --yes given — proceeding non-interactively"
else
  if [ -t 0 ]; then
    printf "[restore] type 'restore' to proceed: "
    read -r REPLY
    [ "$REPLY" = "restore" ] || die "aborted (no confirmation)"
  else
    die "stdin is not a TTY — pass --yes to confirm non-interactively"
  fi
fi

# --- database -------------------------------------------------------------------
# Verify the dump first, then restore. --clean --if-exists makes the
# restore idempotent on a database that already has the schema; --no-owner
# --no-privileges keeps the restored objects owned by the connecting role.
docker exec -i "$CONTAINER" pg_restore --list </"$BACKUP_DIR/db.dump" >/dev/null ||
  die "db.dump failed verification (pg_restore --list)"

echo "[restore] restoring database '$TARGET_DB'"
docker exec -i "$CONTAINER" pg_restore \
  --username="$PG_USER" \
  --dbname="$TARGET_DB" \
  --clean --if-exists \
  --no-owner --no-privileges \
  --exit-on-error \
  </"$BACKUP_DIR/db.dump" ||
  die "pg_restore failed — database '$TARGET_DB' may be partially restored; inspect it before retrying"

# --- photos -----------------------------------------------------------------------
if [ -n "$PHOTOS_DIR" ]; then
  echo "[restore] extracting photos into $PHOTOS_DIR"
  mkdir -p "$PHOTOS_DIR"
  tar -xzf "$BACKUP_DIR/photos.tar.gz" -C "$PHOTOS_DIR" ||
    die "failed to extract photos.tar.gz"
  file_count="$(find "$PHOTOS_DIR" -type f | wc -l | tr -d ' ')"
  echo "[restore] photos extracted: $file_count file(s)"
fi

echo "[restore] OK — restore complete (container '$CONTAINER', database '$TARGET_DB')"