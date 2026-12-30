#!/usr/bin/env bash
# Локальная подготовка до появления сборок из GHCR.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
source ./work-ssh.sh

dir=$HOME/.config/fitlix/staging
if [[ ${1-} == --init ]]; then
    # Повторный запуск не должен менять пароль или ключ выкатки.
    mkdir -p "$HOME/.config/fitlix"
    mkdir -m 700 "$dir"
    openssl rand -hex 20 > "$dir/password"
    ssh-keygen -q -t ed25519 -N '' -C fitlix-staging -f "$dir/id_ed25519"
fi
test -s "$dir/password" && test -s "$dir/id_ed25519" && test -s "$dir/id_ed25519.pub" || {
    echo 'При первом запуске укажите --init. При утрате файлов восстановите их из копии.' >&2
    exit 1
}
tmp=$(mktemp -d "$dir/.prepare.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
if [[ ! -s $dir/password.hash ]]; then
    caddy=$(awk '/^    image: caddy:/ {print $2}' caddy/compose.yaml)
    docker run --rm -i --network none "$caddy" caddy hash-password --algorithm bcrypt \
        < "$dir/password" > "$tmp/password.hash"
    grep -Eq '^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$' "$tmp/password.hash"
    mv "$tmp/password.hash" "$dir/password.hash"
fi

for service in web api; do
    docker build --platform linux/amd64 --provenance=false --iidfile "$tmp/$service" "../$service"
    id=$(docker image inspect -f '{{.Id}}' "$(<"$tmp/$service")")
    [[ $id =~ ^sha256:[a-f0-9]{64}$ ]]
    tag="fitlix-staging-$service:${id#sha256:}"
    docker tag "$(<"$tmp/$service")" "$tag"
    if ! "${remote[@]}" "sudo -n docker image inspect -f '{{.Id}}' $tag 2>/dev/null" | grep -Fx "$id" >/dev/null; then
        docker image save "$tag" | gzip -1 | "${remote[@]}" 'sudo -n docker image load'
        "${remote[@]}" "sudo -n docker image inspect -f '{{.Id}}' $tag" | grep -Fx "$id" >/dev/null
    fi
    printf 'FITLIX_%s_IMAGE=%s\n' "${service^^}" "$tag" >> "$tmp/images.env"
done
mv "$tmp/images.env" "$dir/images.env"
