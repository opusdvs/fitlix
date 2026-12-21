#!/usr/bin/python3 -I
"""Fixed VPS entrypoint. SSH supplies a run number, a revision and two digests."""
import fcntl
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import tempfile


def run(*args, capture=False, data=None):
    result = subprocess.run(args, check=True, input=data, text=True,
                            stdout=subprocess.PIPE if capture else None)
    if capture:
        return result.stdout.strip()


def parse(command):
    match = re.fullmatch(
        r"deploy ([1-9][0-9]{0,17}) ([0-9a-f]{40}) (sha256:[0-9a-f]{64}) (sha256:[0-9a-f]{64})\n",
        command,
    )
    if not match:
        raise ValueError("Invalid deployment request")
    number, sha, web, api = match.groups()
    return int(number), sha, {"web": web, "api": api}


def save(path, text):
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as tmp:
        tmp.write(text)
    os.replace(tmp.name, path)


def fetch(images, sha):
    lines = []
    for app, digest in images.items():
        ref = f"ghcr.io/opusdvs/fitlix-{app}@{digest}"
        run("docker", "pull", ref)
        labels = run("docker", "image", "inspect", "-f", "{{json .Config.Labels}}", ref, capture=True)
        if json.loads(labels).get("org.opencontainers.image.revision") != sha:
            raise ValueError("Image revision mismatch")
        lines.append(f"FITLIX_{app.upper()}_IMAGE={ref}\n")
    return "".join(lines)


class Release:
    def __init__(self, target):
        self.target = target
        self.project = "fitlix-" + target
        self.current = Path("images.env")
        self.static = Path("static" if target == "staging" else "../caddy/static")
        self.files = ["-f", "compose.yaml", "-f", "compose.app.yaml"]
        if target == "staging":
            self.files.extend(["-f", "compose.staging.yaml"])

    def compose(self, env, *args, **kwargs):
        return run("docker", "compose", "--progress", "plain", "-p", self.project,
                   "--env-file", ".env", "--env-file", str(env), *self.files, *args, **kwargs)

    def migrate(self, env):
        self.compose(env, "config", "--quiet")
        self.compose(env, "run", "--rm", "--no-deps", "--pull", "never", "-T", "migrate", "up")

    def activate(self, env):
        self.compose(env, "up", "-d", "--no-deps", "--wait", "--wait-timeout", "120",
                     "--pull", "never", "api", "web")
        container = self.compose(env, "ps", "-q", "web", capture=True)
        image = run("docker", "inspect", "-f", "{{.Image}}", container, capture=True)
        if not re.fullmatch("sha256:[0-9a-f]{64}", image):
            raise ValueError("Invalid image ID")
        directory = self.static / image.removeprefix("sha256:")
        with tempfile.TemporaryDirectory(dir=self.static) as tmp:
            assets = Path(tmp) / "assets"
            if not directory.exists():
                assets.mkdir()
                self.compose(env, "cp", "web:/app/.next/static/.", str(assets))
                assets.rename(directory)
            link = Path(tmp) / "current"
            link.symlink_to(directory.name)
            link.replace(self.static / "current")

    def request(self, path):
        args = ["curl", "-q", "-fsS", "--max-time", "12", "--retry", "2", "--config", "-"]
        config = ""
        if self.target == "staging":
            password = Path("proxy-password").read_text().strip()
            if not re.fullmatch("[0-9a-f]{40}", password):
                raise ValueError("Invalid proxy configuration")
            config = f'user = "staging:{password}"\n'
            args += ["--resolve", "staging.fitlix.ru:443:127.0.0.1", "https://staging.fitlix.ru" + path]
        else:
            args += ["-H", "Host: production.localhost", "http://127.0.0.1:8080" + path]
        return run(*args, data=config, capture=True)

    def check(self):
        html = self.request("/")
        # Images from before M7 served the status page at / and may be restored on rollback.
        healthy = "<h1>Все сервисы доступны</h1>"
        if healthy in html:
            status = html
        else:
            if "<h1>Дневник тренировок</h1>" not in html or 'href="/login"' not in html:
                raise RuntimeError("Public page check failed")
            status = self.request("/status")
        if healthy not in status or "Проверено на сервере" not in status:
            raise RuntimeError("SSR check failed")
        asset = re.search(r"/_next/static/[a-zA-Z0-9._/-]+\.css", html)
        if not asset or ".." in asset[0]:
            raise RuntimeError("Missing or invalid CSS path")
        css = (self.static / "current" / asset[0].removeprefix("/_next/static/")).read_text()
        if not css.strip() or self.request(asset[0]) != css.strip():
            raise RuntimeError("CSS check failed")
        if json.loads(self.request("/api/v1/health")) != {"status": "ok"}:
            raise RuntimeError("API check failed")

    def install(self, candidate):
        old = self.current.read_text() if self.current.exists() else None
        with tempfile.TemporaryDirectory(dir=".") as tmp:
            env = Path(tmp) / "candidate.env"
            save(env, candidate)
            self.migrate(env)
            try:
                self.activate(env)
                self.check()
                # RC and main can point to the same pair. Keep the last distinct pair.
                if old is not None and old.splitlines()[-2:] != candidate.splitlines()[-2:]:
                    save(Path("previous.env"), old)
                env.replace(self.current)
            except Exception:
                if old is None:
                    print("No previous pair. Manual recovery required.", file=sys.stderr)
                else:
                    print("Restoring previous compatible image pair", file=sys.stderr)
                    self.activate(self.current)
                    self.check()
                    print("Rollback verified", file=sys.stderr)
                raise

    def deploy(self, command):
        number, sha, digests = parse(command)
        old = self.current.read_text() if self.current.exists() else ""
        last = re.search(r"^# run=(\d+) ", old, re.MULTILINE)
        if last and number < int(last[1]):
            print("Skipped an older run")
            return
        candidate = f"# run={number} sha={sha}\n" + fetch(digests, sha)
        if last and number == int(last[1]) and candidate != old:
            raise ValueError("Run already deployed with different images")
        self.install(candidate)
        print(f"Verified {self.target} {number} {sha}")


if __name__ == "__main__":
    if os.geteuid() or sys.argv[1:] not in (["staging"], ["production"]):
        sys.exit(64)
    os.umask(0o077)
    signal.signal(signal.SIGHUP, signal.SIG_IGN)
    release = Release(sys.argv[1])
    os.chdir("/opt/fitlix/" + release.target)
    if "COMPOSE_PROJECT_NAME=" + release.project not in Path(".env").read_text().splitlines():
        sys.exit("Wrong project")
    with open(f"/run/lock/{release.project}.lock", "a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        try:
            release.deploy(sys.stdin.read(256))
        except ValueError as error:
            sys.exit(str(error))
