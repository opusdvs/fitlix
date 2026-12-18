"""Run from work with admin SSH only. Never expose fault injection to the CI key."""
import fcntl
import os
from pathlib import Path
import runpy
import subprocess
import sys

if os.geteuid() or sys.argv[1:] != ["--rehearse"]:
    sys.exit(64)
os.umask(0o077)
os.chdir("/opt/fitlix/staging")
lock = open("/run/lock/fitlix-staging.lock", "a")
fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
release = runpy.run_path("/usr/local/sbin/fitlix-release")
Release = release["Release"]
run = release["run"]


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def snapshot():
    return (
        run("docker", "inspect", "-f", "{{.Id}} {{.State.StartedAt}}",
            "fitlix-production-postgres-1", "fitlix-caddy-caddy-1", capture=True),
        run("sha256sum", "../production/.env", "../caddy/Caddyfile", capture=True),
        run("docker", "exec", "fitlix-staging-postgres-1", "psql", "-XAt", "-U", "postgres",
            "-d", "fitlix", "-c", "SELECT * FROM migrations.goose_db_version ORDER BY id", capture=True),
        run("docker", "inspect", "-f", "{{.Image}}",
            "fitlix-staging-web-1", "fitlix-staging-api-1", capture=True),
        Path("images.env").read_bytes(),
        Path("static/current").readlink(),
    )


class SmokeFailure(Release):
    failed = False

    def check(self):
        super().check()
        if not self.failed:
            self.failed = True
            raise RuntimeError("Simulated smoke failure")


class MigrationFailure(Release):
    def migrate(self, env):
        self.compose(env, "run", "--rm", "--no-deps", "--pull", "never", "-T",
                     "-e", "PGPASSWORD=invalid-for-rehearsal", "migrate", "up")


app = Release("staging")
require("COMPOSE_PROJECT_NAME=fitlix-staging" in Path(".env").read_text().splitlines(), "Wrong project")
app.check()
before = snapshot()
previous = Path("previous.env").read_text()
require(previous.splitlines()[-2:] != app.current.read_text().splitlines()[-2:], "Need two distinct pairs")
containers = app.compose(app.current, "ps", "-q", capture=True)
try:
    MigrationFailure("staging").install(app.current.read_text())
except subprocess.CalledProcessError:
    require(app.compose(app.current, "ps", "-q", capture=True) == containers, "Containers changed")
    require(snapshot() == before, "State changed after migration failure")
else:
    sys.exit("Expected a failed migration")

# The alternate pair is used only for application startup, never for migrating the database.
class Alternate(SmokeFailure):
    def migrate(self, env):
        super().migrate(self.current)

try:
    Alternate("staging").install(previous)
except RuntimeError as error:
    if str(error) != "Simulated smoke failure":
        raise
else:
    sys.exit("Expected a failed smoke test")
app.check()
require(snapshot() == before, "Rollback did not restore the expected state")
print("Staging restored. Migration history and production baseline preserved.")
