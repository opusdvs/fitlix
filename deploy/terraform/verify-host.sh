#!/usr/bin/env bash
# Первое подключение с work после создания VPS, до первой перезагрузки.
set -euo pipefail
umask 077
cd "$(dirname "$0")"

ip=$(terraform output -raw public_ipv4)
terraform output -raw server_id >/dev/null
candidate=$(mktemp)
trap 'rm -f "$candidate"' EXIT

# До проверки доверяем ключу только для одного запроса без пересылки агента.
ssh-keyscan -T 10 -H -t ed25519 "$ip" | awk '$1 !~ /^#/ && $2 == "ssh-ed25519"' > "$candidate"
read -r _ algorithm key < "$candidate"
[[ $algorithm == ssh-ed25519 && $key =~ ^[A-Za-z0-9+/=]+$ ]]
expected=$(printf 'nonsensitive(sha256(format("%%s\\n%%s\\n", var.host_check_nonce, "%s")))\n' "$key" |
  terraform console | tr -d '"')
[[ $expected =~ ^[a-f0-9]{64}$ ]]

options=(-F /dev/null -o StrictHostKeyChecking=yes -o HostKeyAlgorithms=ssh-ed25519
  -o BatchMode=yes -o IdentitiesOnly=yes -o ConnectTimeout=10 -i "$HOME/.ssh/id_ed25519")
proof=$(ssh "${options[@]}" -o UserKnownHostsFile="$candidate" -o GlobalKnownHostsFile=/dev/null \
  "root@$ip" 'cat /run/fitlix-host-check')
if [[ $proof != "$expected  -" ]]; then
  echo 'Не удалось подтвердить ключ хоста. Проверьте его через консоль Timeweb Cloud.' >&2
  exit 1
fi

if ! ssh-keygen -F "$ip" -f "$HOME/.ssh/known_hosts" >/dev/null 2>&1; then
  cat "$candidate" >> "$HOME/.ssh/known_hosts"
fi
ssh "${options[@]}" "root@$ip" 'id -un && hostname && cat /etc/os-release && free -h && lsblk'
ssh-keygen -lf "$candidate"
