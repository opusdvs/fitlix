#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../web"
export NEXT_TELEMETRY_DISABLED=1
pnpm check
if [[ ${1:-full} != fast ]]; then
    pnpm exec playwright test --list tests
    STAGING_PASSWORD=unused pnpm e2e:staging --list
    pnpm build
fi
