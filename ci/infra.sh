#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# actionlint 1.7.12 predates the concurrency queue option.
actionlint -ignore 'unexpected key "queue" for "concurrency" section'
shellcheck -P deploy -x -S warning ci/*.sh api/tests/*.sh deploy/*.sh deploy/terraform/*.sh
python3 -B -m unittest discover -s ci -p 'test_*.py'
docker compose --env-file /dev/null config --quiet
(
    cd deploy
    export FITLIX_CODE_KEY=test POSTGRES_PASSWORD=test FITLIX_DB_PASSWORD=test FITLIX_MIGRATOR_PASSWORD=test
    export FITLIX_API_IMAGE=api:test FITLIX_WEB_IMAGE=web:test
    docker compose -p fitlix-production -f compose.yaml -f compose.app.yaml config --quiet
    docker compose -p fitlix-staging -f compose.yaml -f compose.app.yaml -f compose.staging.yaml config --quiet
    FITLIX_PROJECT=fitlix-production FITLIX_GATEWAYS=127.0.0.1 docker compose -p fitlix-caddy \
        -f caddy/compose.yaml -f caddy/compose.public.yaml -f caddy/compose.staging.yaml config --quiet
    image=$(awk '/^    image: caddy:/ {print $2}' caddy/compose.yaml)
    cat caddy/Caddyfile caddy/production.caddy | docker run --rm -i --network none \
        -e FITLIX_PROJECT=fitlix-production "$image" caddy validate --config - --adapter caddyfile
    cd ansible
    for playbook in *.yml; do
        ansible-playbook -i localhost, --syntax-check "$playbook"
    done
)
terraform -chdir=deploy/terraform fmt -check
