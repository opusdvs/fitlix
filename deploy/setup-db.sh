#!/usr/bin/env bash
# На VPS выполняем административный SQL внутри своего контейнера PostgreSQL.
set -euo pipefail
project=${1:?}
[[ $project =~ ^fitlix-[a-z0-9-]+$ ]]
grep -Fxq "COMPOSE_PROJECT_NAME=$project" .env
FITLIX_MIGRATOR_PASSWORD=$(sed -n 's/^FITLIX_MIGRATOR_PASSWORD=//p' .env)
[[ $FITLIX_MIGRATOR_PASSWORD =~ ^[0-9a-f]{64}$ ]]
export FITLIX_MIGRATOR_PASSWORD
docker compose -p "$project" -f compose.yaml exec -T -e FITLIX_MIGRATOR_PASSWORD \
    postgres psql -Xq -U postgres -d fitlix < setup-db.sql
