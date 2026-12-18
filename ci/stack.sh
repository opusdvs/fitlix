#!/usr/bin/env bash
# Проверяем готовую пару на отдельном проекте с конфигурацией VPS.
set -euo pipefail
cd "$(dirname "$0")/.."
root=$PWD
project="fitlix-ci-$(openssl rand -hex 6)"
dir=$(mktemp -d)
cp deploy/{init-db.sql,init-env.sh,setup-db.*,compose*.yaml} deploy/caddy/Caddyfile "$dir"
cp deploy/caddy/compose.yaml "$dir/compose.caddy.yaml"
cd "$dir"
mkdir -p static/current
bash init-env.sh "$project"
export FITLIX_PROJECT="$project" FITLIX_PROXY_PORT=''
stack=(docker compose --progress quiet -p "$project" -f compose.yaml -f compose.app.yaml -f compose.caddy.yaml)
cleanup() {
    "${stack[@]}" down -v
    docker network rm "${project}_app" >/dev/null
    rm -rf -- "$dir"
}
docker network create "${project}_app" >/dev/null
trap cleanup EXIT
export FITLIX_GATEWAYS
FITLIX_GATEWAYS=$(docker network inspect -f '{{(index .IPAM.Config 0).Gateway}}' "${project}_app")
"${stack[@]}" up -d --wait --wait-timeout 90 postgres
bash setup-db.sh "$project"
"${stack[@]}" run --rm --no-deps -T migrate up
"${stack[@]}" up -d --wait --wait-timeout 120
"${stack[@]}" cp web:/app/.next/static/. ./static/current/
addr=$("${stack[@]}" port caddy 80)
[[ $addr == 127.0.0.1:* ]]
get() {
    curl -fsS --noproxy '*' -H 'Host: production.localhost' "http://$addr$1"
}
get / > index.html
asset=$(grep -oE '/_next/static/[^" ?]+\.css' index.html | sed -n '1p')
[[ $asset =~ ^/_next/static/[a-zA-Z0-9._/-]+\.css$ && $asset != *..* ]]
get "$asset" | cmp - "static/current/${asset#/_next/static/}"
[[ $(get /api/v1/health) == '{"status":"ok"}' ]]
FITLIX_TEST_URL="http://production.localhost:${addr##*:}" pnpm --dir "$root/web" e2e
