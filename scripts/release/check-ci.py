"""Fail closed unless both existing push workflows passed for the exact source SHA."""
import json
from pathlib import Path
import sys

runs = json.loads(Path(sys.argv[1]).read_text())['workflow_runs']
sha = sys.argv[2]
for workflow in ['.github/workflows/ci.yml', '.github/workflows/mobile-build.yml']:
    matching = [run for run in runs if run.get('head_sha') == sha and run.get('path') == workflow and run.get('event') == 'push']
    if not matching or max(matching, key=lambda run: (run['run_number'], run.get('run_attempt', 1))).get('conclusion') != 'success':
        raise SystemExit(f'Required push workflow has not passed for this commit: {workflow}')
print('Both existing CI workflows passed for the exact release source commit.')
