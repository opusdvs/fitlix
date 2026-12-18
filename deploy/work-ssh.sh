#!/usr/bin/env bash
# Общие параметры для сценариев на work. Вызывать из каталога deploy.
ip=$(terraform -chdir=terraform output -raw public_ipv4)
ssh-add -T "$HOME/.ssh/id_ed25519.pub"
ssh_options=(-F /dev/null -S none -o ConnectTimeout=10 -o BatchMode=yes
  -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o UpdateHostKeys=no
  -o HostKeyAlgorithms=ssh-ed25519)
remote=(ssh "${ssh_options[@]}" -i "$HOME/.ssh/id_ed25519.pub" "fitlix-admin@$ip")
"${remote[@]}" 'test "$(hostname)" = fitlix && sudo -n test -f /opt/fitlix/production/.env'
