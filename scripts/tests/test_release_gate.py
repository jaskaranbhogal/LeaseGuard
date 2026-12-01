import json
from pathlib import Path
import subprocess
import tempfile
import unittest

GATE = Path(__file__).resolve().parents[1] / 'release' / 'check-ci.py'


class ReleaseGateTests(unittest.TestCase):
    def run_gate(self, runs):
        with tempfile.TemporaryDirectory() as folder:
            source = Path(folder) / 'runs.json'
            source.write_text(json.dumps({'workflow_runs': runs}))
            return subprocess.run(['python3', str(GATE), str(source), 'expected'], capture_output=True).returncode

    def fixtures(self):
        return [dict(head_sha='expected', path='.github/workflows/' + path,
                     event='push', run_number=1, conclusion='success')
                for path in ['ci.yml', 'mobile-build.yml']]

    def test_requires_both_successful_push_workflows_for_exact_commit(self):
        self.assertEqual(self.run_gate(self.fixtures()), 0)
        self.assertNotEqual(self.run_gate(self.fixtures()[:1]), 0)
        runs = self.fixtures()
        runs[0]['head_sha'] = 'different'
        self.assertNotEqual(self.run_gate(runs), 0)
        runs[0]['head_sha'] = 'expected'
        runs[0]['event'] = 'pull_request'
        self.assertNotEqual(self.run_gate(runs), 0)

    def test_latest_failure_or_pending_attempt_blocks_release(self):
        for conclusion in ['failure', 'cancelled', None]:
            runs = self.fixtures()
            runs.append(dict(runs[0], run_number=2, conclusion=conclusion))
            self.assertNotEqual(self.run_gate(runs), 0)
