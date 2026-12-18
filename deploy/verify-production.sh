#!/usr/bin/env bash
# Собрать образы на work и проверить их на VPS без выпуска в production.
set -euo pipefail
cd "$(dirname "$0")"

source ./work-ssh.sh

project="fitlix-smoke-$(openssl rand -hex 6)"
dir="/opt/fitlix/$project"
web="$project-web:test"
api="$project-api:test"
echo "Проверка $project"
trap 'docker image rm "$web" "$api" >/dev/null 2>&1 || true' EXIT
docker build --platform linux/amd64 -t "$web" ../web
docker build --platform linux/amd64 -t "$api" ../api

cleanup() {
  docker image rm "$web" "$api" >/dev/null || echo "Проверьте локальные образы $project" >&2
  "${remote[@]}" "sudo -n bash -s -- $project" <<'CLEANUP'
set -euo pipefail
project=$1
[[ $project =~ ^fitlix-smoke-[0-9a-f]{12}$ ]]
if [[ -n $(docker ps -aq --filter "label=com.docker.compose.project=$project") ]]; then
    echo "Остались контейнеры $project. Сохранена конфигурация для очистки." >&2
    exit 1
fi
for image in "$project-web:test" "$project-api:test"; do
    if docker image inspect "$image" >/dev/null 2>&1; then
        docker image rm "$image" >/dev/null
    fi
done
rm -r -- "/opt/fitlix/$project"
CLEANUP
}

"${remote[@]}" "sudo -n mkdir -m 0700 $dir"
trap cleanup EXIT
tar -cf - init-env.sh smoke.sh setup-db.sh setup-db.sql init-db.sql compose.yaml compose.app.yaml \
    caddy/compose.yaml caddy/Caddyfile | "${remote[@]}" "sudo -n tar -xf - -C $dir"
docker image save "$web" "$api" | gzip -1 | "${remote[@]}" 'sudo -n docker image load'
"${remote[@]}" "sudo -n bash $dir/smoke.sh $project"
