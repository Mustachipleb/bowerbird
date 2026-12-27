#!/usr/bin/env bash
#
# Bowerbird backup — Postgres dump + photos volume tarball, in one
# timestamped directory. Fails loudly: any error exits non-zero with a
# clear message (set -euo pipefail + explicit checks).
#
# What is backed up (the only two stateful volumes in deploy/compose.yml):
#   - the Postgres database (pg_dump, custom format — restorable with
#     pg_restore/psql)
#   - the photos volume (tar.gz of the member photo bytes; the DB rows
#     reference these files, so both must be kept together)
#
# Everything else (web/api/caddy containers) is stateless and rebuildable
# from images; Caddy's ACME material is regenerable. There is nothing else
# to back up — no analytics, no third-party stores (docs/dpia.md §7).
#
# Usage (on the host running the compose project):
#   deploy/backup/backup.sh
#
# Configuration via environment (defaults shown):
#   BACKUP_DIR=./backups              # destination root; one subdir per run
#   POSTGRES_CONTAINER=bowerbird-postgres-1
#   POSTGRES_USER=bowerbird
#   POSTGRES_DB=bowerbird
#   PHOTOS_SOURCE=bowerbird_photos-data   # docker volume name, OR an
#                                         # absolute host directory path
#
# Off-site copy: this script writes LOCAL backups only. Push the resulting
# directory to off-site storage with restic — see deploy/backup/README.md
# (env placeholders; the operator's credentials are never committed).
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups}"
POSTGRES_CONTAINER="${POSTGRES_CONTAINER:-bowerbird-postgres-1}"
POSTGRES_USER="${POSTGRES_USER:-bowerbird}"
POSTGRES_DB="${POSTGRES_DB:-bowerbird}"
PHOTOS_SOURCE="${PHOTOS_SOURCE:-bowerbird_photos-data}"

die() {
  echo "[backup] ERROR: $*" >&2
  exit 1
}

# --- preflight ----------------------------------------------------------------
command -v docker >/dev/null 2>&1 || die "docker is not on PATH — run this on the Docker host"
docker info >/dev/null 2>&1 || die "cannot reach the Docker daemon (is Docker running?)"
docker inspect "$POSTGRES_CONTAINER" >/dev/null 2>&1 ||
  die "postgres container '$POSTGRES_CONTAINER' not found (check POSTGRES_CONTAINER)"
docker exec "$POSTGRES_CONTAINER" pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB" >/dev/null 2>&1 ||
  die "postgres in '$POSTGRES_CONTAINER' is not accepting connections"

STAMP="$(date -u +%Y-%m-%dT%H-%M-%SZ)"
DEST="$BACKUP_DIR/$STAMP"
mkdir -p "$DEST"
echo "[backup] writing to $DEST"

# --- Postgres dump ------------------------------------------------------------
# Custom format (-Fc): compressed, restorable per-table via pg_restore, and
# `pg_restore --list` verifies the dump below before we call it done.
echo "[backup] dumping database '$POSTGRES_DB' from '$POSTGRES_CONTAINER'"
docker exec "$POSTGRES_CONTAINER" pg_dump \
  --username="$POSTGRES_USER" \
  --dbname="$POSTGRES_DB" \
  --format=custom \
  --no-owner \
  >"$DEST/db.dump"
[ -s "$DEST/db.dump" ] || die "pg_dump produced an empty file"

# The dump must be readable, not just written — verify with pg_restore.
docker exec -i "$POSTGRES_CONTAINER" pg_restore --list </"$DEST/db.dump" >/dev/null ||
  die "pg_dump output failed verification (pg_restore --list) — backup directory kept for inspection"

# --- photos ---------------------------------------------------------------------
# Two source shapes: a docker volume (docker run + tar) or a host directory
# (tar directly). The volume root contains `photos/<userId>/<file>` — the
# same layout STORAGE_LOCAL_DIR sees, so restore is layout-neutral.
echo "[backup] archiving photos from '$PHOTOS_SOURCE'"
if [ -d "$PHOTOS_SOURCE" ]; then
  tar -czf "$DEST/photos.tar.gz" -C "$(dirname "$PHOTOS_SOURCE")" "$(basename "$PHOTOS_SOURCE")"
else
  docker run --rm \
    --volume "$PHOTOS_SOURCE:/data:ro" \
    --volume "$DEST:/backup" \
    alpine:3.20 \
    tar -czf /backup/photos.tar.gz -C /data .
fi
[ -s "$DEST/photos.tar.gz" ] || die "photos archive is empty"
tar -tzf "$DEST/photos.tar.gz" >/dev/null ||
  die "photos archive failed verification (tar -tzf) — backup directory kept for inspection"

# --- manifest -------------------------------------------------------------------
# Row counts make a backup auditable at a glance and give the drill a
# baseline to compare against. sha256sums detect truncation/corruption.
echo "[backup] writing manifest"
{
  echo "created=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "host=$(hostname 2>/dev/null || echo unknown)"
  echo "source-container=$POSTGRES_CONTAINER"
  echo "database=$POSTGRES_DB"
  echo "photos-source=$PHOTOS_SOURCE"
  for table in users photos matches reports; do
    count="$(docker exec "$POSTGRES_CONTAINER" psql \
      --username="$POSTGRES_USER" --dbname="$POSTGRES_DB" --tuples-only --no-align \
      --command="SELECT count(*) FROM $table" 2>/dev/null || echo "?")"
    echo "rows-$table=$count"
  done
  echo "dump-bytes=$(wc -c <"$DEST/db.dump")"
  echo "photos-bytes=$(wc -c <"$DEST/photos.tar.gz")"
} >"$DEST/manifest.txt"

if command -v sha256sum >/dev/null 2>&1; then
  (cd "$DEST" && sha256sum db.dump photos.tar.gz >CHECKSUMS.sha256)
elif command -v shasum >/dev/null 2>&1; then
  (cd "$DEST" && shasum -a 256 db.dump photos.tar.gz >CHECKSUMS.sha256)
fi

echo "[backup] OK — $DEST"
echo "[backup] contents:"
ls -la "$DEST"
echo "[backup] off-site: push this directory to restic storage (see README.md)"