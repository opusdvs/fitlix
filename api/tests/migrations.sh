#!/usr/bin/env bash
# Только временный проект. Не используем .env, сеть или том разработчика.
set -euo pipefail
cd "$(dirname "$0")/../.."
export FITLIX_MAIL_PORT=''
project="fitlix-test-$(openssl rand -hex 6)"
stack=(docker compose --progress quiet --env-file /dev/null -p "$project" -f compose.yaml)
trap '"${stack[@]}" down -v --rmi local' EXIT
trap 'echo "Ошибка проверки миграций, строка $LINENO" >&2' ERR

sql() {
    "${stack[@]}" exec -T postgres psql -XqAt -v ON_ERROR_STOP=1 -U "$1" -d fitlix -c "$2"
}
migrate() {
    "${stack[@]}" run --rm --no-deps -T migrate "$@"
}
forbidden() {
    local output
    if output=$(sql fitlix_api "$1" 2>&1) || [[ $output != *'permission denied'* ]]; then
        echo "Ожидался отказ PostgreSQL для $1" >&2
        exit 1
    fi
}

"${stack[@]}" build api migrate
"${stack[@]}" up -d --wait postgres
# Существующий том без служебных ролей. Третья схема вызывает ошибку в конце DDL.
sql fitlix 'CREATE TABLE public.probe AS SELECT 42 AS id; CREATE SCHEMA workouts'
if output=$("${stack[@]}" up -d --wait --wait-timeout 60 api 2>&1); then
    echo 'API запустился после сбоя миграции' >&2
    exit 1
fi
[[ -z $("${stack[@]}" ps -q --status running api) ]]
if ! "${stack[@]}" logs migrate | grep -q 'SQLSTATE 42P06'; then
    echo "$output" >&2
    exit 1
fi
[[ $(sql fitlix "SELECT count(*) FROM pg_namespace WHERE nspname IN ('identity','exercises')") == 0 ]]
[[ $(sql fitlix 'SELECT count(*) FROM migrations.goose_db_version WHERE version_id > 0') == 0 ]]
status=$(migrate status)
grep -q '^pending 00001_' <<< "$status"
sql fitlix 'DROP SCHEMA workouts'
echo 'Ошибка миграции откатила транзакцию и остановила запуск API.'

migrate up &
first=$!
migrate up &
second=$!
wait "$first"
wait "$second"
history() {
    sql fitlix 'SELECT * FROM migrations.goose_db_version ORDER BY id'
}
before=$(history)
catalog=$(sql fitlix_api 'SELECT id, name, type, muscle_group FROM exercises.exercises ORDER BY id')
[[ $(sql fitlix_api 'SELECT count(DISTINCT lower(name)) FROM exercises.exercises') == 40 ]]
[[ $(sql fitlix_api "SELECT count(*) FROM exercises.exercises WHERE type = 'strength'") == 32 ]]
[[ $(sql fitlix_api "SELECT count(*) FROM exercises.exercises WHERE type = 'cardio'") == 8 ]]
[[ $(sql fitlix 'SELECT count(*) FROM migrations.goose_db_version WHERE version_id = 1 AND is_applied') == 1 ]]
"${stack[@]}" up -d --wait --wait-timeout 60 api
migrate up | grep -q 'No pending migrations'
status=$(migrate status)
grep -q '^applied 00002_' <<< "$status"
grep -q '^applied 00003_user_name.sql' <<< "$status"
grep -q '^applied 00004_account_deletion.sql' <<< "$status"
grep -q '^applied 00005_exercises.sql' <<< "$status"
grep -q '^applied 00006_exercise_type.sql' <<< "$status"
grep -q '^applied 00007_exercise_muscle_group.sql' <<< "$status"
grep -q '^applied 00008_personal_exercises.sql' <<< "$status"
grep -q '^applied 00009_edit_personal_exercises.sql' <<< "$status"
grep -q '^applied 00010_workouts.sql' <<< "$status"
grep -q '^applied 00019_workout_calendar.sql' <<< "$status"
[[ $(sql fitlix_api 'SELECT id, name, type, muscle_group FROM exercises.exercises ORDER BY id') == "$catalog" ]]
[[ $(history) == "$before" && $(sql fitlix 'SELECT id FROM public.probe') == 42 ]]
[[ $("${stack[@]}" exec -T api printenv PGUSER) == fitlix_api ]]
if output=$(migrate down 2>&1); then exit 1; fi
[[ $output == *'usage: fitlix-migrate up|status'* ]]
echo 'Параллельное и повторное применение сохранили данные и историю.'

