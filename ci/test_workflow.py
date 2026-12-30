"""Regression checks for workflow permissions, required checks and deployments."""
from pathlib import Path
import subprocess
import unittest

import yaml


class WorkflowTests(unittest.TestCase):
    def setUp(self):
        workflow = Path(".github/workflows/fitlix.yml").read_text()
        # BaseLoader keeps the name of the "on" key intact.
        self.workflow = yaml.load(workflow, Loader=yaml.BaseLoader)
        self.jobs = self.workflow["jobs"]

    def test_pull_request_permissions(self):
        self.assertEqual(set(self.workflow["on"]), {"pull_request", "push"})
        self.assertEqual(self.workflow["permissions"], {"contents": "read"})
        self.assertNotIn("secrets.", str(self.workflow.get("env")))
        for name, job in self.jobs.items():
            if name in {"publish", "deploy"}:
                self.assertTrue(job["if"].startswith("github.event_name == 'push' &&"))
            else:
                self.assertNotIn("permissions", job)
            if name != "deploy":
                self.assertNotIn("environment", job)
                self.assertNotIn("secrets.", str(job))
        self.assertEqual(self.jobs["publish"]["permissions"], {"contents": "read", "packages": "write"})
        self.assertIn("ci", self.jobs["publish"]["needs"])
        self.assertIn("publish", self.jobs["deploy"]["needs"])

    def test_android_build_and_both_emulators_are_required(self):
        for name in ("android", "android-emulator"):
            self.assertIn(name, self.jobs["ci"]["needs"])
            self.assertNotIn("continue-on-error", self.jobs[name])
            self.assertNotIn("if", self.jobs[name])
        matrix = self.jobs["android-emulator"]["strategy"]["matrix"]
        self.assertCountEqual(matrix["api"], ["26", "37.2"])

    def test_browser_tests_require_a_successful_staging_deployment(self):
        steps = self.jobs["deploy"]["steps"]
        deploy = next(i for i, step in enumerate(steps) if step.get("run") == "ci/deploy.sh")
        e2e = [step for step in steps if "pnpm e2e:staging" in step.get("run", "")]
        self.assertEqual(len(e2e), 1)
        check = e2e[0]
        self.assertGreater(steps.index(check), deploy)
        self.assertEqual(check["if"], "needs.ref.outputs.target == 'staging'")
        self.assertNotIn("continue-on-error", check)
        self.assertNotIn("continue-on-error", steps[deploy])
        self.assertEqual(check["env"], {"STAGING_PASSWORD": "${{ secrets.STAGING_PASSWORD }}"})
        self.assertEqual([s for s in steps if "secrets.STAGING_PASSWORD" in str(s)], e2e)

    def test_required_check_rejects_non_success(self):
        gate = self.jobs["ci"]
        self.assertEqual(set(gate["needs"]), set(self.jobs) - {"ci", "publish", "deploy"})
        self.assertEqual(gate["if"], "always()")
        for result in ("success", "failure", "skipped", "cancelled"):
            with self.subTest(result=result):
                check = subprocess.run(["bash", "-ec", gate["steps"][0]["run"]],
                                       env={"RESULTS": f'["success", "{result}"]'}, capture_output=True)
                self.assertEqual(check.returncode == 0, result == "success")

    def test_quality_checks_are_required_and_have_history(self):
        steps = self.jobs["infrastructure"]["steps"]
        self.assertIn("infrastructure", self.jobs["ci"]["needs"])
        self.assertEqual(steps[0]["with"].get("fetch-depth"), "0")
        for command in ("python3 ci/bootstrap.py --tools-only", "python3 ci/quality.py history", "ci/infra.sh"):
            self.assertEqual(sum(step.get("run") == command for step in steps), 1)
        self.assertIn("ci/web.sh", [step.get("run") for step in self.jobs["web"]["steps"]])
