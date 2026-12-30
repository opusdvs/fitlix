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
unset FITLIX_TEST_POSTGRES
if [[ ${1:-full} == full ]]; then
    if [[ $(go env CGO_ENABLED) == 1 ]]; then
        go test -race ./...
    else
        # The Go development image includes gcc. Reuse the dependencies checked above.
        image=$(awk '/^FROM golang:/ {print $2; exit}' Dockerfile)
        cache=${XDG_CACHE_HOME:-$HOME/.cache}/fitlix/go-race
        mkdir -p "$cache"
        docker run --rm --network none --user "$(id -u):$(id -g)" -e GOCACHE=/cache \
            -v "$cache:/cache" -v "$(go env GOMODCACHE):/go/pkg/mod:ro" \
            -v "$PWD:/src/api:ro" -v "$PWD/../contracts:/src/contracts:ro" \
            -w /src/api "$image" go test -race ./...
    fi
else
    go test ./...
fi
if [[ ${1:-full} != fast ]]; then
    go build ./cmd/...
fi
