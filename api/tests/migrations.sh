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
if ! "${stack[@]}" logs migrate | grep 'SQLSTATE 42P06' >/dev/null; then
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
catalog=$(sql fitlix_api 'SELECT id, name, type, muscle_group, is_bodyweight FROM exercises.exercises ORDER BY id')
[[ $(sql fitlix_api 'SELECT count(DISTINCT lower(name)) FROM exercises.exercises') == 73 ]]
[[ $(sql fitlix_api "SELECT count(*) FROM exercises.exercises WHERE type = 'strength'") == 65 ]]
[[ $(sql fitlix_api "SELECT count(*) FROM exercises.exercises WHERE type = 'cardio'") == 8 ]]
[[ $(sql fitlix_api 'SELECT count(*) FROM exercises.exercises WHERE is_bodyweight') == 15 ]]
[[ $(sql fitlix 'SELECT count(*) FROM migrations.goose_db_version WHERE version_id = 1 AND is_applied') == 1 ]]
"${stack[@]}" up -d --wait --wait-timeout 60 api
migrate up | grep 'No pending migrations' >/dev/null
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
grep -q '^applied 00011_workout_details.sql' <<< "$status"
grep -q '^applied 00012_workout_exercises.sql' <<< "$status"
grep -q '^applied 00013_workout_sets.sql' <<< "$status"
grep -q '^applied 00014_workout_set_completion.sql' <<< "$status"
grep -q '^applied 00015_exercise_bodyweight.sql' <<< "$status"
grep -q '^applied 00016_archive_personal_exercises.sql' <<< "$status"
grep -q '^applied 00017_workout_cardio_results.sql' <<< "$status"
grep -q '^applied 00018_workout_completion.sql' <<< "$status"
grep -q '^applied 00019_workout_calendar.sql' <<< "$status"
grep -q '^applied 00020_workout_plans.sql' <<< "$status"
grep -q '^applied 00021_plan_goals.sql' <<< "$status"
grep -q '^applied 00022_plan_start.sql' <<< "$status"
grep -q '^applied 00023_workout_summary.sql' <<< "$status"
grep -q '^applied 00024_workout_repeat.sql' <<< "$status"
grep -q '^applied 00025_previous_results.sql' <<< "$status"
grep -q '^applied 00026_summary_comparison.sql' <<< "$status"
grep -q '^applied 00027_leg_exercises.sql' <<< "$status"
grep -q '^applied 00028_exercise_favorites.sql' <<< "$status"
grep -q '^applied 00029_workout_duration.sql' <<< "$status"
grep -q '^applied 00030_exercise_notes.sql' <<< "$status"
grep -q '^applied 00031_strength_exercises.sql' <<< "$status"
[[ $(sql fitlix_api 'SELECT id, name, type, muscle_group, is_bodyweight FROM exercises.exercises ORDER BY id') == "$catalog" ]]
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
forbidden 'UPDATE exercises.shared_favorites SET owner_id = 1'
forbidden 'UPDATE exercises.shared_notes SET owner_id = 1'
forbidden 'UPDATE exercises.shared_notes SET exercise_id = 1'
forbidden 'UPDATE workouts.workout_exercises SET exercise_id = 1'
forbidden 'UPDATE workouts.workout_exercises SET workout_id = 1'
forbidden 'UPDATE workouts.repeat_blocks SET duration_minutes = 2'
forbidden 'UPDATE workouts.repeat_sets SET reps = 2'
forbidden 'UPDATE workouts.workout_sets SET id = gen_random_uuid()'
forbidden 'UPDATE workouts.workout_sets SET workout_id = 1'
forbidden 'UPDATE workouts.workout_sets SET block_id = gen_random_uuid()'
forbidden 'UPDATE workouts.workout_cardio_results SET workout_id = 1'
forbidden 'UPDATE workouts.workout_cardio_results SET block_id = gen_random_uuid()'
for invalid in '0,NULL,false' '1,0,false' 'NULL,1,true'; do
    if output=$(sql fitlix_api "INSERT INTO workouts.workout_cardio_results
        (workout_id,block_id,duration_minutes,distance_meters,completed)
        VALUES (0,gen_random_uuid(),$invalid)" 2>&1); then exit 1; fi
    [[ $output == *'violates check constraint'* ]]
done
for invalid in '0,NULL,NULL,false' '1,-1,NULL,false' '1,NULL,0,false' '1,NULL,NULL,true'; do
    if output=$(sql fitlix_api "INSERT INTO workouts.workout_sets
        (workout_id,block_id,id,position,weight_grams,reps,completed)
        VALUES (0,gen_random_uuid(),gen_random_uuid(),$invalid)" 2>&1); then exit 1; fi
    [[ $output == *'violates check constraint'* ]]
done
forbidden 'UPDATE workouts.workouts SET owner_id = 1'
forbidden 'UPDATE workouts.workouts SET started_at = now()'
forbidden 'UPDATE workouts.workouts SET utc_offset_minutes = 0'
sql fitlix_api "UPDATE workouts.workouts SET status = 'completed' WHERE false"
forbidden "INSERT INTO workouts.workouts(owner_id, status) VALUES (1, 'completed')"
forbidden "INSERT INTO workouts.workouts(owner_id, active_workout_id) VALUES (1, 2)"
forbidden "INSERT INTO workouts.plans(owner_id, status) VALUES (1, 'completed')"
forbidden "UPDATE workouts.plans SET status = 'active' WHERE false"
forbidden 'UPDATE workouts.workouts SET plan_request_id = gen_random_uuid()'
forbidden 'DELETE FROM workouts.plans WHERE false'
forbidden 'UPDATE workouts.plan_set_goals SET id = gen_random_uuid()'
for table in plan_set_goals plan_cardio_goals; do
    forbidden "UPDATE workouts.$table SET workout_id = 1"
    forbidden "UPDATE workouts.$table SET block_id = gen_random_uuid()"
done
for invalid in '0,NULL,NULL' '1,-1,NULL' '1,NULL,0'; do
    if output=$(sql fitlix_api "INSERT INTO workouts.plan_set_goals
        (workout_id,block_id,id,position,weight_grams,reps)
        VALUES (0,gen_random_uuid(),gen_random_uuid(),$invalid)" 2>&1); then exit 1; fi
    [[ $output == *'violates check constraint'* ]]
done
for invalid in '0,NULL' 'NULL,0'; do
    if output=$(sql fitlix_api "INSERT INTO workouts.plan_cardio_goals
        (workout_id,block_id,duration_minutes,distance_meters)
        VALUES (0,gen_random_uuid(),$invalid)" 2>&1); then exit 1; fi
    [[ $output == *'violates check constraint'* ]]
done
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
if output=$(sql fitlix_migrator "INSERT INTO exercises.exercises(name, type, is_bodyweight) VALUES ('Тест', 'cardio', true)" 2>&1); then exit 1; fi
[[ $output == *'violates check constraint "exercises_bodyweight_check"'* ]]
echo 'Общий каталог доступен только для чтения. У 65 силовых упражнений есть группа мышц, у 15 из них есть метка «Свой вес». У 8 кардиоупражнений нет группы и метки.'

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
"${stack[@]}" exec -T -e FITLIX_TEST_POSTGRES=1 api go test -count=1 -run '^Test(Identity|AccountDeletion|Isolation|Exercises|Workouts|PlanStart|Repeat|Previous|History|Overview)Postgres$' ./tests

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
for invalid in "'planned',now(),NULL" "'planned',NULL,0" "'planned',now(),0" "'active',NULL,0" "'completed',now(),NULL" "'started_plan',NULL,NULL"; do
    if output=$(sql fitlix_migrator "INSERT INTO workouts.workouts
        (owner_id,workout_date,status,started_at,utc_offset_minutes)
        VALUES ($other,current_date,$invalid)" 2>&1); then exit 1; fi
    [[ $output == *'violates check constraint'* ]]
done
# Fail the final write of a mixed workout edit after updating the date and sets.
sql fitlix_migrator 'ALTER TABLE workouts.workout_cardio_results ADD CONSTRAINT rollback_probe CHECK (duration_minutes <> 2147483647)'
"${stack[@]}" exec -T -e FITLIX_TEST_POSTGRES=1 api go test -count=1 -run '^TestCalendarPostgres$' ./tests
sql fitlix_migrator 'ALTER TABLE workouts.workout_cardio_results DROP CONSTRAINT rollback_probe'

# Seed the archive test independently of the completion flow.
sql fitlix_migrator "WITH athlete AS (
    INSERT INTO identity.users(email) VALUES ('archive@example.com') RETURNING id
) INSERT INTO workouts.workouts(owner_id, workout_date, started_at, utc_offset_minutes, status)
  SELECT id, current_date, now(), 0, 'completed' FROM athlete"
"${stack[@]}" exec -T -e FITLIX_TEST_POSTGRES=1 api go test -count=1 -run '^TestArchiveHistoryPostgres$' ./tests
