#!/usr/bin/env bash
set -euo pipefail

cd /workspaces/SPNC

if [[ ! -f .env ]]; then
  umask 077
  pg_password="$(openssl rand -hex 24)"
  minio_password="$(openssl rand -hex 24)"
  signing_key="$(openssl rand -hex 48)"
  admin_password="$(openssl rand -hex 16)Aa1!"
  cat > .env <<EOF
POSTGRES_USER=spnc
POSTGRES_PASSWORD=${pg_password}
POSTGRES_DB=spnc
MINIO_ROOT_USER=spnc-minio
MINIO_ROOT_PASSWORD=${minio_password}
S3_BUCKET=spnc-snapshots
SECRET_KEY=${signing_key}
SPNC_BOOTSTRAP_ADMIN_PASSWORD=${admin_password}
API_PORT=8000
WEB_PORT=8080
MINIO_CONSOLE_PORT=9001
BACKUP_DIR=./backups
BACKUP_TIME_UTC=19:00
BACKUP_KEEP=2
EOF
fi

echo "Building the SPNC demo stack..."
docker compose up -d --build

echo "Preparing the judge runtime images..."
docker pull python:3.10-slim
docker pull gcc:12

ready=0
for _ in $(seq 1 90); do
  if curl --fail --silent http://127.0.0.1:8000/ready >/dev/null; then
    ready=1
    break
  fi
  sleep 2
done
if [[ "$ready" != 1 ]]; then
  docker compose ps
  docker compose logs --tail=80 api migrate
  exit 1
fi

admin_exists="$(docker compose exec -T api python -c 'from sqlalchemy import select; from app.db.session import SessionLocal; from app.models.user import RoleEnum, User; db=SessionLocal(); found=db.scalar(select(User.id).where(User.role == RoleEnum.ADMIN)); db.close(); print("yes" if found else "no")')"
if [[ "$admin_exists" == "no" ]]; then
  docker compose exec -T api python -m app.cli create-admin \
    --username demo_admin --email demo-admin@spnc.io --full-name "SPNC Demo Admin"
  umask 077
  grep '^SPNC_BOOTSTRAP_ADMIN_PASSWORD=' .env > "$HOME/.spnc-demo-admin-password"
  echo "The one-time admin password is in $HOME/.spnc-demo-admin-password."
  echo "Sign in as demo_admin and change the password when prompted."
else
  echo "An admin account already exists; the bootstrap step was skipped."
fi

echo "SPNC is ready. Use the forwarded private port labeled 'SPNC demo'."
docker compose ps
