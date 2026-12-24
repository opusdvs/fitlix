import os
from pathlib import Path
import runpy
import subprocess
import tempfile
import unittest
from unittest.mock import Mock, call, patch

release = runpy.run_path("deploy/release.py")
sha = "a" * 40
digest = "sha256:" + "b" * 64
request = f"deploy 7 {sha} {digest} {digest}\n"


class ReleaseCheckTests(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.app = release["Release"]("staging")
        self.app.static = Path(work.name)
        css = self.app.static / "current" / "app.css"
        css.parent.mkdir()
        css.write_text("body {}")
        self.style = '<link rel="stylesheet" href="/_next/static/app.css">'
        self.responses = {
            "/": self.style + '<h1>Дневник тренировок</h1>'
                               '<a href="/login">Войти или зарегистрироваться</a>',
            "/status": "<h1>Все сервисы доступны</h1><p>Проверено на сервере</p>",
            "/_next/static/app.css": "body {}",
            "/api/v1/health": '{"status":"ok"}',
        }
        self.app.request = self.responses.__getitem__

    def test_public_page_and_status(self):
        self.app.check()

    def test_production_checks_https_on_this_vps_without_staging_credentials(self):
        app = release["Release"]("production")
        with patch("subprocess.run") as curl:
            app.request("/api/v1/health")
        args = curl.call_args.args[0]
        self.assertIn("https://fitlix.ru/api/v1/health", args)
        self.assertEqual(args[args.index("--resolve") + 1], "fitlix.ru:443:127.0.0.1")
        self.assertNotIn("-k", args)
        self.assertNotIn("--insecure", args)
        self.assertEqual(curl.call_args.kwargs["input"], "")

    def test_previous_image_with_status_at_root(self):
        self.responses["/"] = self.style + self.responses.pop("/status")
        self.app.check()

    def test_rejects_broken_public_page_or_services(self):
        for path, broken in (
            ("/", self.style + '<a href="/login">Войти или зарегистрироваться</a>'),
            ("/", self.style + "<h1>Дневник тренировок</h1>"),
            ("/status", "<h1>Нет связи с API</h1><p>Проверено на сервере</p>"),
            ("/status", "<h1>Все сервисы доступны</h1>"),
            ("/_next/static/app.css", "stale {}"),
            ("/api/v1/health", '{"status":"unavailable"}'),
        ):
            with self.subTest(path=path, response=broken), patch.dict(self.responses, {path: broken}):
                with self.assertRaises(RuntimeError):
                    self.app.check()


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.addCleanup(os.chdir, Path.cwd())
        os.chdir(work.name)
        self.app = release["Release"]("staging")
        self.app.current.write_text(f"# run=6 sha={sha}\nprevious")
        self.app.migrate = Mock()
        self.app.activate = Mock()
        self.app.check = Mock()

    def test_strict_request(self):
        self.assertEqual(release["parse"](request)[1], sha)
        for invalid in ("id\n", request.replace("deploy", "deploy production"),
                        request + "id\n", request.replace("sha256:", "other:")):
            with self.assertRaises(ValueError):
                release["parse"](invalid)

    def test_late_run(self):
        self.app.deploy(request.replace("deploy 7", "deploy 5"))
        self.app.migrate.assert_not_called()

    def test_migration_error(self):
        self.app.migrate.side_effect = RuntimeError()
        with self.assertRaises(RuntimeError):
            self.app.install("candidate")
        self.app.activate.assert_not_called()
        self.assertTrue(self.app.current.read_text().endswith("previous"))

    def test_rollback(self):
        for stage in ("activate", "check"):
            with self.subTest(stage=stage):
                self.app.activate.reset_mock(side_effect=True)
                self.app.check.reset_mock(side_effect=True)
                getattr(self.app, stage).side_effect = [RuntimeError(), None]
                with self.assertRaises(RuntimeError):
                    self.app.install("candidate")
                self.assertEqual(self.app.activate.call_args_list[-1], call(self.app.current))
                self.assertTrue(self.app.current.read_text().endswith("previous"))
                self.assertEqual(self.app.check.call_count, 2 if stage == "check" else 1)

    def test_retry_keeps_previous_pair(self):
        with patch.dict(self.app.deploy.__globals__, fetch=lambda *_: "pair"):
            self.app.deploy(request)
            self.app.deploy(request)
        self.assertTrue(self.app.current.read_text().endswith("pair"))
        self.assertTrue(Path("previous.env").read_text().endswith("previous"))


class RefTests(unittest.TestCase):
    def test_routes(self):
        script = Path("ci/ref.sh").resolve()
        with tempfile.TemporaryDirectory() as work:
            def git(*args):
                subprocess.run(["git", *args], cwd=work, check=True, stdout=subprocess.DEVNULL)

            git("init", "-q", "-b", "main")
            git("-c", "user.name=CI", "-c", "user.email=ci@example.org", "commit", "--allow-empty", "-m", "root")
            git("update-ref", "refs/remotes/origin/main", "HEAD")

            def route(event, ref):
                env = dict(os.environ, GITHUB_EVENT_NAME=event, GITHUB_REF=ref, GITHUB_REPOSITORY="opusdvs/fitlix")
                result = subprocess.run([script], cwd=work, env=env, capture_output=True, text=True)
                return result.stdout.strip() if not result.returncode else "rejected"

            self.assertEqual(route("pull_request", "refs/pull/42/merge"), "")
            self.assertEqual(route("push", "refs/heads/main"), "target=staging")
            self.assertEqual(route("push", "refs/tags/v1.2.3-rc.2"), "target=staging")
            self.assertEqual(route("push", "refs/tags/v1.2.3"), "target=production")
            self.assertEqual(route("push", "refs/tags/v1.2.3-extra"), "rejected")
            git("-c", "user.name=CI", "-c", "user.email=ci@example.org", "commit", "--allow-empty", "-m", "other")
            for tag in ("v1.2.3", "v1.2.3-rc.2"):
                self.assertEqual(route("push", "refs/tags/" + tag), "rejected")
