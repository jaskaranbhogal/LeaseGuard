import importlib.util
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch


def module(name):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).parents[1] / (name + '.py'))
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


changes = module('ci_changes')
status = module('ci_status')


class SelectionTests(unittest.TestCase):
    def test_change_categories(self):
        cases = [
            ('backend/settings.py', {'backend'}),
            ('frontend/src/components/Card.tsx', {'frontend', 'ios', 'android', 'web'}),
            ('frontend/ios/frontend/Info.plist', {'frontend', 'ios'}),
            ('frontend/android/app/build.gradle', {'frontend', 'android'}),
            ('frontend/package-lock.json', {'frontend', 'ios', 'android', 'web'}),
            ('frontend/Gemfile.lock', {'frontend', 'ios'}),
            ('requirements.txt', {'backend'}),
            ('scripts/data_preservation.py', {'backend'}),
            ('docs/DEPLOYMENT.md', set()),
            ('README.md', set()),
            ('frontend/README.md', set()),
            ('.github/workflows/ci.yml', set(changes.CATEGORIES)),
            ('frontend/web/index.tsx', {'web'}),
            ('frontend/src/services/api.web.ts', {'web'}),
            ('frontend/vite.config.ts', {'web'}),
            ('frontend/tsconfig.web.json', {'web'}),
            ('new-build-configuration', set(changes.CATEGORIES)),
        ]
        for path, expected in cases:
            with self.subTest(path=path):
                self.assertEqual({key for key, value in changes.classify([path]).items() if value}, expected)

    def test_manual_missing_history_and_unknown_events_run_everything(self):
        for event, body in [('workflow_dispatch', {}), ('push', {'before': '0' * 40, 'after': 'abc'}), ('push', {}), ('unknown', {})]:
            with self.subTest(event=event, body=body):
                self.assertEqual(changes.detect(event, body), changes.all_checks())

    def test_git_failure_runs_everything(self):
        with patch.object(changes, 'git', side_effect=OSError):
            self.assertEqual(changes.detect('push', {'before': 'abc', 'after': 'def'}), changes.all_checks())

    def test_real_multicommit_push_rename_delete_and_merge_queue(self):
        with tempfile.TemporaryDirectory() as directory:
            def git(*args):
                return subprocess.check_output(['git', '-C', directory, *args], stderr=subprocess.DEVNULL).decode().strip()
            git('init')
            git('config', 'user.email', 'ci@example.invalid')
            git('config', 'user.name', 'CI fixtures')
            root = Path(directory)
            (root / 'frontend/ios').mkdir(parents=True)
            (root / 'backend').mkdir()
            (root / 'frontend/ios/old file.swift').write_text('original\n')
            (root / 'backend/deleted.py').write_text('old\n')
            git('add', '.')
            git('commit', '-m', 'base')
            base = git('rev-parse', 'HEAD')
            git('mv', 'frontend/ios/old file.swift', 'backend/renamed.py')
            git('commit', '-m', 'rename across platforms')
            (root / 'backend/deleted.py').unlink()
            git('add', '.')
            git('commit', '-m', 'delete backend file')
            head = git('rev-parse', 'HEAD')
            real_git = changes.git
            def scoped(*args):
                return real_git('-C', directory, *args)
            with patch.object(changes, 'git', side_effect=scoped):
                for event, body in [
                    ('push', {'before': base, 'after': head}),
                    ('pull_request', {'pull_request': {'base': {'sha': base}, 'head': {'sha': head}}}),
                    ('merge_group', {'merge_group': {'base_sha': base, 'head_sha': head}}),
                ]:
                    with self.subTest(event=event):
                        paths = changes.changed_paths(event, body)
                        self.assertIn('frontend/ios/old file.swift', paths)
                        self.assertIn('backend/deleted.py', paths)
                        selected = changes.detect(event, body)
                        self.assertTrue(selected['backend'])
                        self.assertTrue(selected['ios'])
                        self.assertFalse(selected['android'])


class StatusTests(unittest.TestCase):
    def test_selected_job_must_succeed(self):
        for result in ['failure', 'cancelled', 'skipped', None]:
            self.assertTrue(status.validate({'job': {'result': result}}, {'job': 'true'}))

    def test_intentional_skip_passes_but_failure_never_does(self):
        self.assertFalse(status.validate({'job': {'result': 'skipped'}}, {'job': 'false'}))
        self.assertFalse(status.validate({'job': {'result': 'success'}}, {'job': 'true'}))
        for result in ['failure', 'cancelled', None]:
            self.assertTrue(status.validate({'job': {'result': result}}, {'job': 'false'}))

    def test_missing_detection_or_job_fails(self):
        self.assertTrue(status.validate({}, {'job': 'true'}))
        self.assertTrue(status.validate({'job': {'result': 'success'}}, {'job': ''}))


if __name__ == '__main__':
    unittest.main()
