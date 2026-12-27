# Backups & restore drill (M6 — TODO P4-5)

What to back up, how, how often, and how to prove a restore works. The
whole story is three scripts in this directory plus a documented off-site
push — no credentials are committed anywhere (operator secrets are
**[HUMAN]**, see §6).

## 1. What is backed up (and why nothing else is)

`deploy/compose.yml` has exactly two stateful volumes:

| Volume | Contents | Backup artifact |
| --- | --- | --- |
| `postgres-data` | the database — all 19 tables (users, profiles, photos metadata, matches, conversations, safety records, audit log, …) | `db.dump` (`pg_dump -Fc`, custom format) |
| `photos-data` | member photo bytes (`photos/<userId>/<file>`) | `photos.tar.gz` |

Everything else is stateless and rebuildable from images: web (static
build), api (code + env), caddy (ACME material is regenerable). There is
no analytics store, no third-party data store, no search index
(`docs/dpia.md` §7 — the only processors are email/storage/hosting/push).
Back up the two volumes and you can rebuild the whole service.

The DB rows reference the photo files, so **both artifacts must be kept
together** — `backup.sh` writes them into one timestamped directory with
a manifest (row counts, sizes) and `CHECKSUMS.sha256`.

## 2. Scripts

All scripts fail loudly: `set -euo pipefail`, preflight checks, and the
dump/archive are **verified** (`pg_restore --list`, `tar -tzf`) before
the run is called OK. Any error exits non-zero with a clear message.

Run them **on the host that runs the compose project** (production
Postgres is internal-only by design — no published port).

### `backup.sh` — take a backup

```sh
deploy/backup/backup.sh
```

Writes `BACKUP_DIR/<UTC-timestamp>/` containing `db.dump`,
`photos.tar.gz`, `manifest.txt`, `CHECKSUMS.sha256`.

| Env var | Default | Notes |
| --- | --- | --- |
| `BACKUP_DIR` | `./backups` | destination root, one subdir per run |
| `POSTGRES_CONTAINER` | `bowerbird-postgres-1` | production compose project |
| `POSTGRES_USER` / `POSTGRES_DB` | `bowerbird` / `bowerbird` | |
| `PHOTOS_SOURCE` | `bowerbird_photos-data` | docker volume name **or** an absolute host directory |

### `restore.sh` — restore a backup directory

```sh
deploy/backup/restore.sh backups/<stamp> \
  --container bowerbird-postgres-1 --target-db bowerbird --photos /data/photos
```

`pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error`
into the target container/database, and/or extract the photos tarball.
It prints the target and asks for explicit confirmation on a TTY;
non-interactive runs require `--yes`. **Never point it at the live
database by accident** — the drill uses a throwaway `bowerbird_drill`.

### `restore-drill.sh` — prove the whole story locally

```sh
deploy/backup/restore-drill.sh --yes            # or type 'drill' on a TTY
```

Against the **dev** Postgres (`deploy/compose.dev.yml`), it:

1. seeds the dev database if empty (`db:seed`, idempotent),
2. runs `backup.sh` against it,
3. creates a throwaway database `bowerbird_drill`,
4. restores the backup into it (+ extracts photos to a temp dir),
5. verifies the restore three ways:
   - **row counts** match the source database (9 key tables),
   - **the app reads the restored data** — `verify-restore.js` queries
     every one of the 19 schema tables through the API's own drizzle
     client (`apps/api/src/scripts/verify-restore.ts`),
   - **photo bytes round-trip** — every file in the source volume is
     sha256-identical in the extracted directory,
6. drops the drill database and temp photos (backup dir kept unless
   `--purge-backup`).

Flags: `--yes` (non-interactive), `--purge-backup`, `--keep-photos`
(debugging), `--seed` (force re-seed). Env overrides: `DEV_CONTAINER`,
`DEV_USER`, `DEV_DB`, `DEV_PASSWORD`, `DEV_PORT`, `PHOTOS_SOURCE`,
`BACKUP_DIR`.

