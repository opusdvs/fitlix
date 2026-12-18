#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../api"
files=$(gofmt -l .)
if [[ -n $files ]]; then
    echo "$files" >&2
    exit 1
fi
go mod tidy -diff
go vet ./...
go test -race ./...
go build ./cmd/...
