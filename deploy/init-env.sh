#!/usr/bin/env bash
# Запускать в закрытом каталоге проекта. --ensure обновляет старый формат .env.
set -euo pipefail
umask 077
project=${1:?Укажите имя проекта Compose}
[[ $project =~ ^fitlix-[a-z0-9-]+$ ]]
if [[ -e .env ]]; then
    [[ ${2-} == --ensure && -f .env && ! -L .env ]]
    grep -Fxq "COMPOSE_PROJECT_NAME=$project" .env
    if grep -q '^FITLIX_MIGRATOR_PASSWORD=' .env; then
        grep -Eq '^FITLIX_MIGRATOR_PASSWORD=[0-9a-f]{64}$' .env
        exit
    fi
    # Дополняем только исходную пару секретов. Пароли в кластере не меняем.
    grep -Eq '^POSTGRES_PASSWORD=[0-9a-f]{64}$' .env
    grep -Eq '^FITLIX_DB_PASSWORD=[0-9a-f]{64}$' .env
    tmp=$(mktemp .env.XXXXXXXX)
    trap 'rm -f "$tmp"' EXIT
    cat .env > "$tmp"
    openssl rand -hex 32 | sed 's/^/FITLIX_MIGRATOR_PASSWORD=/' >> "$tmp"
    mv -T "$tmp" .env
    echo changed
    exit
fi
volumes=$(docker volume ls -q --filter "name=^${project}_postgres_data$")
if [[ -n $volumes ]]; then
    echo "Том БД уже существует. Восстановите исходный .env." >&2
    exit 1
fi

tmp=$(mktemp .env.XXXXXXXX)
trap 'rm -f "$tmp"' EXIT
admin_password=$(openssl rand -hex 32)
app_password=$(openssl rand -hex 32)
migrator_password=$(openssl rand -hex 32)
{
    printf 'COMPOSE_PROJECT_NAME=%s\n' "$project"
    printf 'POSTGRES_PASSWORD=%s\n' "$admin_password"
    printf 'FITLIX_DB_PASSWORD=%s\n' "$app_password"
    printf 'FITLIX_MIGRATOR_PASSWORD=%s\n' "$migrator_password"
} > "$tmp"
ln "$tmp" .env
echo changed
