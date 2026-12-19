-- +goose Up
ALTER TABLE identity.code_requests
    ADD COLUMN id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ADD COLUMN purpose text NOT NULL DEFAULT 'login' CHECK (purpose IN ('login', 'deletion'));

CREATE TABLE identity.deletion_codes (
    session_digest bytea PRIMARY KEY REFERENCES identity.sessions (digest) ON DELETE CASCADE,
    digest bytea NOT NULL CHECK (octet_length(digest) = 32),
    attempts_left smallint NOT NULL CHECK (attempts_left >= 0),
    expires_at timestamptz NOT NULL
);
CREATE INDEX deletion_codes_expiry ON identity.deletion_codes (expires_at);
