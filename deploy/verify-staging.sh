#!/usr/bin/env bash
# Запуск на work. Сброс синтетических данных требует отдельного флага.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
mode=${1:---check}
[[ $# -le 1 && ( $mode == --check || $mode == --reset-test-db ) ]] || exit 2
source ./work-ssh.sh
dir=$HOME/.config/fitlix/staging
test -s "$dir/password"
test -s "$dir/id_ed25519"
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
trap 'echo "Ошибка проверки в verify-staging.sh, строка $LINENO" >&2' ERR

app_host=staging.fitlix.ru
mail_host=mailpit-staging.fitlix.ru
for host in "$app_host" "$mail_host"; do
    [[ $(getent ahostsv4 "$host" | awk '{print $1}' | sort -u) == "$ip" ]] || {
        echo "Проверьте DNS для $host. Ожидается $ip." >&2
        exit 1
    }
done

production_state() {
    "${remote[@]}" 'sudo -n bash -s' <<'CHECK'
set -euo pipefail
cd /opt/fitlix
pg=fitlix-production-postgres-1
test "$(docker inspect -f '{{.State.Health.Status}}' "$pg")" = healthy
docker inspect -f '{{.Id}} {{.State.StartedAt}} {{.Image}}' "$pg"
docker ps -a -q --no-trunc --filter label=com.docker.compose.project=fitlix-production | sort
sha256sum production/.env caddy/Caddyfile caddy/sites/staging.caddy
docker exec -i "$pg" psql -X -v ON_ERROR_STOP=1 -At -U postgres -d fitlix <<'SQL'
SELECT system_identifier FROM pg_control_system();
SELECT oid, datname, datdba, datacl FROM pg_database WHERE datname = 'fitlix';
SELECT oid, rolname, rolsuper, rolcanlogin FROM pg_roles WHERE rolname LIKE 'fitlix%' ORDER BY oid;
SELECT oid, nspname, nspowner, nspacl FROM pg_namespace ORDER BY oid;
SQL
CHECK
}

production_state > "$tmp/before"
history() {
    "${remote[@]}" "sudo -n docker exec fitlix-staging-postgres-1 psql -XAt -U postgres -d fitlix \
        -c 'SELECT * FROM migrations.goose_db_version ORDER BY id'"
}
history > "$tmp/history"
deploy=(ssh "${ssh_options[@]}" -o IdentityAgent=none -i "$dir/id_ed25519")
"${deploy[@]}" "fitlix-staging@$ip" deploy-staging
history | cmp "$tmp/history" -
echo 'Повторная выкатка сохранила историю миграций.'
for cmd in deploy-production 'docker ps' 'deploy-staging production' 'id'; do
    rc=0
    "${deploy[@]}" "fitlix-staging@$ip" "$cmd" 2>"$tmp/refusal" || rc=$?
    [[ $rc == 64 ]]
    grep -q 'Разрешена только команда deploy-staging' "$tmp/refusal"
done
rc=0
"${deploy[@]}" "fitlix-admin@$ip" true 2>"$tmp/refusal" || rc=$?
[[ $rc == 255 ]]
grep -q 'Permission denied' "$tmp/refusal"
echo 'Ключ staging ограничен командой своего проекта.'

"${remote[@]}" "sudo -n python3 - $mode" < check-isolation.py
production_state > "$tmp/after"
cmp "$tmp/before" "$tmp/after"
echo 'Контейнеры, контрольные записи БД, секреты production и конфигурация Caddy сохранены.'

request() {
    local path=$1 auth=$2
    shift 2
    {
        case $auth in
            valid) printf 'user = "staging:%s"\n' "$(<"$dir/password")" ;;
            invalid) echo 'user = "staging:wrong-password"' ;;
            none) : ;;
        esac
    } | curl -q --config - --silent --show-error --max-time 20 --output "$tmp/body" \
        --dump-header "$tmp/headers" --write-out '%{http_code}' "$@" "https://$host$path"
}
require_basic_auth() {
    local path auth
    for path in "$@"; do
        for auth in none invalid; do
            [[ $(request "$path" "$auth") == 401 ]]
            grep -qi '^www-authenticate: Basic' "$tmp/headers"
        done
    done
}

host=$app_host
[[ $(request / valid) == 200 ]]
grep -q '<h1>Дневник тренировок</h1>' "$tmp/body"
grep -q 'href="/login"' "$tmp/body"
asset=$(grep -oE '/_next/static/[^" ?]+\.css' "$tmp/body" | sed -n '1p')
[[ $asset =~ ^/_next/static/[a-zA-Z0-9._/-]+\.css$ && $asset != *..* ]]
require_basic_auth / /status "$asset" /api/v1/health /healthz
[[ $(request /status valid) == 200 ]]
grep -q '<h1>Все сервисы доступны</h1>' "$tmp/body"
grep -q 'Проверено на сервере' "$tmp/body"
[[ $(request "$asset" valid) == 200 ]]
"${remote[@]}" "sudo -n cat /opt/fitlix/staging/static/current/${asset#/_next/static/}" | cmp - "$tmp/body"
[[ $(request /api/v1/health valid) == 200 && $(<"$tmp/body") == '{"status":"ok"}' ]]
for name in production.localhost fitlix.ru 127.0.0.1 "$mail_host"; do
    [[ $(request / valid -H "Host: $name") == 421 ]]
done
echo 'HTTPS, Basic Auth, SSR, CSS, API и защита от подмены Host проверены.'

host=$mail_host
require_basic_auth / /dist/app.js /api/v1/messages
[[ $(request / valid) == 200 ]]
grep -q '<title>Mailpit</title>' "$tmp/body"
[[ $(request /api/v1/messages valid) == 200 ]]
grep -qi '^cache-control: no-store' "$tmp/headers"
python3 -c 'import json, sys; sys.exit(not isinstance(json.load(sys.stdin)["messages"], list))' < "$tmp/body"
[[ $(request / valid -H "Host: $app_host") == 421 ]]
echo 'Доступ к интерфейсу и API Mailpit через HTTPS с паролем staging проверен.'
