#!/usr/bin/env bash
#
# Bowerbird restore drill (TODO P4-5) — proves the backup story end to end
# on a local machine, then throws the drill database away:
#
#   1. make sure the dev database has data (seeds if empty),
#   2. run backup.sh against the dev Postgres (dump + photos volume),
#   3. create a throwaway database `bowerbird_drill`,
#   4. restore.sh the backup into it (+ extract photos to a temp dir),
#   5. verify the restore:
#      a. every table's row count matches the source database,
#      b. the APP reads the restored database — through the API's own
#         drizzle client + schema (verify-restore.js),
#      c. the photo bytes round-trip: every file in the source volume/dir
#         is byte-identical (sha256) in the extracted directory.
#      (The DB↔disk join — "every photos row has a file" — is a
#       production check: verify-restore.js --photos-dir. In dev the
#       integration/e2e suites create photo rows whose files live outside
#       the backup volume, so the drill verifies the byte round-trip.)
#   6. drop the drill database and temp photos; the backup directory is
#      kept (or purged with --purge-backup).
#
# Any failure exits non-zero loudly, leaving the drill database, photos
# dir and backup dir in place for inspection (paths printed).
#
# Usage:
#   deploy/backup/restore-drill.sh [--yes] [--purge-backup] [--keep-photos] [--seed]
#
#   --yes           non-interactive (the drill only touches `bowerbird_drill`)
#   --purge-backup  delete the backup directory after a successful drill
#   --keep-photos   keep the extracted photos temp dir (debugging)
#   --seed          re-seed even if the dev database already has users
#
# Environment (dev defaults; override to drill another local Postgres):
#   DEV_CONTAINER=bowerbird-dev-postgres-1   (deploy/compose.dev.yml)
#   DEV_USER=bowerbird  DEV_DB=bowerbird  DEV_PASSWORD=bowerbird  DEV_PORT=5432
#   PHOTOS_SOURCE=bowerbird_photos-data      (volume name or host dir)
#   BACKUP_DIR=<repo>/backups
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

DEV_CONTAINER="${DEV_CONTAINER:-bowerbird-dev-postgres-1}"
DEV_USER="${DEV_USER:-bowerbird}"
DEV_DB="${DEV_DB:-bowerbird}"
DEV_PASSWORD="${DEV_PASSWORD:-bowerbird}"
DEV_PORT="${DEV_PORT:-5432}"
PHOTOS_SOURCE="${PHOTOS_SOURCE:-bowerbird_photos-data}"
BACKUP_DIR="${BACKUP_DIR:-$REPO_ROOT/backups}"

DRILL_DB="bowerbird_drill"
DRILL_PHOTOS_DIR=""
STAMP_DIR=""
PURGE_BACKUP=0
KEEP_PHOTOS=0
ASSUME_YES=0
FORCE_SEED=0

while [ $# -gt 0 ]; do
  case "$1" in
    --yes) ASSUME_YES=1; shift ;;
    --purge-backup) PURGE_BACKUP=1; shift ;;
    --keep-photos) KEEP_PHOTOS=1; shift ;;
    --seed) FORCE_SEED=1; shift ;;
    *) echo "[drill] ERROR: unknown argument: $1" >&2; exit 1 ;;
  esac
done

die() {
  echo "[drill] ERROR: $*" >&2
  echo "[drill] inspect: backup dir '$BACKUP_DIR', drill db '$DRILL_DB' on '$DEV_CONTAINER', photos '${DRILL_PHOTOS_DIR:-<not created>}'" >&2
  exit 1
}

psql_dev() {
  docker exec "$DEV_CONTAINER" psql --username="$DEV_USER" --dbname="${1:-$DEV_DB}" \
    --tuples-only --no-align --command="$2"
}

# --- safety guards ---------------------------------------------------------------
# The drill is for LOCAL development Postgres only. Refuse anything that
# smells like production (same whole-word rule as the API's test-db guard).
case "$DRILL_DB" in
  *prod*|*live*|*backup*) die "refusing: drill database name '$DRILL_DB' looks production-ish" ;;
