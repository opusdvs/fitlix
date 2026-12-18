#!/usr/bin/env bash
set -euo pipefail
umask 077
case $TARGET in
    staging) addr=10.77.34.2 ;;
    production) addr=10.77.34.3 ;;
    *) exit 2 ;;
esac
dir=$(mktemp -d)
trap 'sudo ip link del wg-fitlix 2>/dev/null || true; rm -rf -- "$dir"' EXIT
printf '%s\n' "$WG_KEY" > "$dir/wg"
printf '%s\n' "$SSH_KEY" > "$dir/ssh"
printf '[10.77.34.1]:2222 %s\n' "$HOST_KEY" > "$dir/known_hosts"
unset WG_KEY SSH_KEY
sudo ip link add dev wg-fitlix type wireguard
sudo ip address add "$addr" peer 10.77.34.1 dev wg-fitlix
sudo wg set wg-fitlix private-key "$dir/wg" peer "$WG_SERVER_KEY" \
    allowed-ips 10.77.34.1/32 endpoint "$ENDPOINT:51820" persistent-keepalive 20
sudo ip link set up dev wg-fitlix
ssh -F /dev/null -p 2222 -o StrictHostKeyChecking=yes -o ConnectTimeout=30 -o ConnectionAttempts=3 \
    -o UserKnownHostsFile="$dir/known_hosts" -o GlobalKnownHostsFile=/dev/null \
    -o IdentitiesOnly=yes -o BatchMode=yes -i "$dir/ssh" "ci-$TARGET@10.77.34.1" \
    "deploy $GITHUB_RUN_NUMBER $(git rev-parse HEAD) $WEB_DIGEST $API_DIGEST"
