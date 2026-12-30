"""Select Git snapshots and dispatch checks. Always invoke from the repository root."""

import json
import os
import re
import shutil
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import subprocess
import sys
import tempfile

ALL = {"api", "web", "android", "infra", "tests"}
ROOT = Path.cwd()
TOOLS = ROOT / ".tools"
VENV = TOOLS / "venv"
if not (VENV / "bin/python").exists():
    sys.exit("Установите инструменты: python3 ci/bootstrap.py")
if Path(sys.prefix).resolve() != VENV.resolve():
    os.execv(VENV / "bin/python", [str(VENV / "bin/python"), "-B", *sys.argv])
os.environ["PATH"] = os.pathsep.join([str(TOOLS / "bin"), str(VENV / "bin"), os.environ["PATH"]])

sys.dont_write_bytecode = True
import checks


def git(*args):
    return subprocess.check_output(["git", *args]).decode(errors="surrogateescape").rstrip("\n")


def diff(*refs, deleted=False):
    flags = [] if deleted else ["--diff-filter=ACMT"]
    return git("diff", "-z", "--name-only", "--no-renames", *flags, *refs, "--").split("\0")[:-1]


def staged(job):
    files = diff("--cached")
    if not files:
        return
    if job == "secrets":
        checks.secrets("git", "--pre-commit", "--staged")
        return
    with tempfile.TemporaryDirectory() as tmp:
        base = Path(tmp)
        git("-c", "core.autocrlf=false", "checkout-index", "--all", f"--prefix={tmp}/")
        if "lefthook.yml" in files and job == "infra":
            init_snapshot(base)
        if job == "safety":
            checks.safety(base, files, set(files))
        elif job == "web":
            checks.staged_web(base, files)
        elif job == "api":
            checks.staged_api(base, files)
        elif job == "infra":
            checks.infrastructure(base, files)