Safety guards: the drill refuses to run against the production container
(`bowerbird-postgres-1`), and the drill database name must not look
production-ish (same whole-word rule as the API's test-db guard).

> **Dev note:** the DB↔disk join ("every photos row has its file") is a
> production check — `verify-restore.js --photos-dir <restored photos>`
> does it. In dev the integration/e2e suites create photo rows whose
> files live outside the backup volume (e.g. `apps/e2e/test-output/`),
> so the drill verifies the byte round-trip instead. The first drill run
> in a fresh workspace was observed to fail loudly exactly when the
> scripts were mis-wired — that is the intended failure mode.

## 3. Scheduling (cron or systemd)

**cron** — daily 03:30 UTC + 7-day local retention (adjust paths to your
deploy directory; run as a user with docker access):

```cron
# /etc/cron.d/bowerbird-backup
30 3 * * *  root cd /opt/bowerbird && BACKUP_DIR=/var/backups/bowerbird ./deploy/backup/backup.sh >> /var/log/bowerbird-backup.log 2>&1
45 3 * * *  root find /var/backups/bowerbird -maxdepth 1 -mindepth 1 -type d -mtime +7 -exec rm -rf {} \;
```

**systemd** — equivalent timer (more robust logging, `Persistent=true`
catches up after downtime):

```ini
# /etc/systemd/system/bowerbird-backup.service
[Unit]
Description=Bowerbird backup (Postgres dump + photos volume)
After=docker.service
Requires=docker.service

[Service]
Type=oneshot
WorkingDirectory=/opt/bowerbird
Environment=BACKUP_DIR=/var/backups/bowerbird
ExecStart=/opt/bowerbird/deploy/backup/backup.sh

# /etc/systemd/system/bowerbird-backup.timer
[Unit]
Description=Daily Bowerbird backup

[Timer]
OnCalendar=*-*-* 03:30:00
Persistent=true

[Install]
WantedBy=timers.target
```

```sh
systemctl daemon-reload
systemctl enable --now bowerbird-backup.timer
```

## 4. Off-site copy (restic)

Local backups protect against disk failure; **off-site protects against
the whole VPS**. Push each backup directory with [restic](https://restic.net)
(encrypted by default). **The repository URL and password are operator
secrets — **[HUMAN]****; never commit them, and keep the password in a
separate secret store from the repository.

```sh
# one-time setup, on the backup host (secrets from the operator's store):
export RESTIC_REPOSITORY="s3:https://<eu-endpoint>/bowerbird-backups"
export RESTIC_PASSWORD="<from-secret-store>"
restic init

# after each backup (add as a second cron/systemd step):
restic backup /var/backups/bowerbird/<stamp>
restic forget --keep-daily 7 --keep-weekly 4 --keep-monthly 6 --prune
```

Any S3-compatible EU object storage works (e.g. Hetzner Object Storage —
same vendor family as the recommended hosts, EU region keeps the data
EU-only, consistent with `docs/dpia.md` §8). Backblaze B2, MinIO, or a
friend's encrypted disk all work too — restic supports them all.

## 5. RPO / RTO

| | Value | Notes |
| --- | --- | --- |
| **RPO** (max data loss) | one backup interval — **≤ 24h** with the daily schedule above | `pg_dump` is a hot backup (no lock, no downtime). Run hourly if the operator wants a tighter RPO; the drill measures seconds, so hourly is cheap at launch scale. |
| **RTO** (time to recover) | **minutes** | restore = `pg_restore` of the dump + photos extract + `docker compose up -d`. The drill performs backup → restore → verify in well under a minute at dev scale; production scale-up is dominated by dump size. |

Honest caveat: these are dev-scale measurements from the drill. Re-run
the drill (and time it) after the first real data lands, and record the
production numbers here — **[HUMAN]** once the VPS exists.

## 6. Operator secret setup — [HUMAN]

Nothing in this directory needs a secret to run locally. Before a
production launch the operator must:

- **[HUMAN]** choose off-site storage (S3-compatible EU bucket or
  equivalent) and create the restic repository + password (secret
  manager, not a file in the repo).
- **[HUMAN]** decide backup frequency (RPO) and local retention window,
  and install the cron/systemd unit from §3.
- **[HUMAN]** confirm the backup host can reach the storage endpoint and
  that the photos volume + postgres volume names match
  (`docker volume ls` on the server).
- **[HUMAN]** schedule a periodic real restore (the drill script is the
  tool; running it quarterly against production-shaped data is the
  honest practice — a backup never tested is a hope, not a backup).

## 7. What is never committed

- `backups/` is gitignored — no dumps, no photo archives, no manifests.
- No credentials in any script: everything is env-var driven with
  non-secret defaults; the restic password lives only in the operator's
  secret store.
- The drill database (`bowerbird_drill`) is dropped after every run and
  can never be a production name (guards in `restore-drill.sh`).