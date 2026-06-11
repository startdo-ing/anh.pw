# Backup — anh.pw

## Postgres

Daily dump to a local backup directory:

```bash
pg_dump "$DATABASE_URL" -Fc -f "/var/backups/anh-pw/$(date +%Y%m%d).dump"
```

Restore:

```bash
pg_restore -d anh_pw --clean --if-exists /var/backups/anh-pw/20260101.dump
```

## Media uploads

Uploads live at `UPLOADS_DIR` (default `./data/uploads`, production `/srv/startdoing/anh-pw/uploads`).

```bash
rsync -a /srv/startdoing/anh-pw/uploads/ /var/backups/anh-pw/uploads/
```

## Smoke test checklist

- [ ] `curl -s https://anh.pw/health` returns `ok`
- [ ] Keycloak login → `/dash` loads
- [ ] Create post → publish → visible at `/daily/[slug]`
- [ ] Image upload → `/media/:id` serves file
- [ ] Draft returns 404 on public routes
- [ ] Canvas pan/zoom on `/`
- [ ] `Ctrl+K` search finds content
- [ ] `systemctl status startdoing.anh-pw` is active
