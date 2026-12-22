"""Regression checks for the permissions and gates used on fork pull requests."""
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
        self.assertCountEqual(matrix["api"], ["26", "37.0"])

    def test_required_check_rejects_non_success(self):
        gate = self.jobs["ci"]
        self.assertEqual(set(gate["needs"]), set(self.jobs) - {"ci", "publish", "deploy"})
        self.assertEqual(gate["if"], "always()")
        for result in ("success", "failure", "skipped", "cancelled"):
            with self.subTest(result=result):
                check = subprocess.run(["bash", "-ec", gate["steps"][0]["run"]],
                                       env={"RESULTS": f'["success", "{result}"]'}, capture_output=True)
                self.assertEqual(check.returncode == 0, result == "success")
