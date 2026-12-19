"""Проверка на VPS через verify-staging.sh. Содержимое секретов остаётся на VPS."""
import errno
import fcntl
import json
import os
from pathlib import Path
import socket
import subprocess
import sys


def run(*args):
    return subprocess.check_output(args, text=True).strip()


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def inspect(name):
    return json.loads(run("docker", "inspect", name))[0]


def check_db_access(container, ip, expected):
    # Только сетевое пространство процесса. Не устанавливаем инструменты в образ.
    pid = container["State"]["Pid"]
    with open("/proc/self/ns/net", "rb") as original, open(f"/proc/{pid}/ns/net", "rb") as target:
        os.setns(target.fileno(), os.CLONE_NEWNET)
        try:
            with socket.create_connection((ip, 5432), timeout=3):
                result = "open"
        except TimeoutError:
            result = "closed"
        except OSError as error:
            if error.errno not in (errno.ENETUNREACH, errno.EHOSTUNREACH, errno.ECONNREFUSED):
                raise
            result = "closed"
        finally:
            os.setns(original.fileno(), os.CLONE_NEWNET)
    require(result == expected, f"Неверный доступ к БД из {container['Name']}")


def sql(query):
    return run("docker", "exec", "fitlix-staging-postgres-1", "psql", "-XAt",
               "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "fitlix", "-c", query)


root = Path("/opt/fitlix")
stage = root / "staging"
project = "fitlix-staging"
app = project + "_app"
db = project + "_database"
mail = project + "_mail"
volume = project + "_postgres_data"
prod_db = "fitlix-production_database"
require(sys.argv[1:] in (["--check"], ["--reset-test-db"]), "Неизвестный режим")
require(stage.resolve() == stage, "Неверный каталог staging")
require("COMPOSE_PROJECT_NAME=" + project in (stage / ".env").read_text().splitlines(),
        "Неверный проект")
lock = open("/run/lock/fitlix-staging.lock", "a")
fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)

prod = inspect("fitlix-production-postgres-1")
prod_ip = prod["NetworkSettings"]["Networks"][prod_db]["IPAddress"]
pg = inspect("fitlix-staging-postgres-1")
test_ip = pg["NetworkSettings"]["Networks"][db]["IPAddress"]
require(prod_ip and test_ip and prod_ip != test_ip, "Проверьте сети БД")
require(inspect(db)["Internal"] and inspect(prod_db)["Internal"], "Сеть БД не закрыта")
proxy_networks = inspect("fitlix-caddy-caddy-1")["NetworkSettings"]["Networks"]
require(set(proxy_networks) == {app, mail, "fitlix-production_app"}, "Неверные сети Caddy")
proxy = proxy_networks[app]["IPAddress"]
check_db_access(prod, prod_ip, "open")


def passwords(directory):
    path = directory / ".env"
    require(path.stat().st_uid == 0 and path.stat().st_mode & 0o777 == 0o600, "Права .env")
    values = dict(line.split("=", 1) for line in path.read_text().splitlines()
                  if "=" in line and not line.lstrip().startswith("#"))
    keys = ["POSTGRES_PASSWORD", "FITLIX_DB_PASSWORD"]
    # До первого обновления production там остаётся исходная пара секретов.
    if directory == stage or "FITLIX_MIGRATOR_PASSWORD" in values:
        keys.append("FITLIX_MIGRATOR_PASSWORD")
    if directory == stage or "FITLIX_CODE_KEY" in values:
        keys.append("FITLIX_CODE_KEY")
    secrets = {key: values[key] for key in keys}
    require(len(set(secrets.values())) == len(keys) and all(secrets.values()), "Проверьте секреты стенда")
    if directory == stage:
        require(not values.get("SMTP_PASSWORD"), "На staging не нужен пароль SMTP")
    if values.get("SMTP_PASSWORD"):
        secrets["SMTP_PASSWORD"] = values["SMTP_PASSWORD"]
    return secrets


protected = set(passwords(root / "production").values())
stage_secrets = passwords(stage)
require(protected.isdisjoint(stage_secrets.values()), "Секреты стендов должны быть разными")

# Одноразовый контейнер уже удалён. Проверяем его итоговую конфигурацию без вывода секретов.
services = json.loads(run(
    "docker", "compose", "--project-directory", str(stage), "-p", project,
    "--env-file", str(stage / ".env"), "--env-file", str(stage / "images.env"),
    "-f", str(stage / "compose.yaml"), "-f", str(stage / "compose.app.yaml"),
    "-f", str(stage / "compose.staging.yaml"), "--profile", "migration",
    "config", "--format", "json"))["services"]
job = services["migrate"]
require(set(job["networks"]) == {"database"} and not job.get("ports") and
        job["image"] == services["api"]["image"], "Проверьте сеть и образ мигратора")
require(job["environment"]["PGUSER"] == "fitlix_migrator" and
        job["environment"]["PGPASSWORD"] == stage_secrets["FITLIX_MIGRATOR_PASSWORD"] and
        all(secret not in str(job) for secret in protected | {stage_secrets["POSTGRES_PASSWORD"],
                                                             stage_secrets["FITLIX_DB_PASSWORD"],
                                                             stage_secrets["FITLIX_CODE_KEY"]}),
        "Проверьте доступ мигратора")

for target in [root / "production/.env", root / "caddy/.env", stage / ".env",
               root / "caddy/sites/staging.caddy", Path("/var/run/docker.sock")]:
    rc = subprocess.run(["runuser", "-u", project, "--", "test", "-r", target]).returncode
    require(rc == 1, f"Проверьте права на {target}")

