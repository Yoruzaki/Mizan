#!/bin/sh
set -eu
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -v app_pw="$APP_PASSWORD" <<'SQL'
CREATE ROLE mizan LOGIN PASSWORD :'app_pw';
GRANT CONNECT ON DATABASE legal TO mizan;
GRANT CREATE, USAGE ON SCHEMA public TO mizan;
SQL
