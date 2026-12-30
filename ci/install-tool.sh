#!/usr/bin/env bash
set -euo pipefail
case $1 in
  crane)
    url=https://github.com/google/go-containerregistry/releases/download/v0.22.1/go-containerregistry_Linux_x86_64.tar.gz
    sha=0ab7a1d6932a213aed964ce97666c3077fe691c8606413674a8b3e0b9ec4cda0 ;;
  *) exit 2 ;;
esac
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
curl -fsSL --retry 3 "$url" -o "$tmp/tool.tar.gz"
echo "$sha  $tmp/tool.tar.gz" | sha256sum -c -
mkdir -p "$RUNNER_TEMP/bin"
tar -xzf "$tmp/tool.tar.gz" -C "$RUNNER_TEMP/bin" "$1"
echo "$RUNNER_TEMP/bin" >> "$GITHUB_PATH"