def dependency_status(touched):
    if "web/package.json" in touched or "web/pnpm-lock.yaml" in touched:
        return "актуальны" if checks.web_current(ROOT) else "устарели или не установлены"
    if "api/go.mod" in touched or "api/go.sum" in touched:
        if shutil.which("go") and Path("api/go.mod").exists():
            result = subprocess.run(
                ["go", "list", "-mod=readonly", "-deps", "./..."],
                cwd="api",
                env={**os.environ, "GOPROXY": "off", "GOTOOLCHAIN": "local"},
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            return "доступны в кеше" if result.returncode == 0 else "требуют обновления"
    return "требуют сверки"


def merged():
    files = diff("ORIG_HEAD", "HEAD", deleted=True)
    for path in files:
        if (path.startswith("api/migrations/") and Path(path).exists()) or Path(path).name == ".env.example":
            print(f"Проверьте изменения: {path}")
    for dependencies, command in [
        ({"web/package.json", "web/pnpm-lock.yaml"}, "cd web && pnpm install --frozen-lockfile"),
        ({"api/go.mod", "api/go.sum"}, "cd api && go mod download"),
        (
            {
                "android/gradle/libs.versions.toml",
                "android/app/build.gradle.kts",
                "android/build.gradle.kts",
                "android/gradle/wrapper/gradle-wrapper.properties",
            },
            "cd android && ./gradlew dependencies",
        ),
        ({"ci/tools.sha256", "ci/requirements.txt", "lefthook.yml"}, "python3 ci/bootstrap.py"),
        (
            {"deploy/terraform/.terraform.lock.hcl"},
            "terraform -chdir=deploy/terraform init -backend=false -lockfile=readonly",
        ),
    ]:
        touched = dependencies.intersection(files)
        if touched:
            print(
                f"Зависимости {', '.join(sorted(touched))} {dependency_status(touched)}. Обновление: {command}"
            )


def init_snapshot(base):
    # Lefthook validates only inside a Git repository. Never inherit the caller's index.
    for key in git("rev-parse", "--local-env-vars").splitlines():
        os.environ.pop(key, None)
    checks.run("git", "init", "-q", base)


def working_files():
    return [
        p
        for p in git("ls-files", "-z", "-co", "--exclude-standard").split("\0")[:-1]
        if Path(p).is_file() or Path(p).is_symlink()
    ]


def components(paths):
    result = set()
    for path in paths:
        if path.endswith(".md") or path.startswith("docs/"):
            continue
        top = path.split("/")[0]
        if top in {"api", "web", "android"}:
            result.add(top)
        elif top == "contracts":
            result.update({"api", "web", "android"})
        elif top in {"deploy", ".github", "compose.yaml", "Caddyfile", ".env.example"}:
            result.add("infra")
        elif path in {"ci/web.sh", "ci/api.sh"}:
            result.add(Path(path).stem)
        elif top == "ci" and path.endswith((".sh", ".yaml", ".yml")):
            result.add("infra")
        else:
            return ALL
    return result


def web(base, mode):
    modules = checks.web_modules()
    if not checks.web_current(base):
        sys.exit("Зависимости web устарели. Выполните (cd web && pnpm install --frozen-lockfile)")
    # Next's standalone build cannot follow a node_modules symlink outside the project.
    checks.run("cp", "-R", modules, base / "web/node_modules")
    checks.run("ci/web.sh", mode, cwd=base)


def android(base, mode):
    tasks = ["testDebugUnitTest", "lintDebug"]
    if mode != "fast":
        tasks += ["assembleDebug", "compileDebugAndroidTestKotlin"]
    if mode == "full":
        tasks += [
            "assembleStage",
            "assembleRelease",
            "testStageUnitTest",
            "testReleaseUnitTest",
            "lintStage",
            "lintRelease",
        ]
    env = os.environ.copy()
    properties = ROOT / "android/local.properties"
    if properties.exists():
        sdk = re.search(r"^sdk.dir=(.+)$", properties.read_text(), re.M)
        if sdk:
            env.setdefault("ANDROID_HOME", sdk.group(1))
    checks.run(
        "./gradlew",
        *tasks,
        "--build-cache",
        "--max-workers=2",
        "--continue",
        "-Pkotlin.compiler.execution.strategy=in-process",
        cwd=base / "android",
        env=env,
    )


def suite(base, mode, files, changed, selected):
    print(f"{mode}: {', '.join(sorted(selected)) or 'files only'}", flush=True)
    targets = [p for p in files if p in changed] if mode == "push" else files
    checks.safety(base, targets, changed)
    jobs = []
    with ThreadPoolExecutor(max_workers=3) as pool:
        if mode != "push":
            # Only the isolated copy of non-ignored files, before adding tool/dependency directories.
            checks.secrets("dir", str(base))
        if "api" in selected:
            jobs.append(pool.submit(checks.run, "ci/api.sh", mode, cwd=base))
        if "web" in selected:
            jobs.append(pool.submit(web, base, mode))
        if "tests" in selected:
            (base / ".tools").symlink_to(TOOLS)
            tests = ["discover", "-s", "ci"] if mode != "fast" else ["ci.test_workflow", "ci.test_release"]
            jobs.append(pool.submit(checks.run, sys.executable, "-B", "-m", "unittest", *tests, cwd=base))
        jobs.append(pool.submit(checks.infrastructure, base, targets, mode != "fast"))
        if mode in {"full", "infra"}:
            jobs.append(pool.submit(checks.run, "ci/infra.sh", "caddy", cwd=base))
        if mode == "full":
            jobs.append(pool.submit(checks.run, "api/tests/migrations.sh", cwd=base))
        for job in jobs:
            job.result()
    # Do not compete with Next.js for memory on headless development machines.
    if "android" in selected:
        android(base, mode)


def local(mode):
    files = working_files()
    changed = set(diff("HEAD")) | set(git("ls-files", "-oz", "--exclude-standard").split("\0"))
    selected = {"infra", "tests"} if mode == "infra" else ALL
    with tempfile.TemporaryDirectory() as tmp:
        base = Path(tmp)
        for path in files:
            (base / path).parent.mkdir(exist_ok=True, parents=True)
            shutil.copy2(path, base / path, follow_symlinks=False)
        init_snapshot(base)
        suite(base, mode, files, changed, selected)


def commit_range(commits):
    checks.secrets("git", f"--log-opts={commits}")
    for sha in git("rev-list", commits).splitlines():
        checks.message(git("show", "-s", "--format=%B", sha), sha[:12])


def tip_paths(tip):
    return set(git("diff-tree", "-z", "--root", "--no-commit-id", "-r", "--name-only", tip).split("\0"))


def push(remote=""):
    lines = [] if sys.stdin.isatty() else sys.stdin.read().splitlines()
    if not lines:
        return local("push-all")
    tips = {}
    for line in lines:
        fields = line.split()
        if len(fields) != 4 or not all(re.fullmatch("[0-9a-f]{40,64}", sha) for sha in fields[1::2]):
            return local("push-all")
        _, tip, _, old = fields
        if not tip.strip("0"):
            continue  # deletion
        tip = git("rev-parse", f"{tip}^{{commit}}")
        try:
            if old.strip("0"):
                # Compare the advertised trees, including removals on a non-fast-forward push.
                base = git("rev-parse", "--verify", f"{old}^{{commit}}")
            elif re.fullmatch(r"[a-zA-Z0-9_.-]+", remote):
                base = git("merge-base", tip, f"refs/remotes/{remote}/main")
            else:
                base = None
        except subprocess.CalledProcessError:
            base = None
        tips.setdefault(tip, set()).add(base)
    for tip, bases in tips.items():
        complete = None in bases
        files = git("ls-tree", "-rz", "--name-only", tip).split("\0")[:-1]
        paths = tip_paths(tip) if complete else {p for b in bases for p in diff(b, tip, deleted=True)}
        selected = ALL if complete else components(paths)
        if complete:
            print("Нет общей базы. Проверяем все компоненты.", flush=True)
        for b in bases:
            commit_range(f"{b}..{tip}" if b else f"{tip}^!")
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp) / "tree"
            base.mkdir()
            # A private index materializes the ref even if HEAD points to another branch.
            env = {**os.environ, "GIT_INDEX_FILE": str(Path(tmp) / "index")}
            subprocess.run(["git", "read-tree", tip], env=env, check=True)
            subprocess.run(
                ["git", "-c", "core.autocrlf=false", "checkout-index", "-a", f"--prefix={base}/"],
                env=env,
                check=True,
            )
            init_snapshot(base)
            suite(base, "push-all" if complete else "push", files, paths, selected)


