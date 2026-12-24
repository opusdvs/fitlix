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
        for type in A AAAA; do
            answer=$(dig +norecurse +time=4 +tries=2 +noall +comments +answer "@$ns" "$host" "$type")
            grep -q 'status: NOERROR' <<<"$answer"
            grep -q 'flags:.* aa[; ]' <<<"$answer"
            expected=''
            if [[ $type == A ]]; then expected=$ip; fi
            if [[ $(awk -v type="$type" '$4 == type {print $5}' <<<"$answer") != "$expected" ]]; then
                echo "Проверьте $type для $host на ${ns%.}. Ожидается только IPv4 $ip." >&2
                exit 1
            fi
        done
    done
    if [[ $(getent ahostsv4 "$host" | awk '{print $1}' | sort -u) != "$ip" ]]; then
        echo "Локальный резолвер не подтверждает $ip для $host." >&2
        exit 1
    fi
done
echo "DNS обоих имён указывает на $ip."

expect_status() {
    local expected=$1 url=$2 status
    shift 2
    status=$(curl -q --noproxy '*' -sS --max-time 15 -o "$tmp/body" -D "$tmp/headers" \
        -w '%{http_code}' "$@" "$url") || return $?
    if [[ $status != "$expected" ]]; then
        echo "Для $url ожидался HTTP $expected, получен $status." >&2
        return 1
    fi
}
for origin in http://fitlix.ru http://www.fitlix.ru https://www.fitlix.ru; do
    expect_status 308 "$origin/status?check=1"
    tr -d '\r' < "$tmp/headers" | grep -Fix 'location: https://fitlix.ru/status?check=1' >/dev/null
done
expect_status 404 http://fitlix.ru/ -H 'Host: production.localhost'
expect_status 404 http://fitlix.ru/healthz -H 'Host: 127.0.0.1'
for host in staging.fitlix.ru mailpit-staging.fitlix.ru; do
    expect_status 404 "http://$host/"
    expect_status 401 "https://$host/"
    grep -qi '^www-authenticate: Basic' "$tmp/headers"
    expect_status 421 https://fitlix.ru/ -H "Host: $host"
    expect_status 421 "https://$host/" -H 'Host: fitlix.ru'
done
echo 'Сертификаты, перенаправления, защита staging и проверка Host работают.'

if [[ $mode == --before-release ]]; then
    for path in / /login /api/v1/health; do
        expect_status 503 "https://fitlix.ru$path"
        grep -q 'Fitlix' "$tmp/body"
    done
    echo 'Доступна только заглушка до релиза. Регистрация закрыта.'
    exit 0
fi
expect_status 200 https://fitlix.ru/
grep -q '<h1>Дневник тренировок</h1>' "$tmp/body"
grep -q 'href="/login"' "$tmp/body"
asset=$(grep -oE '/_next/static/[a-zA-Z0-9._/-]+\.css' "$tmp/body" | sed -n '1p')
[[ -n $asset && $asset != *..* ]]
expect_status 200 "https://fitlix.ru$asset"
[[ -s $tmp/body ]]
grep -qi '^content-type: text/css' "$tmp/headers"
expect_status 200 https://fitlix.ru/login
grep -q '<h1>Вход в Fitlix</h1>' "$tmp/body"
expect_status 200 https://fitlix.ru/status
grep -q '<h1>Все сервисы доступны</h1>' "$tmp/body"
grep -q 'Проверено на сервере' "$tmp/body"
expect_status 200 https://fitlix.ru/api/v1/health
[[ $(<"$tmp/body") == '{"status":"ok"}' ]]
expect_status 401 https://fitlix.ru/api/v1/exercises
echo 'Страницы, статика, SSR, API и отказ без сессии проверены.'
