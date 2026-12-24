#!/usr/bin/env bash
# Выполняется на VPS из временного каталога, созданного verify-production.sh.
set -euo pipefail
trap 'echo "Ошибка проверки в smoke.sh, строка $LINENO" >&2' ERR
project=${1:?}
[[ $project =~ ^fitlix-smoke-[0-9a-f]{12}$ ]]
cd "/opt/fitlix/$project"

# Конфигурация из рабочей копии. Никаких секретов постоянных проектов.
cp caddy/compose.yaml compose.caddy.yaml
cp caddy/Caddyfile .
mkdir -p static/current
bash init-env.sh "$project"
unset SMTP_HOST SMTP_PORT SMTP_USER SMTP_PASSWORD SMTP_FROM
export FITLIX_MAIL_MODE=capture FITLIX_PROJECT="$project" FITLIX_PROXY_PORT=''
export FITLIX_WEB_IMAGE="$project-web:test" FITLIX_API_IMAGE="$project-api:test"
stack=(docker compose -p "$project" -f compose.yaml -f compose.app.yaml -f compose.caddy.yaml)

production_state() {
  docker inspect --format '{{.Id}} {{.State.StartedAt}} {{.State.Health.Status}}' fitlix-production-postgres-1 fitlix-caddy-caddy-1
  sha256sum ../production/.env
}

cleanup() {
  "${stack[@]}" down --volumes --timeout 10
  docker network rm "${project}_app" >/dev/null
}

before=$(production_state)
[[ $(grep -c ' healthy$' <<<"$before") == 2 ]]
docker network create "${project}_app" >/dev/null
trap cleanup EXIT
export FITLIX_GATEWAYS
FITLIX_GATEWAYS=$(docker network inspect -f '{{(index .IPAM.Config 0).Gateway}}' "${project}_app")
"${stack[@]}" config --quiet
"${stack[@]}" up -d --wait --wait-timeout 120 postgres
bash setup-db.sh "$project"
"${stack[@]}" run --rm --no-deps -T migrate up
"${stack[@]}" run --rm --no-deps -T migrate status > migrations.status
grep -q '^applied 00001_' migrations.status
if grep -v '^applied ' migrations.status; then
  echo 'Не все миграции применены.' >&2
  exit 1
fi
"${stack[@]}" up -d --wait --wait-timeout 120
"${stack[@]}" cp web:/app/.next/static/. ./static/current/
address=$("${stack[@]}" port caddy 80)
[[ $address == 127.0.0.1:* ]]
request() {
  curl -sS --max-time 10 -H 'Host: production.localhost' "http://$address$1" -o response -w '%{http_code}'
}

for service in postgres api web; do
  id=$("${stack[@]}" ps -q "$service")
  [[ $(docker inspect -f '{{len .HostConfig.PortBindings}}' "$id") == 0 ]]
done
for id in $("${stack[@]}" ps -q); do
  networks=$(docker inspect -f '{{range $name, $_ := .NetworkSettings.Networks}}{{$name}} {{end}}' "$id")
  for name in $networks; do
    [[ $name == "${project}_app" || $name == "${project}_database" ]]
  done
done
production_ip=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' fitlix-production-postgres-1)
[[ -n $production_ip ]]
"${stack[@]}" exec -T web node -e '
  const socket = require("node:net").connect(5432, process.argv[1]);
  socket.on("connect", () => process.exit(1));
  socket.setTimeout(3000, () => socket.destroy());
  socket.on("error", () => socket.destroy());
' "$production_ip"
echo 'Сети изолированы, порты приложений и БД не опубликованы.'

check_page() {
  [[ $(request "$1") == 200 ]]
  if grep -q 'Окружение разработки' response; then
    echo "В production на $1 отображается метка разработки." >&2
    exit 1
  fi
}

check_page /
grep -q '<h1>Дневник тренировок</h1>' response
grep -q 'href="/login"' response
asset=$(grep -oE '/_next/static/[^" ?]+\.css' response | sed -n '1p')
[[ $asset =~ ^/_next/static/[a-zA-Z0-9._/-]+\.css$ && $asset != *..* ]]
check_page /status
grep -q '<h1>Все сервисы доступны</h1>' response
grep -q 'Проверено на сервере' response
[[ $(request "$asset") == 200 ]]
cmp response "static/current/${asset#/_next/static/}"
[[ $(request /api/v1/health) == 200 && $(<response) == '{"status":"ok"}' ]]
echo 'SSR, статика и API через Caddy работают.'

sql() {
  "${stack[@]}" exec -T postgres psql -v ON_ERROR_STOP=1 -At -U postgres -d fitlix -c "$1"
}
sql "CREATE TABLE smoke (id integer); INSERT INTO smoke VALUES (42);"
"${stack[@]}" stop postgres
[[ $(request /api/v1/health) == 503 && $(<response) == '{"status":"unavailable"}' ]]
"${stack[@]}" up -d --force-recreate --wait --wait-timeout 90 postgres
[[ $(sql 'SELECT id FROM smoke') == 42 ]]
[[ $(request /api/v1/health) == 200 && $(<response) == '{"status":"ok"}' ]]
echo 'При остановке БД API вернул 503, после пересоздания контейнера данные сохранились и API вернул 200.'

cleanup
trap - EXIT
[[ -z $(docker ps -aq --filter "label=com.docker.compose.project=$project") ]]
[[ -z $(docker volume ls -q --filter "label=com.docker.compose.project=$project") ]]
[[ -z $(docker network ls -q --filter "name=^${project}_") ]]
[[ $(production_state) == "$before" ]]
echo 'Временный проект удалён. Контейнеры и секреты production не изменились.'