esac
[ "$DEV_CONTAINER" != "bowerbird-postgres-1" ] ||
  die "refusing: '$DEV_CONTAINER' is the PRODUCTION compose project's container — the drill needs the dev Postgres (deploy/compose.dev.yml)"

if [ "$ASSUME_YES" -ne 1 ]; then
  if [ -t 0 ]; then
    printf "[drill] this will create/drop database '%s' on '%s' and take a backup into %s — type 'drill' to proceed: " \
      "$DRILL_DB" "$DEV_CONTAINER" "$BACKUP_DIR"
    read -r REPLY
    [ "$REPLY" = "drill" ] || { echo "[drill] aborted"; exit 1; }
  else
    die "stdin is not a TTY — pass --yes for non-interactive runs"
  fi
fi

# --- 0. preflight ------------------------------------------------------------------
command -v docker >/dev/null 2>&1 || die "docker is not on PATH"
docker info >/dev/null 2>&1 || die "cannot reach the Docker daemon"
docker inspect "$DEV_CONTAINER" >/dev/null 2>&1 ||
  die "dev postgres container '$DEV_CONTAINER' not found — start it with: docker compose -f deploy/compose.dev.yml up -d"
docker exec "$DEV_CONTAINER" pg_isready -U "$DEV_USER" -d "$DEV_DB" >/dev/null 2>&1 ||
  die "dev postgres '$DEV_CONTAINER' is not accepting connections"
echo "[drill] step 0/6: preflight OK (container '$DEV_CONTAINER', dev db '$DEV_DB')"

# --- 1. make sure there is data to back up -----------------------------------------
user_count="$(psql_dev "$DEV_DB" "SELECT count(*) FROM users")"
if [ "$FORCE_SEED" -eq 1 ] || [ "$user_count" = "0" ]; then
  echo "[drill] step 1/6: dev database has $user_count user(s) — seeding drill data"
  SEED_JS="$REPO_ROOT/apps/api/dist/scripts/seed.js"
  if [ ! -f "$SEED_JS" ]; then
    command -v pnpm >/dev/null 2>&1 || die "apps/api is not built and pnpm is not on PATH — run: pnpm --filter @bowerbird/api build"
    (cd "$REPO_ROOT" && pnpm --filter @bowerbird/api build) >/dev/null 2>&1 ||
      die "building @bowerbird/api failed (needed for the seed script)"
  fi
  DATABASE_URL="postgresql://$DEV_USER:$DEV_PASSWORD@localhost:$DEV_PORT/$DEV_DB" \
    node "$SEED_JS" --email drill-ops@bowerbird.test --age-confirmed --genesis 2 >/dev/null ||
    die "seeding the dev database failed"
  user_count="$(psql_dev "$DEV_DB" "SELECT count(*) FROM users")"
else
  echo "[drill] step 1/6: dev database has $user_count user(s) — using existing data"
fi

# --- 2. backup ----------------------------------------------------------------------
echo "[drill] step 2/6: running backup.sh"
BACKUP_DIR="$BACKUP_DIR" \
  POSTGRES_CONTAINER="$DEV_CONTAINER" \
  POSTGRES_USER="$DEV_USER" \
  POSTGRES_DB="$DEV_DB" \
  PHOTOS_SOURCE="$PHOTOS_SOURCE" \
  bash "$SCRIPT_DIR/backup.sh"
STAMP_DIR="$(ls -1t "$BACKUP_DIR" | head -1)"
[ -n "$STAMP_DIR" ] || die "backup.sh produced no backup directory"
echo "[drill] step 2/6: backup at $BACKUP_DIR/$STAMP_DIR"

# --- 3. throwaway drill database ------------------------------------------------------
echo "[drill] step 3/6: recreating throwaway database '$DRILL_DB'"
psql_dev "postgres" "DROP DATABASE IF EXISTS $DRILL_DB" >/dev/null || die "could not drop '$DRILL_DB'"
psql_dev "postgres" "CREATE DATABASE $DRILL_DB" >/dev/null || die "could not create '$DRILL_DB'"

