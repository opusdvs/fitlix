-- Запускается через psql от администратора и на уже созданных томах.
\set ON_ERROR_STOP on
\getenv migrator_password FITLIX_MIGRATOR_PASSWORD

BEGIN;
SET LOCAL client_min_messages = warning;
SELECT pg_advisory_xact_lock(817109) AS setup_lock \gset

-- В локальном кластере fitlix исторически является администратором.
-- На VPS это прикладная роль, созданная в init-db.sql.
SELECT current_user = 'fitlix' AS local_admin \gset
\if :local_admin
    \set api_role fitlix_api
    SELECT NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'fitlix_api') AS create_api \gset
    \if :create_api
        \getenv api_password FITLIX_API_PASSWORD
        CREATE ROLE fitlix_api LOGIN PASSWORD :'api_password';
    \endif
\else
    \set api_role fitlix
\endif

SELECT NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'fitlix_runtime') AS create_runtime,
       NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'fitlix_migrator') AS create_migrator \gset
\if :create_runtime
    CREATE ROLE fitlix_runtime NOLOGIN;
\endif
\if :create_migrator
    CREATE ROLE fitlix_migrator LOGIN PASSWORD :'migrator_password';
\endif

REVOKE ALL ON DATABASE fitlix FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT CONNECT ON DATABASE fitlix TO fitlix_runtime;
GRANT fitlix_runtime TO :"api_role";
GRANT CONNECT, CREATE ON DATABASE fitlix TO fitlix_migrator;
CREATE SCHEMA IF NOT EXISTS migrations AUTHORIZATION fitlix_migrator;
REVOKE ALL ON SCHEMA migrations FROM PUBLIC, fitlix_runtime, :"api_role";
COMMIT;
