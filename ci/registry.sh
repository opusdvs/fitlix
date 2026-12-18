#!/usr/bin/env bash
# Resolve the SHA tags before building and again under the publication lock.
set -euo pipefail
mode=${1:?}
[[ $mode == inspect || $mode == publish ]]
sha=$(git rev-parse HEAD)
tag=sha-$sha
repo=ghcr.io/opusdvs/fitlix
declare -A digests

lookup() {
    local output
    if output=$(crane digest "$1" 2>&1); then
        output=${output##*$'\n'}
        [[ $output =~ ^sha256:[0-9a-f]{64}$ ]] || return 1
        echo "$output"
    elif [[ $output == *MANIFEST_UNKNOWN* || $output == *NAME_UNKNOWN* ]]; then
        return 0
    elif [[ ${FIRST_PUBLISH:-} == true && $output == *DENIED* ]]; then
        # A new private namespace may deny reads until its first push.
        return 0
    else
        echo "$output" >&2
        return 1
    fi
}

for app in web api; do
    digests[$app]=$(lookup "$repo-$app:$tag")
done
if [[ -n ${digests[web]} && -n ${digests[api]} ]]; then
    echo 'reuse=true'
elif [[ -z ${digests[web]} && -z ${digests[api]} ]]; then
    echo 'reuse=false'
    if [[ $mode == inspect ]]; then exit 0; fi
    docker load -i "$RUNNER_TEMP/images.tar" >&2
    for app in web api; do
        docker tag "fitlix-$app:$sha" "$repo-$app:$tag"
        docker push "$repo-$app:$tag" >&2
        digests[$app]=$(lookup "$repo-$app:$tag")
    done
else
    echo "Incomplete image pair for $sha" >&2
    exit 1
fi

for app in web api; do
    digest=${digests[$app]}
    [[ $digest =~ ^sha256:[0-9a-f]{64}$ ]]
    ref="$repo-$app@$digest"
    crane config "$ref" | jq -e --arg sha "$sha" '.config.Labels["org.opencontainers.image.revision"] == $sha' >/dev/null
    if [[ $mode == publish && $GITHUB_REF_TYPE == tag ]]; then
        existing=$(lookup "$repo-$app:$GITHUB_REF_NAME")
        [[ -z $existing || $existing == "$digest" ]] || exit 1
    fi
    echo "$app=$digest"
done

if [[ $mode == publish && $GITHUB_REF_TYPE == tag ]]; then
    for app in web api; do
        crane tag "$repo-$app@${digests[$app]}" "$GITHUB_REF_NAME" >&2
        [[ $(lookup "$repo-$app:$GITHUB_REF_NAME") == "${digests[$app]}" ]]
    done
fi
