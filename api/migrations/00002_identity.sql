-- +goose Up
CREATE TABLE identity.users (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email text NOT NULL UNIQUE CHECK (email = lower(btrim(email)) AND length(email) BETWEEN 3 AND 254),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE identity.login_codes (
    email text PRIMARY KEY,
    digest bytea NOT NULL CHECK (octet_length(digest) = 32),
    attempts_left smallint NOT NULL CHECK (attempts_left >= 0),
    expires_at timestamptz NOT NULL
);
CREATE INDEX login_codes_expiry ON identity.login_codes (expires_at);

CREATE TABLE identity.code_requests (
    email text NOT NULL,
    ip inet NOT NULL,
    requested_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX requests_by_email ON identity.code_requests (email, requested_at);
CREATE INDEX requests_by_ip ON identity.code_requests (ip, requested_at);
CREATE INDEX requests_expiry ON identity.code_requests (requested_at);

CREATE TABLE identity.sessions (
    digest bytea PRIMARY KEY CHECK (octet_length(digest) = 32),
    user_id bigint NOT NULL REFERENCES identity.users (id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_by_user ON identity.sessions (user_id);
CREATE INDEX sessions_expiry ON identity.sessions (expires_at);