def history(before=None, after=None):
    if not after:
        event = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text())
        if "pull_request" in event:
            pr = event["pull_request"]
            before, after = pr["base"]["sha"], pr["head"]["sha"]
        else:
            before, after = event.get("before"), event["after"]
            if event["ref"].startswith("refs/tags/"):
                before = None
    tip = git("rev-parse", "--verify", "--end-of-options", f"{after}^{{commit}}")
    if before and before.strip("0"):
        old = git("rev-parse", "--verify", "--end-of-options", f"{before}^{{commit}}")
        commits = f"{old}..{tip}"
        changed = set(diff(git("merge-base", old, tip), tip))
    else:
        commits = f"{tip}^!"
        changed = tip_paths(tip)
    commit_range(commits)
    # CI runs on the merge result for PRs. Verify whitespace on the incoming paths.
    checks.safety(ROOT, [p for p in changed if Path(p).is_file()], changed)


def main(action, *args):
    if action == "message":
        checks.message(Path(args[0]).read_text())
    elif action == "staged":
        staged(*args)
    elif action == "merged":
        merged()
    elif action == "history":
        history(*args)
    elif action == "push":
        push(*args)
    elif action in {"fast", "full", "infra"}:
        local(action)
    else:
        sys.exit(f"Unknown check: {action}")


if __name__ == "__main__":
    try:
        main(*sys.argv[1:])
    except subprocess.CalledProcessError as exc:
        sys.exit(f"Проверка {exc.cmd[0]} завершилась с кодом {exc.returncode}")
    except OSError as exc:
        sys.exit(f"{exc}. Проверьте зависимости и запустите python3 ci/bootstrap.py")
