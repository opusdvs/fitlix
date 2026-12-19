#!/usr/bin/env bash
# Проверяем готовую пару на отдельном проекте с конфигурацией VPS.
set -euo pipefail
cd "$(dirname "$0")/.."
root=$PWD
project="fitlix-ci-$(openssl rand -hex 6)"
dir=$(mktemp -d)
cp deploy/{init-db.sql,init-env.sh,setup-db.*,compose*.yaml} deploy/caddy/Caddyfile "$dir"
cp deploy/caddy/compose.yaml "$dir/compose.caddy.yaml"
cp ci/compose.ci.yaml "$dir"
cat ci/localhost.caddy >> "$dir/Caddyfile"
cd "$dir"
mkdir -p static/current
bash init-env.sh "$project"
unset SMTP_HOST SMTP_PORT SMTP_USER SMTP_PASSWORD SMTP_FROM
export FITLIX_MAIL_MODE=capture FITLIX_PROJECT="$project" FITLIX_PROXY_PORT=''
stack=(docker compose --progress quiet -p "$project" -f compose.yaml -f compose.app.yaml -f compose.caddy.yaml -f compose.ci.yaml)
cleanup() {
    "${stack[@]}" down -v
    docker network rm "${project}_app" >/dev/null
    rm -rf -- "$dir"
}
docker network create "${project}_app" >/dev/null
trap cleanup EXIT
export FITLIX_GATEWAYS
FITLIX_GATEWAYS=$(docker network inspect -f '{{(index .IPAM.Config 0).Gateway}}' "${project}_app")
"${stack[@]}" up -d --wait --wait-timeout 90 postgres caddy mailpit
https=$("${stack[@]}" port caddy 443)
mail=$("${stack[@]}" port mailpit 8025)
[[ $https == 127.0.0.1:* && $mail == 127.0.0.1:* ]]
export FITLIX_ORIGIN="https://localhost:${https##*:}"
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
FITLIX_TEST_URL="$FITLIX_ORIGIN" FITLIX_MAIL_URL="http://$mail" FITLIX_TEST_LOCAL_TLS=1 pnpm --dir "$root/web" e2e
