-- Выполняется только при инициализации пустого тома PostgreSQL.
\getenv app_password FITLIX_DB_PASSWORD
CREATE ROLE fitlix LOGIN PASSWORD :'app_password';
REVOKE ALL ON DATABASE fitlix FROM PUBLIC;
GRANT CONNECT ON DATABASE fitlix TO fitlix;
