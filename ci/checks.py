"""Read-only checks shared by Lefthook, local suites and GitHub Actions."""

import ast
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

import yaml


def run(*args, cwd=None, **options):
    print("+", *args[:6], "…" if len(args) > 6 else "", flush=True)
    # Git input belongs to the dispatcher. Ansible rejects Lefthook’s non-blocking descriptor.
    subprocess.run(args, cwd=cwd, stdin=subprocess.DEVNULL, check=True, **options)


def message(text, commit=""):
    subject = next((line for line in text.splitlines() if line.strip() and not line.startswith("#")), "")
    conventional = (
        r"(?:feat|fix|refactor|perf|test|docs|style|build|ci|chore|revert)(?:\([^()\s]+\))?!?: \S.*"
    )
    automatic = r'(?:Merge (?:branch|branches|pull request|remote-tracking branch|tag|commit) .+|Revert ".+"|(?:fixup|squash|amend)! .+)'
    if not re.fullmatch(f"{conventional}|{automatic}", subject):
        sys.exit(f"{commit} Conventional Commits — пример: feat(workouts): FQ-601 add workout templates")


def safety(base, files, changed):
    for path in files:
        file = base / path
        parts = path.lower().split("/")
        name = parts[-1]
        if (
            name != ".env.example"
            and re.match(r"\.env(?:$|\.)", name)
            or re.search(r"\.tfstate(?:\.|$)|\.tf(?:vars(?:\.json)?|plan)$", name)
            or re.search(
                r"(?:^|[_.-])(?:credentials?|service[-_]?account|storage[-_]?state)(?:[_.-]|$)", name
            )
            or name
            in {"id_rsa", "id_ed25519", "id_ecdsa", "id_dsa", ".netrc", "tfplan", "keystore.properties"}
            or name.endswith((".key", ".pem", ".p12", ".pfx", ".jks", ".keystore"))
            or {".auth", ".ssh", ".aws", ".terraform"} & set(parts)
        ):
            sys.exit(f"{path}: приватный файл или состояние")
        if (
            {
                "node_modules",
                ".tools",
                ".next",
                "build",
                "dist",
                "coverage",
                ".gradle",
                "out",
                "test-results",
                "playwright-report",
                ".playwright-cli",
                "__pycache__",
            }
            & set(parts[:-1])
            or name.endswith((".apk", ".aab", ".class", ".pyc", ".tsbuildinfo", ".exe", ".o"))
            or path in {"web/next-env.d.ts", "api/api"}
        ):
            sys.exit(f"{path}: артефакт сборки")
        if file.is_symlink():
            sys.exit(f"{path}: проверьте символическую ссылку")
        if file.stat().st_size > 5 * 1024 * 1024:
            sys.exit(f"{path}: файл больше 5 MiB")
        data = file.read_bytes()
        if re.search(rb"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----", data):
            sys.exit(f"{path}: приватный ключ")
        if not data or b"\0" in data or path not in changed:
            continue
        if b"\r" in data or not data.endswith(b"\n"):
            sys.exit(f"{path}: используйте LF, в том числе в конце файла")
        for i, line in enumerate(data.split(b"\n"), 1):
            if line.endswith((b" ", b"\t")):
                sys.exit(f"{path}:{i}: пробел в конце строки")
            if re.match(rb"^(?:<{7}|>{7}|={7}|[|]{7})(?: |$)", line):
                sys.exit(f"{path}:{i}: маркер конфликта")


def secrets(mode, *args):
    run("gitleaks", mode, "--redact", "--verbose", "--no-banner", "--ignore-gitleaks-allow", *args)


def web_modules():
    modules = Path("web/node_modules").resolve()
    if not (modules / ".bin/eslint").is_file():
        sys.exit("Нет зависимостей web. Выполните (cd web && pnpm install --frozen-lockfile)")
    return modules


