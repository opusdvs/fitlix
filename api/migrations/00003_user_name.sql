-- +goose Up
ALTER TABLE identity.users ADD COLUMN name text
    CHECK (name = btrim(name) AND char_length(name) BETWEEN 1 AND 80 AND name !~ '[[:cntrl:]]');
