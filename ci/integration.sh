#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
sha=$(git rev-parse HEAD)
if [[ ${REUSE_IMAGES:-false} == true ]]; then
    export FITLIX_WEB_IMAGE="ghcr.io/opusdvs/fitlix-web@${WEB_DIGEST:?}"
    export FITLIX_API_IMAGE="ghcr.io/opusdvs/fitlix-api@${API_DIGEST:?}"
    docker pull "$FITLIX_WEB_IMAGE"
    docker pull "$FITLIX_API_IMAGE"
else
    ci/build.sh
    export FITLIX_WEB_IMAGE="fitlix-web:$sha" FITLIX_API_IMAGE="fitlix-api:$sha"
fi
ci/stack.sh
if [[ -n ${IMAGE_ARCHIVE:-} && ${REUSE_IMAGES:-false} != true ]]; then
    docker save -o "$IMAGE_ARCHIVE" "$FITLIX_WEB_IMAGE" "$FITLIX_API_IMAGE"
fi
