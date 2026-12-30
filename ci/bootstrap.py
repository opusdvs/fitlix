"""Install checksum-pinned tools locally, without changing global Git or Python."""

import hashlib
import os
from pathlib import Path
import platform
import subprocess
import sys
import tarfile
import tempfile
from concurrent.futures import ThreadPoolExecutor

ROOT = Path(__file__).resolve().parents[1]
TOOLS = ROOT / ".tools"
BIN = TOOLS / "bin"
PYTHON = TOOLS / "venv/bin/python"
PIP = "https://files.pythonhosted.org/packages/3a/eb/fea4d1d51c49832120f7f285d07306db3960f423a2612c6057caf3e8196f/pip-26.1.1-py3-none-any.whl"
PIP_HASH = "99cb1c2899893b075ff56e4ed0af55669a955b49ad7fb8d8603ecdaf4ed653fb"


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest() if path.is_file() else ""


def download(url, sha, dest):
    if digest(dest) == sha:
        return
    with tempfile.NamedTemporaryFile(dir=TOOLS, delete=False) as tmp:
        path = Path(tmp.name)
    try:
        subprocess.run(["curl", "-fsSL", "--proto", "=https", "-o", path, url], check=True)
        if digest(path) != sha:
            sys.exit(f"SHA256 mismatch: {url}")
        path.replace(dest)
    finally:
        path.unlink(missing_ok=True)


def install(item):
    sha, url = item
    name = url.split("/")[-1]
    tool = name.split("_")[0].split("-")[0]
    archive = TOOLS / name
    download(url, sha, archive)
    target = BIN / tool
    if name.endswith(".tar.gz"):
        with tarfile.open(archive) as tar:
            (member,) = [m for m in tar if m.isfile() and Path(m.name).name == tool]
            target.write_bytes(tar.extractfile(member).read())
    else:
        target.write_bytes(archive.read_bytes())
    target.chmod(0o755)
    print(f"Installed {name}", flush=True)


def main():
    if sys.version_info < (3, 12):
        sys.exit("Python 3.12+ required")
    os_names = {"Linux": ("linux",), "Darwin": ("darwin", "macos")}
    cpu = {"x86_64": ("x86_64", "amd64", "x64"), "arm64": ("arm64", "aarch64")}
    systems = os_names.get(platform.system(), ())
    archs = cpu.get(platform.machine().replace("aarch64", "arm64"), ())
    assets = [line.split() for line in (ROOT / "ci/tools.sha256").read_text().splitlines()]
    selected = [
        (s, u) for s, u in assets if any(x in u.lower() for x in systems) and any(x in u for x in archs)
    ]
    if len(selected) != 5:
        sys.exit(f"Unsupported platform: {platform.system()} {platform.machine()}")
    BIN.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=5) as pool:
        list(pool.map(install, selected))
    # Ubuntu can ship venv without ensurepip. Use the same verified pip on both platforms.
    pip = TOOLS / "pip.whl"
    download(PIP, PIP_HASH, pip)
    subprocess.run([sys.executable, "-m", "venv", "--without-pip", TOOLS / "venv"], check=True)
    subprocess.run(
        [PYTHON, "-m", "pip", "install", "--disable-pip-version-check", "-r", ROOT / "ci/requirements.txt"],
        env={**os.environ, "PYTHONPATH": str(pip)},
        check=True,
    )
    if "--tools-only" not in sys.argv:
        subprocess.run([BIN / "lefthook", "validate"], cwd=ROOT, check=True)
        subprocess.run([BIN / "lefthook", "install"], cwd=ROOT, check=True)


if __name__ == "__main__":
    main()