forbidden "INSERT INTO exercises.exercises(name, type, muscle_group) VALUES ('Тест', 'strength', 'back')"
forbidden "UPDATE exercises.exercises SET name = 'Тест'"
forbidden 'DELETE FROM exercises.exercises'
forbidden "INSERT INTO exercises.personal_exercises(id, owner_id, name, type) VALUES (1, 1, 'Тест', 'cardio')"
forbidden 'UPDATE exercises.personal_exercises SET id = 1'
forbidden 'UPDATE exercises.personal_exercises SET owner_id = 1'
forbidden 'UPDATE workouts.workouts SET owner_id = 1'
forbidden "INSERT INTO workouts.workouts(owner_id, status) VALUES (1, 'completed')"
forbidden "SELECT setval('exercises.exercises_id_seq', 1)"
duplicate=$(sql fitlix_migrator "INSERT INTO exercises.exercises(name, type) VALUES ('БЕГ', 'cardio') ON CONFLICT DO NOTHING RETURNING id")
[[ -z $duplicate ]]
if output=$(sql fitlix_migrator "INSERT INTO exercises.exercises(name) VALUES ('Тест')" 2>&1); then exit 1; fi
[[ $output == *'violates not-null constraint'* ]]
if output=$(sql fitlix_migrator "INSERT INTO exercises.exercises(name, type) VALUES ('Тест', 'other')" 2>&1); then exit 1; fi
[[ $output == *'violates check constraint'* ]]
for pair in "'strength', NULL" "'strength', 'other'" "'cardio', 'back'"; do
    if output=$(sql fitlix_migrator "INSERT INTO exercises.exercises(name, type, muscle_group) VALUES ('Тест', $pair)" 2>&1); then exit 1; fi
    [[ $output == *'violates check constraint "exercises_muscle_group_check"'* ]]
done
echo 'Общий каталог доступен только для чтения. Группа мышц обязательна для 32 силовых упражнений и исключена для 8 кардиоупражнений.'

if output=$("${stack[@]}" exec -T api fitlix-migrate up 2>&1); then exit 1; fi
[[ $output == *'expected PostgreSQL role fitlix_migrator'* ]]
if output=$("${stack[@]}" run --rm --no-deps -T -e PGPASSWORD=wrong_test_secret migrate up 2>&1); then
    exit 1
fi
[[ $output == *'SQLSTATE 28P01'* && $output != *wrong_test_secret* ]]

for schema in identity exercises workouts; do
    sql fitlix_migrator "CREATE TABLE $schema.probe (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, label text NOT NULL)"
    [[ $(sql fitlix_api "INSERT INTO $schema.probe(label) VALUES ('test') RETURNING id") == 1 ]]
    [[ $(sql fitlix_api "SELECT nextval('$schema.probe_id_seq')") == 2 ]]
    sql fitlix_api "UPDATE $schema.probe SET label = 'updated'"
    [[ $(sql fitlix_api "SELECT label FROM $schema.probe") == updated ]]
    sql fitlix_api "DELETE FROM $schema.probe"
    forbidden "CREATE TABLE $schema.blocked (id int)"
    forbidden "TRUNCATE $schema.probe"
done
forbidden 'CREATE SCHEMA blocked'
forbidden 'CREATE TABLE public.blocked (id int)'
forbidden 'SELECT * FROM migrations.goose_db_version'
forbidden 'DELETE FROM migrations.goose_db_version'
forbidden 'SET ROLE fitlix_migrator'
echo 'Проверены права приложения во всех трёх схемах и защита истории миграций.'

# Force a failure on the last DELETE to verify rollback of the whole operation.
sql fitlix_migrator 'CREATE TABLE identity.deletion_blocker (user_id bigint PRIMARY KEY REFERENCES identity.users(id))'
"${stack[@]}" exec -T -e FITLIX_TEST_POSTGRES=1 api go test -count=1 -run '^Test(Identity|AccountDeletion|Isolation|Exercises|Workouts)Postgres$' ./tests

# Only the migrator can seed explicit statuses. The calendar reads as fitlix_api.
athlete=$(sql fitlix_migrator "INSERT INTO identity.users(email) VALUES ('calendar@example.com') RETURNING id")
other=$(sql fitlix_migrator "INSERT INTO identity.users(email) VALUES ('other-calendar@example.com') RETURNING id")
sql fitlix_migrator "INSERT INTO workouts.workouts(owner_id, workout_date, status) VALUES
    ($athlete, '2024-02-29', 'planned'), ($athlete, '2024-02-29', 'planned'),
    ($athlete, '2024-02-12', 'planned'), ($athlete, '2024-03-01', 'planned'),
    ($athlete, '2025-01-01', 'planned'), ($other, '2024-02-02', 'planned')"
sql fitlix_migrator "INSERT INTO workouts.workouts(owner_id, workout_date, status, started_at, utc_offset_minutes) VALUES
    ($athlete, '2024-02-01', 'completed', '2024-01-31 23:00Z', 180),
    ($athlete, '2024-02-29', 'completed', '2024-03-01 01:00Z', -480),
    ($athlete, '2024-02-29', 'completed', '2024-03-02 12:00Z', 0),
    ($athlete, '2024-02-14', 'active', now(), 0),
    ($athlete, '2024-12-31', 'completed', now(), 0),
    ($other, '2024-02-29', 'completed', now(), 0)"
for invalid in "'planned',now(),NULL" "'planned',NULL,0" "'planned',now(),0" "'active',NULL,0" "'completed',now(),NULL"; do
    if output=$(sql fitlix_migrator "INSERT INTO workouts.workouts
        (owner_id,workout_date,status,started_at,utc_offset_minutes)
        VALUES ($other,current_date,$invalid)" 2>&1); then exit 1; fi
    [[ $output == *'violates check constraint'* ]]
done
"${stack[@]}" exec -T -e FITLIX_TEST_POSTGRES=1 api go test -count=1 -run '^TestCalendarPostgres$' ./tests
