"""Public Git interfaces only. All commits and refs live in temporary repositories."""

import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]


class HookTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix="fitlix hooks ")
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name) / "work"
        self.root.mkdir()
        self.env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
        self.env.update(GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1")
        self.git("init", "-q", "-b", "main")
        self.git("config", "user.email", "hooks@example.org")
        self.git("config", "user.name", "Hooks")
        (self.root / ".tools").symlink_to(ROOT / ".tools")
        shutil.copytree(ROOT / "ci", self.root / "ci", ignore=shutil.ignore_patterns("__pycache__"))
        shutil.copy(ROOT / ".gitignore", self.root)
        self.stage("api/go.mod", "module example.org/test\n\ngo 1.24.0\n")
        self.stage("api/cmd/sample/main.go", "package main\n\nfunc main() {}\n")
        self.stage("notes.md", "notes\n")
        self.git("add", "ci", ".gitignore")
        shutil.copy(ROOT / "lefthook.yml", self.root)
        self.git("add", "lefthook.yml")
        self.git("commit", "-qm", "chore: initial")
        self.git("init", "--bare", "-q", "../remote.git")
        self.git("remote", "add", "origin", "../remote.git")
        self.git("push", "-q", "origin", "main")
        self.git_hook("install")
        self.git_hook("install")

    def command(self, *args, fail=False):
        result = subprocess.run(
            args,
            cwd=self.root,
            env=self.env,
            text=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            input="",
        )
        self.assertEqual(result.returncode == 0, not fail, f"{args}\n{result.stdout}")
        return result.stdout

    def git(self, *args, **kwargs):
        return self.command("git", *args, **kwargs)

    def git_hook(self, *args, **kwargs):
        return self.command(".tools/bin/lefthook", *args, **kwargs)

    def stage(self, name, data):
        file = self.root / name
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(data)
        self.git("add", "-f", "--", name)
        return file

    def test_partial_rename_and_deletion(self):
        file = self.stage("notes with spaces.md", "ok\n")
        file.write_text("unstaged  ")
        self.git("commit", "-qm", "docs: add notes")
        self.assertEqual(self.git("show", "HEAD:notes with spaces.md"), "ok\n")
        self.assertEqual(file.read_text(), "unstaged  ")
        self.git("mv", file.name, "new name.md")
        self.git("rm", "notes.md")
        self.git("commit", "-qm", "docs: rename")
        file = self.stage("new name.md", "bad  \n")
        file.write_text("correct\n")
        self.git("commit", "-qm", "docs: bad", fail=True)
        self.assertEqual(file.read_text(), "correct\n")
        self.assertEqual(self.git("show", ":new name.md"), "bad  \n")

    def test_conventional(self):
        for subject in (
            "feat(api)!: FQ-601 объём\n\nBREAKING CHANGE: unit",
            'Revert "fix: old"',
            "Merge branch 'other'",
            "fixup! test: add",
            "squash! fix: add",
            "revert: отменить",
            "docs: manual",
        ):
            self.git("commit", "--allow-empty", "-qm", subject)
        for bad in ("change: message", "fix(): bad", "test:  ", "fix:no space", "Merge junk"):
            with self.subTest(subject=bad):
                output = self.git("commit", "--allow-empty", "-qm", bad, fail=True)
                self.assertIn("feat(workouts):", output)

    def test_protected_files_and_synthetic_secret(self):
        self.stage(".env.example", "API_TOKEN=example\n")
        self.git("commit", "-qm", "docs: example")
        for name, value in [
            ("token.txt", "token=ghp_" + "0123aBcD9" * 4 + "\n"),
            ("keys.txt", "-----BEGIN " + "PRIVATE KEY-----\n"),
            ("foo/.env.local", "KEY=x\n"),
            ("credentials.json", "{}\n"),
            ("deploy/live.tfstate.backup", "{}\n"),
            ("web/playwright/.auth/user.json", "{}\n"),
            ("web/storageState.json", "{}\n"),
            ("web/.next/out.js", "1\n"),
            ("big.bin", "a" * 5_242_881),
            ("a.txt", "no newline"),
            ("b.txt", "crlf\r\n"),
            ("c.txt", "<<<<<<< HEAD\n"),
            ("bad.yml", "key: [\n"),
            ("bad.json", "{\n"),
        ]:
            with self.subTest(name=name):
                self.stage(name, value)
                output = self.git("commit", "-qm", "chore: invalid", fail=True)
                self.assertIn("gitleaks" if name == "token.txt" else name.lower(), output.lower())
                self.assertNotIn("0123aBcD9" * 4, output)
                self.git("rm", "-qf", name)

    def test_storage_state_with_custom_name(self):
        self.stage("web/tests/session.json", '{"cookies": [{"name": "session"}], "origins": []}\n')
        self.assertIn("storageState", self.git("commit", "-qm", "test: state", fail=True))

    def test_removed_from_worktree_after_staging(self):
        self.stage("pending.md", "bad  \n").unlink()
        self.assertIn("pending.md", self.git("commit", "-qm", "docs: bad", fail=True))

    def test_pre_commit_checks_valid_json_strictly(self):
        self.stage("input.json", '{"value": NaN}\n')
        self.assertIn("input.json", self.git("commit", "-qm", "test: invalid json", fail=True))

    def test_go_format_and_lint(self):
        name = "api/cmd/sample/main.go"
        file = self.stage(name, "package main\nfunc main(){ }\n")
        file.write_text("package main\n\nfunc main() {}\n")
        self.assertIn("gofmt", self.git("commit", "-qm", "fix: format", fail=True))
        self.stage(name, 'package main\n\nimport "fmt"\n\nfunc main() { fmt.Printf("%d", "x") }\n')
        self.assertIn("Printf", self.git("commit", "-qm", "fix: lint", fail=True))

    def test_push_checks_actual_tip_and_all_outgoing_commits(self):
        self.git("switch", "-qc", "topic")
        test = self.stage(
            "api/cmd/sample/main_test.go",
            'package main\n\nimport "testing"\n\nfunc TestRed(t *testing.T) { t.Fatal("RED") }\n',
        )
        self.git("commit", "-qm", "test: red")
        self.stage("notes.md", "docs\n")
        self.git("commit", "-qm", "docs: last change")
        test.write_text(test.read_text().replace('t.Fatal("RED")', "main()"))
        self.assertIn("TestRed", self.git("push", "origin", "topic", fail=True))
        self.git("add", str(test))
        self.git("commit", "-qm", "fix: green")
        self.git("push", "origin", "topic")
        self.assertEqual(self.git("rev-parse", "origin/topic"), self.git("rev-parse", "HEAD"))

    def test_docs_and_infra_only(self):
        self.stage("notes.md", "read\n")
        self.git("commit", "-qm", "docs: read")
        self.git("push", "origin", "main")
        self.stage("ci/sample.sh", "#!/bin/sh\necho ok\n")
        self.git("commit", "-qm", "ci: script")
        self.git("push", "origin", "main")
        self.stage("ci/sample.sh", "#!/bin/sh\nif then\n")
        self.assertIn("sample.sh", self.git("commit", "-qm", "ci: broken", fail=True))

    def test_push_validates_terraform_without_an_admin_key(self):
        home = self.root.parent / "empty-home"
        home.mkdir()
        self.env["HOME"] = str(home)
        path = "deploy/terraform/main.tf"
        self.stage(path, 'output "admin" { value = split(" ", file(pathexpand("~/.ssh/id_ed25519.pub")))[1] }\n')
        self.git("commit", "-qm", "ci: validate without local credentials")
        self.assertIn("terraform validate", self.git("push", "origin", "main"))
        self.assertFalse((home / ".ssh").exists())

        self.stage(path, 'output "admin" { value = var.undeclared }\n')
        self.git("commit", "-qm", "ci: use undeclared variable")
        self.assertIn("undeclared", self.git("push", "origin", "main", fail=True))

    def test_push_isolates_ansible_from_git_stdin(self):
        self.stage(
            "deploy/ansible/site.yml",
            "---\n- name: Check localhost\n  hosts: localhost\n  gather_facts: false\n  tasks: []\n",
        )
        self.git("commit", "-qm", "ci: validate playbook")
        # Lefthook can forward a non-blocking descriptor when invoked headlessly.
        tip = self.git("rev-parse", "HEAD").strip()
        old = self.git("rev-parse", "origin/main").strip()
        reader, writer = os.pipe()
        with os.fdopen(reader) as stream:
            os.set_blocking(reader, False)
            with os.fdopen(writer, "w") as data:
                data.write(f"refs/heads/main {tip} refs/heads/main {old}\n")
            result = subprocess.run(
                ["python3", "ci/quality.py", "push", "origin"],
                cwd=self.root,
                env=self.env,
                stdin=stream,
                text=True,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
            )
        self.assertEqual(result.returncode, 0, result.stdout)
        output = self.git("push", "origin", "main")
        self.assertIn("ansible-lint", output)

    def test_missing_dependency(self):
        self.stage("web/src/page.ts", "export const x = 1;\n")
        self.assertIn("pnpm install", self.git("commit", "-qm", "feat: page", fail=True))

    def test_ci_checks_each_commit_in_range(self):
        before = self.git("rev-parse", "HEAD").strip()
        self.git("commit", "--allow-empty", "-qm", "ci: valid")
        self.command("python3", "ci/quality.py", "history", before, "HEAD")
        # Simulate an existing commit from a client without hooks via Git plumbing.
        bad = self.git("commit-tree", "HEAD^{tree}", "-p", "HEAD", "-m", "invalid subject").strip()
        after = self.git("commit-tree", "HEAD^{tree}", "-p", bad, "-m", "test: last").strip()
        output = self.command("python3", "ci/quality.py", "history", before, after, fail=True)
        self.assertIn(bad[:8], output)
        self.assertIn("Conventional Commits", output)

    def test_push_catches_invalid_message_on_second_ref(self):
        bad = self.git("commit-tree", "HEAD^{tree}", "-p", "HEAD", "-m", "invalid subject").strip()
        self.stage("notes.md", "ok\n")
        self.git("commit", "-qm", "docs: more notes")
        output = self.git("push", "origin", "main", f"{bad}:refs/heads/another", fail=True)
        self.assertIn("Conventional Commits", output)
        self.assertNotEqual(self.git("rev-parse", "origin/main"), self.git("rev-parse", "HEAD"))

    def test_changed_lefthook_config(self):
        self.stage("lefthook.yml", "pre-commit: wrong-type\n")
        # Keep the working copy usable while validating just the staged version.
        shutil.copy(ROOT / "lefthook.yml", self.root)
        self.assertIn("lefthook", self.git("commit", "-qm", "ci: invalid config", fail=True))

    def test_post_merge_is_advisory(self):
        self.git("switch", "-qc", "update")
        self.stage("api/migrations/00001_new.sql", "SELECT 1;\n")
        self.stage(".env.example", "NAME=demo\n")
        self.stage("web/package.json", "{}\n")
        self.git("commit", "-qm", "build: update")
        self.git("switch", "-q", "main")
        output = self.git("merge", "-q", "update")
        for hint in ("не установлены", "pnpm install", "00001_new.sql", ".env.example"):
            self.assertIn(hint, output)
        self.assertEqual(self.git("status", "--short"), "")


if __name__ == "__main__":
    unittest.main()
