#!/usr/bin/env bash
# Проверка с work без SSH, паролей и изменений на сервере.
set -euo pipefail
cd "$(dirname "$0")"
mode=${1:---live}
[[ $# -le 1 && ( $mode == --before-release || $mode == --live ) ]] || exit 2
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
trap 'echo "Ошибка в verify-public.sh, строка $LINENO" >&2' ERR

ip=$(terraform -chdir=terraform output -raw public_ipv4)
servers=$(dig +short NS fitlix.ru)
[[ -n $servers ]]
for host in fitlix.ru www.fitlix.ru; do
    for ns in $servers; do
        answer=$(dig +norecurse +time=4 +tries=2 +noall +comments +answer "@$ns" "$host" A)
        grep -q 'status: NOERROR' <<<"$answer"
        grep -q 'flags:.* aa[; ]' <<<"$answer"
        if [[ $(awk '$4 == "A" {print $5}' <<<"$answer") != "$ip" ]]; then
            echo "Проверьте A для $host на ${ns%.}. Ожидается $ip." >&2
            exit 1
        fi
        answer=$(dig +norecurse +time=4 +tries=2 +noall +comments +answer "@$ns" "$host" AAAA)
        grep -q 'status: NOERROR' <<<"$answer"
        grep -q 'flags:.* aa[; ]' <<<"$answer"
        [[ -z $(awk '$4 == "AAAA" {print $5}' <<<"$answer") ]]
    done
    if [[ $(getent ahostsv4 "$host" | awk '{print $1}' | sort -u) != "$ip" ]]; then
        echo "Локальный резолвер не подтверждает $ip для $host." >&2
        exit 1
    fi
done
echo "DNS обоих имён указывает на $ip."

request() {
    curl -q --noproxy '*' -sS --max-time 15 -o "$tmp/body" -D "$tmp/headers" -w '%{http_code}' "$@"
}
for origin in http://fitlix.ru http://www.fitlix.ru https://www.fitlix.ru; do
    [[ $(request "$origin/status?check=1") == 308 ]]
    tr -d '\r' < "$tmp/headers" | grep -Fix 'location: https://fitlix.ru/status?check=1' >/dev/null
done
[[ $(request -H 'Host: production.localhost' http://fitlix.ru/) == 404 ]]
[[ $(request -H 'Host: 127.0.0.1' http://fitlix.ru/healthz) == 404 ]]
for host in staging.fitlix.ru mailpit-staging.fitlix.ru; do
    [[ $(request "http://$host/") == 404 ]]
    [[ $(request "https://$host/") == 401 ]]
    grep -qi '^www-authenticate: Basic' "$tmp/headers"
    [[ $(request -H "Host: $host" https://fitlix.ru/) == 421 ]]
    [[ $(request -H 'Host: fitlix.ru' "https://$host/") == 421 ]]
done
echo 'Сертификаты, перенаправления, защита staging и проверка Host работают.'

if [[ $mode == --before-release ]]; then
    for path in / /login /api/v1/health; do
        [[ $(request "https://fitlix.ru$path") == 503 ]]
        grep -q 'Fitlix' "$tmp/body"
    done
    echo 'Доступна только заглушка до релиза. Регистрация закрыта.'
    exit 0
fi
[[ $(request https://fitlix.ru/) == 200 ]]
grep -q '<h1>Дневник тренировок</h1>' "$tmp/body"
grep -q 'href="/login"' "$tmp/body"
asset=$(grep -oE '/_next/static/[a-zA-Z0-9._/-]+\.css' "$tmp/body" | sed -n '1p')
[[ -n $asset && $asset != *..* ]]
[[ $(request "https://fitlix.ru$asset") == 200 && -s $tmp/body ]]
grep -qi '^content-type: text/css' "$tmp/headers"
[[ $(request https://fitlix.ru/login) == 200 ]]
[[ $(request https://fitlix.ru/status) == 200 ]]
grep -q '<h1>Все сервисы доступны</h1>' "$tmp/body"
grep -q 'Проверено на сервере' "$tmp/body"
[[ $(request https://fitlix.ru/api/v1/health) == 200 && $(<"$tmp/body") == '{"status":"ok"}' ]]
[[ $(request https://fitlix.ru/api/v1/exercises) == 401 ]]
echo 'Страницы, статика, SSR, API и отказ без сессии проверены.'