mail_network = inspect(mail)
require(mail_network["Internal"] and
        {c["Name"] for c in mail_network["Containers"].values()} ==
        {"fitlix-caddy-caddy-1", "fitlix-staging-api-1", "fitlix-staging-mailpit-1"},
        "Проверьте изоляцию сети почты staging")
inbox = inspect("fitlix-staging-mailpit-1")
require(set(inbox["NetworkSettings"]["Networks"]) == {mail} and
        not inbox["HostConfig"]["PortBindings"] and inbox["State"]["Health"]["Status"] == "healthy" and
        inbox["HostConfig"]["Memory"] == 64 * 2**20 and inbox["HostConfig"]["NanoCpus"] == 100 * 10**6 and
        not inbox["Mounts"] and all(secret not in str(inbox["Config"])
                                   for secret in protected | set(stage_secrets.values())),
        "Проверьте изоляцию и лимиты Mailpit")
for service, networks, cpu, memory in [
    ("web", {app}, 300, 384), ("api", {app, db, mail}, 100, 128), ("postgres", {db}, 200, 256)
]:
    obj = inspect(f"{project}-{service}-1")
    require(obj["Config"]["Labels"]["com.docker.compose.project"] == project, service)
    require(obj["State"]["Health"]["Status"] == "healthy", service)
    require(set(obj["NetworkSettings"]["Networks"]) == networks, service)
    host = obj["HostConfig"]
    require(not host["PortBindings"] and not host["Privileged"], service)
    require(host["NanoCpus"] == cpu * 10**6 and host["Memory"] == memory * 2**20, service)
    require(all(secret not in str(obj["Config"]) for secret in protected), service)
    if service in ("web", "api"):
        config = obj["Config"]
        allowed = set()
        if service == "api":
            env = dict(item.split("=", 1) for item in config["Env"])
            require(env["PGUSER"] == "fitlix" and env["PGPASSWORD"] == stage_secrets["FITLIX_DB_PASSWORD"],
                    "Неверная роль или пароль API")
            require(env["FITLIX_MAIL_MODE"] == "capture" and not env.get("SMTP_PASSWORD") and
                    env["FITLIX_CODE_KEY"] == stage_secrets["FITLIX_CODE_KEY"], "Настройки почты staging")
            allowed.update((env["PGPASSWORD"], env["FITLIX_CODE_KEY"]))
        require(all(secret not in str(config) for secret in set(stage_secrets.values()) - allowed), service)
    for mount in obj["Mounts"]:
        require(service == "postgres" and (mount.get("Name") == volume or
                (mount["Source"] == str(stage / "init-db.sql") and not mount["RW"])),
                f"Непредусмотренное подключение в {service}")
    check_db_access(obj, prod_ip, "closed")
    if service != "postgres":
        check_db_access(obj, test_ip, "open" if service == "api" else "closed")
        status = run("nsenter", "-t", str(obj["State"]["Pid"]), "-n", "curl", "-sS",
                     "--max-time", "5", "-o", "/dev/null", "-w", "%{http_code}",
                     "-H", "Host: production.localhost", f"http://{proxy}/")
        require(status == "403", "Доступен локальный маршрут production")

require(any(m.get("Name") == volume for m in pg["Mounts"]), "Неверный том PostgreSQL")
labels = json.loads(run("docker", "volume", "inspect", volume))[0]["Labels"]
require(labels["com.docker.compose.project"] == project and
        labels["com.docker.compose.volume"] == "postgres_data", "Чужой том")
print("Сети, том, пароли, права доступа, порты и лимиты staging проверены.", flush=True)

if sys.argv[1] == "--reset-test-db":
    before = sql("SELECT system_identifier FROM pg_control_system()")
    require(before.isdigit(), "Нет идентификатора тестовой БД")
    sql("CREATE TABLE staging_reset_probe (id int); INSERT INTO staging_reset_probe VALUES (42)")
    require(sql("SELECT id FROM staging_reset_probe") == "42", "Нет контрольной записи")
    subprocess.run(["docker", "compose", "-p", project, "--env-file", ".env",
                    "--env-file", "images.env", "-f", "compose.yaml", "-f", "compose.app.yaml",
                    "-f", "compose.staging.yaml", "down"], cwd=stage, check=True)
    subprocess.run(["docker", "volume", "rm", volume], check=True)
    lock.close()
    subprocess.run(["/usr/local/sbin/fitlix-update-staging"], check=True)
    require(sql("SELECT system_identifier FROM pg_control_system()") != before and
            sql("SELECT to_regclass('public.staging_reset_probe') IS NULL") == "t",
            "Тестовая БД не сброшена")
    print("Том staging пересоздан, контрольная запись удалена.")

require(sql("""
    SELECT count(*) FROM pg_namespace
    WHERE nspname IN ('identity', 'exercises', 'workouts')
      AND pg_get_userbyid(nspowner) = 'fitlix_migrator'
      AND has_schema_privilege('fitlix', oid, 'USAGE')
      AND NOT has_schema_privilege('fitlix', oid, 'CREATE')
""") == "3", "Проверьте схемы модулей")
require(sql("""
    SELECT count(*) = 1 AND NOT has_schema_privilege('fitlix', 'migrations', 'USAGE')
      AND NOT has_database_privilege('fitlix', 'fitlix', 'CREATE')
      AND NOT pg_has_role('fitlix', 'fitlix_migrator', 'MEMBER')
    FROM migrations.goose_db_version WHERE version_id = 1 AND is_applied
""") == "t", "Проверьте миграции и права API")
print("Начальная миграция и разделение прав API и мигратора проверены.")
