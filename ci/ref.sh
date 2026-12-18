#!/usr/bin/env bash
# Tag globs are only a trigger. Select the environment using an exact match.
set -euo pipefail
if [[ $GITHUB_EVENT_NAME == pull_request ]]; then
    exit 0
fi
[[ $GITHUB_EVENT_NAME == push && $GITHUB_REPOSITORY == opusdvs/fitlix ]]
if [[ $GITHUB_REF == refs/heads/main ]]; then
    echo target=staging
    exit 0
fi
[[ $GITHUB_REF =~ ^refs/tags/v[0-9]+\.[0-9]+\.[0-9]+(-rc\.[0-9]+)?$ ]] || exit 1
git merge-base --is-ancestor HEAD origin/main || { echo "Tag outside main" >&2; exit 1; }
if [[ $GITHUB_REF == *-rc.* ]]; then
    echo target=staging
else
    echo target=production
fi
