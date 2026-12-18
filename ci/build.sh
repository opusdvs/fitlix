#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
sha=$(git rev-parse HEAD)
for app in api web; do
    docker buildx build --platform linux/amd64 --provenance=false --load \
        --label "org.opencontainers.image.revision=$sha" \
        --label org.opencontainers.image.source=https://github.com/opusdvs/fitlix \
        --tag "fitlix-$app:$sha" "$app"
done
