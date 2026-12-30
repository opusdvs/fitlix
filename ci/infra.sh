#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
case ${1:-all} in
  all) exec python3 ci/quality.py infra ;;
  caddy)
    cd deploy
    image=$(awk '/^    image: caddy:/ {print $2}' caddy/compose.yaml)
    cat caddy/Caddyfile caddy/production.caddy | docker run --rm -i --network none \
        -e FITLIX_PROJECT=fitlix-production "$image" caddy validate --config - --adapter caddyfile
    ;;
  compose)
    docker compose --env-file /dev/null config --quiet
    cd deploy
    export FITLIX_CODE_KEY=test POSTGRES_PASSWORD=test FITLIX_DB_PASSWORD=test FITLIX_MIGRATOR_PASSWORD=test
    export FITLIX_API_IMAGE=api:test FITLIX_WEB_IMAGE=web:test
    export FITLIX_PROJECT=fitlix-production FITLIX_GATEWAYS=127.0.0.1
    compose=(docker compose --env-file /dev/null)
    "${compose[@]}" -p fitlix-production -f compose.yaml -f compose.app.yaml config --quiet
    "${compose[@]}" -p fitlix-staging -f compose.yaml -f compose.app.yaml -f compose.staging.yaml config --quiet
    "${compose[@]}" -p fitlix-caddy -f caddy/compose.yaml -f caddy/compose.public.yaml -f caddy/compose.staging.yaml config --quiet
    "${compose[@]}" -p fitlix-ci -f compose.yaml -f compose.app.yaml -f caddy/compose.yaml -f ../ci/compose.ci.yaml config --quiet
    ;;
  *) exit 2 ;;
esac