# --- 4. restore -----------------------------------------------------------------------
DRILL_PHOTOS_DIR="$(mktemp -d "${TMPDIR:-/tmp}/bowerbird-drill-photos.XXXXXX")"
echo "[drill] step 4/6: restoring into '$DRILL_DB' (+ photos to $DRILL_PHOTOS_DIR)"
bash "$SCRIPT_DIR/restore.sh" "$BACKUP_DIR/$STAMP_DIR" \
  --container "$DEV_CONTAINER" \
  --target-db "$DRILL_DB" \
  --photos "$DRILL_PHOTOS_DIR" \
  --yes

# --- 5. verify the restore ----------------------------------------------------------
# 5a. row counts: source database vs restored drill database.
echo "[drill] step 5/6a: comparing row counts (source vs restored)"
for table in users profiles photos invites sessions matches reports blocks appeals; do
  src_n="$(psql_dev "$DEV_DB" "SELECT count(*) FROM $table")"
  dst_n="$(psql_dev "$DRILL_DB" "SELECT count(*) FROM $table")"
  if [ "$src_n" != "$dst_n" ]; then
    die "row count mismatch for $table: source=$src_n restored=$dst_n"
  fi
  echo "  $table: $dst_n rows (match)"
done

# 5b. the app's own data layer reads the restored database.
VERIFY_JS="$REPO_ROOT/apps/api/dist/scripts/verify-restore.js"
[ -f "$VERIFY_JS" ] || die "verify-restore.js not built — run: pnpm --filter @bowerbird/api build"
echo "[drill] step 5/6b: verifying the app reads the restored database"
node "$VERIFY_JS" \
  --database-url "postgresql://$DEV_USER:$DEV_PASSWORD@localhost:$DEV_PORT/$DRILL_DB"

# 5c. photo bytes round-trip: source vs extracted, sha256 per file.
echo "[drill] step 5/6c: verifying photo bytes round-trip (sha256)"
if [ -d "$PHOTOS_SOURCE" ]; then
  src_sum="$(cd "$PHOTOS_SOURCE" && find . -type f -exec sha256sum {} + | sort)"
else
  src_sum="$(docker run --rm --volume "$PHOTOS_SOURCE:/data:ro" alpine:3.20 \
    sh -c 'cd /data && find . -type f -exec sha256sum {} + | sort')"
fi
dst_sum="$(cd "$DRILL_PHOTOS_DIR" && find . -type f -exec sha256sum {} + | sort)"
if [ "$src_sum" != "$dst_sum" ]; then
  echo "--- source ---" >&2
  echo "$src_sum" >&2
  echo "--- restored ---" >&2
  echo "$dst_sum" >&2
  die "photo bytes differ between source '$PHOTOS_SOURCE' and extracted photos"
fi
src_files="$(echo "$src_sum" | grep -c . || true)"
echo "  $src_files file(s) byte-identical after round-trip"

# --- 6. clean up -------------------------------------------------------------------------
echo "[drill] step 6/6: cleaning up"
psql_dev "postgres" "DROP DATABASE IF EXISTS $DRILL_DB" >/dev/null || die "could not drop '$DRILL_DB'"
if [ "$KEEP_PHOTOS" -eq 1 ]; then
  echo "[drill] keeping extracted photos at $DRILL_PHOTOS_DIR (--keep-photos)"
else
  rm -rf "$DRILL_PHOTOS_DIR"
fi
if [ "$PURGE_BACKUP" -eq 1 ]; then
  rm -rf "$BACKUP_DIR/$STAMP_DIR"
  echo "[drill] backup '$BACKUP_DIR/$STAMP_DIR' purged (--purge-backup)"
else
  echo "[drill] backup kept at $BACKUP_DIR/$STAMP_DIR"
fi

echo ""
echo "[drill] ========================"
echo "[drill] PASS — backup → restore → app-read verified"
echo "[drill]   source db:  $DEV_DB on $DEV_CONTAINER"
echo "[drill]   drill db:   $DRILL_DB (dropped)"
echo "[drill]   backup:     $BACKUP_DIR/$STAMP_DIR"
echo "[drill] ========================"