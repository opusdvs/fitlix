#!/usr/bin/env bash
# Устанавливается на VPS. Все входные файлы доступны только root.
set -euo pipefail
[[ $# == 0 && $EUID == 0 ]]
exec </dev/null
cd /opt/fitlix/staging
exec 9>/run/lock/fitlix-staging.lock
flock -w 120 9
grep -Fxq 'COMPOSE_PROJECT_NAME=fitlix-staging' .env
stack=(docker compose --progress plain -p fitlix-staging --env-file .env --env-file images.env
       -f compose.yaml -f compose.app.yaml -f compose.staging.yaml)
"${stack[@]}" config --quiet
"${stack[@]}" up -d --wait --wait-timeout 120 --pull never postgres
bash setup-db.sh fitlix-staging
"${stack[@]}" run --rm --no-deps --pull never -T migrate up
"${stack[@]}" up -d --wait --wait-timeout 120 --pull never

# Caddy монтирует родительский каталог. Сменить ссылку можно без перезапуска.
image=$(docker inspect -f '{{.Image}}' "$("${stack[@]}" ps -q web)")
[[ $image =~ ^sha256:[a-f0-9]{64}$ ]]
version=${image#sha256:}
if [[ $(readlink static/current || true) != "$version" || ! -d static/current ]]; then
    tmp=$(mktemp -d static/.build.XXXXXXXX)
    trap 'rm -rf -- "$tmp"' EXIT
    if [[ ! -d static/$version ]]; then
        mkdir "$tmp/assets"
        "${stack[@]}" cp web:/app/.next/static/. "$tmp/assets/"
        mv "$tmp/assets" "static/$version"
    fi
    ln -s "$version" "$tmp/current"
    mv -Tf "$tmp/current" static/current
    echo 'Статика staging обновлена.'
fi