def staged_web(base, files):
    paths = [
        p[4:]
        for p in files
        if p.startswith("web/")
        and p != "web/src/shared/api/schema.d.ts"
        and p.endswith((".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".css"))
    ]
    if not paths:
        return
    web = base / "web"
    (web / "node_modules").symlink_to(web_modules())
    run("node_modules/.bin/prettier", "--check", "--", *paths, cwd=web)
    code = [p for p in paths if not p.endswith(".css")]
    if code:
        run("node_modules/.bin/eslint", "--max-warnings", "0", "--", *code, cwd=web)


def staged_api(base, files):
    paths = [p[4:] for p in files if p.startswith("api/") and p.endswith(".go")]
    api = base / "api"
    if paths:
        unformatted = subprocess.check_output(["gofmt", "-l", "--", *paths], cwd=api, text=True)
        if unformatted:
            sys.exit("gofmt: " + unformatted)
    packages = sorted({"./" + str(Path(p).parent) for p in paths})
    if {"api/go.mod", "api/go.sum"} & set(files):
        packages = ["./..."]
    if packages:
        run(
            "go",
            "vet",
            "-mod=readonly",
            *packages,
            cwd=api,
            env={**os.environ, "GOPROXY": "off", "GOTOOLCHAIN": "local"},
        )


def invalid_constant(value):
    raise ValueError(f"Недопустимое значение JSON: {value}")


def web_current(base):
    try:
        manifest = json.loads((base / "web/package.json").read_bytes())
        lock = list(yaml.safe_load_all((base / "web/pnpm-lock.yaml").read_bytes()))[-1]
        installed = yaml.safe_load(Path("web/node_modules/.pnpm/lock.yaml").read_bytes())
        if any(lock.get(key) != installed.get(key) for key in ("importers", "snapshots")):
            return False
        for group in ("dependencies", "devDependencies"):
            pinned = lock["importers"]["."].get(group, {})
            if {k: v["specifier"] for k, v in pinned.items()} != manifest.get(group, {}):
                return False
        return True
    except (OSError, KeyError, ValueError, yaml.YAMLError, IndexError, AttributeError):
        return False


def infrastructure(base, files, validate=False):
    for path in files:
        file = base / path
        try:
            if path.endswith(".json"):
                data = json.loads(file.read_bytes(), parse_constant=invalid_constant)
                if isinstance(data, dict) and {"cookies", "origins"} <= data.keys():
                    sys.exit(f"{path}: Playwright storageState")
            elif path.endswith((".yml", ".yaml")):
                # Parse all documents (pnpm lockfile v12 has two), including custom Compose tags.
                list(yaml.compose_all(file.read_bytes(), Loader=yaml.BaseLoader))
            elif path.endswith(".py"):
                ast.parse(file.read_bytes(), path)
        except (ValueError, SyntaxError, yaml.YAMLError) as exc:
            sys.exit(f"{path}: {exc}")
    if "lefthook.yml" in files:
        run("lefthook", "validate", cwd=base)
    scripts = ["./" + p for p in files if p.endswith((".sh", ".bash"))]
    if scripts:
        run("shellcheck", "-P", "deploy", "-x", "-S", "warning", *scripts, cwd=base)
    workflows = [p for p in files if p.startswith(".github/workflows/") and p.endswith((".yaml", ".yml"))]
    if workflows:
        # actionlint 1.7.12 predates the concurrency queue option.
        run("actionlint", "-ignore", 'unexpected key "queue" for "concurrency" section', *workflows, cwd=base)
    dockerfiles = [
        "./" + p for p in files if Path(p).name.startswith("Dockerfile") or p.endswith(".dockerfile")
    ]
    if dockerfiles:
        run("hadolint", *dockerfiles, cwd=base)
    if any(re.match(r"(docker-)?compose([.-].*)?\.ya?ml$", Path(p).name) for p in files):
        run("bash", "ci/infra.sh", "compose", cwd=base)
    tf = ["./" + p for p in files if p.endswith((".tf", ".tfvars"))]
    if tf:
        run("terraform", "fmt", "-check", *tf, cwd=base, env={**os.environ, "CHECKPOINT_DISABLE": "1"})
    if validate and any(
        p.startswith("deploy/terraform/") and p.endswith((".tf", ".tf.json", ".terraform.lock.hcl"))
        for p in files
    ):
        folder = base / "deploy/terraform"
        cache = Path.cwd() / ".tools/terraform-cache"
        cache.mkdir(exist_ok=True)
        env = {**os.environ, "CHECKPOINT_DISABLE": "1", "TF_PLUGIN_CACHE_DIR": str(cache)}
        run("terraform", "init", "-backend=false", "-input=false", "-lockfile=readonly", cwd=folder, env=env)
        # main.tf reads the second field of the admin public key even during static validation.
        with tempfile.TemporaryDirectory() as home:
            public_key = Path(home) / ".ssh/id_ed25519.pub"
            public_key.parent.mkdir()
            public_key.write_text("ssh-ed25519 validation-only\n")
            run("terraform", "validate", cwd=folder, env={**env, "HOME": home})
    ansible = base / "deploy/ansible"
    touched = [p for p in files if p.startswith("deploy/ansible/") and not p.endswith(".md")]
    if touched:
        # ansible-lint runs ansible-playbook --syntax-check for every supplied playbook.
        targets = {p.name for p in ansible.glob("*.y*ml")}
        targets.update(
            str(Path(p).relative_to("deploy/ansible")) for p in touched if p.endswith((".yml", ".yaml"))
        )
        run(
            "ansible-lint",
            "--offline",
            "--profile",
            "basic",
            *sorted(targets),
            cwd=ansible,
            env={**os.environ, "ANSIBLE_ROLES_PATH": str(ansible / "roles")},
        )
