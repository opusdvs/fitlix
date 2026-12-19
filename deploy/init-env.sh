#!/usr/bin/env bash
# Запускать в закрытом каталоге проекта. --ensure обновляет старый формат .env.
set -euo pipefail
umask 077
project=${1:?Укажите имя проекта Compose}
[[ $project =~ ^fitlix-[a-z0-9-]+$ ]]
if [[ -e .env ]]; then
    [[ ${2-} == --ensure && -f .env && ! -L .env ]]
    grep -Fxq "COMPOSE_PROJECT_NAME=$project" .env
    tmp=$(mktemp .env.XXXXXXXX)
    trap 'rm -f "$tmp"' EXIT
    cat .env > "$tmp"
    for key in FITLIX_MIGRATOR_PASSWORD FITLIX_CODE_KEY; do
        if grep -q "^${key}=" .env; then
            grep -Eq "^${key}=[0-9a-f]{64}$" .env
        else
            grep -Eq '^POSTGRES_PASSWORD=[0-9a-f]{64}$' .env
            grep -Eq '^FITLIX_DB_PASSWORD=[0-9a-f]{64}$' .env
            secret=$(openssl rand -hex 32)
            printf '%s=%s\n' "$key" "$secret" >> "$tmp"
        fi
    done
    if cmp -s .env "$tmp"; then exit; fi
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
code_key=$(openssl rand -hex 32)
{
    printf 'COMPOSE_PROJECT_NAME=%s\n' "$project"
    printf 'POSTGRES_PASSWORD=%s\n' "$admin_password"
    printf 'FITLIX_DB_PASSWORD=%s\n' "$app_password"
    printf 'FITLIX_MIGRATOR_PASSWORD=%s\n' "$migrator_password"
    printf 'FITLIX_CODE_KEY=%s\n' "$code_key"
} > "$tmp"
ln "$tmp" .env
echo changed
