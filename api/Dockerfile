FROM golang:1.27.4-trixie AS development
WORKDIR /app

COPY go.mod go.sum ./
RUN go mod download
COPY cmd ./cmd
COPY internal ./internal
COPY migrations ./migrations
COPY tests ./tests
RUN --mount=type=cache,target=/root/.cache/go-build \
    export CGO_ENABLED=0 && \
    go build -trimpath -o /usr/local/bin/fitlix-api ./cmd/api && \
    go build -trimpath -o /usr/local/bin/fitlix-migrate ./cmd/migrate

CMD ["fitlix-api"]

FROM alpine:3.23 AS production
COPY --from=development /usr/local/bin/fitlix-api /usr/local/bin/
COPY --from=development /usr/local/bin/fitlix-migrate /usr/local/bin/
USER 65534:65534
CMD ["fitlix-api"]
