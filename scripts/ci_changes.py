"""Conservative, event-aware CI selection. Missing history always runs all checks."""
import json
import os
import subprocess

CATEGORIES = ('backend', 'frontend', 'ios', 'android', 'web')


def all_checks():
    return dict.fromkeys(CATEGORIES, True)


def classify(paths):
    selected = dict.fromkeys(CATEGORIES, False)
    for path in paths:
        if path.startswith('docs/') or path.endswith(('.md', '.rst')) or path == '.env.example':
            continue
        if path.startswith(('.github/', 'scripts/ci_')):
            return all_checks()
        if path.startswith(('backend/', 'accounts/', 'inspections/', 'guided_inspections/', 'maintenance/', 'mongo_migrations/', 'scripts/render-')) or path in {
            'requirements.txt', 'manage.py', 'render.yaml', 'gunicorn.conf.py', '.python-version',
            'scripts/data_preservation.py',
            'Dockerfile', '.dockerignore', 'docker-compose.yml', 'compose.yaml',
        }:
            selected['backend'] = True
        elif path.startswith(('frontend/ios/', 'frontend/.bundle/')) or path in {
            'frontend/Gemfile', 'frontend/Gemfile.lock', 'frontend/.ruby-version',
        }:
            selected.update(frontend=True, ios=True)
        elif path.startswith('frontend/android/'):
            selected.update(frontend=True, android=True)
        elif path.startswith('frontend/web/') or path.endswith(('.web.ts', '.web.tsx')) or path in {'frontend/vite.config.ts', 'frontend/tsconfig.web.json', 'frontend/App.web.tsx', 'frontend/vercel.json', 'frontend/vercel.mjs'}:
            selected['web'] = True
        elif path.startswith('frontend/'):
            selected.update(frontend=True, ios=True, android=True, web=True)
        else:
            # New root configuration/dependencies must never silently miss CI.
            return all_checks()
    return selected


def git(*args):
    return subprocess.check_output(['git', *args], stderr=subprocess.DEVNULL)


def changed_paths(event_name, event):
    if event_name == 'pull_request':
        base, head = event['pull_request']['base']['sha'], event['pull_request']['head']['sha']
        base = git('merge-base', base, head).decode().strip()
    elif event_name == 'push':
        base, head = event['before'], event['after']
    elif event_name == 'merge_group':
        base, head = event['merge_group']['base_sha'], event['merge_group']['head_sha']
    else:
        raise ValueError('Full run or unsupported event')
    for ref in (base, head):
        if not ref or set(ref) == {'0'}:
            raise ValueError('Comparison commit unavailable')
        git('cat-file', '-e', ref + '^{commit}')
    # Disabling rename detection includes BOTH original and destination paths.
    # NUL separation also handles spaces, Unicode, newlines, and deleted files.
    return [path.decode('utf-8') for path in git('diff', '--name-only', '--no-renames', '-z', base, head).split(b'\0') if path]


def detect(event_name, event):
    try:
        return classify(changed_paths(event_name, event))
    except (KeyError, TypeError, ValueError, UnicodeError, subprocess.SubprocessError, OSError):
        return all_checks()


if __name__ == '__main__':
    try:
        with open(os.environ['GITHUB_EVENT_PATH']) as source:
            event = json.load(source)
        selected = detect(os.environ['GITHUB_EVENT_NAME'], event)
    except (KeyError, ValueError, OSError):
        selected = all_checks()
    output = ''.join(f'{key}={str(value).lower()}\n' for key, value in selected.items())
    print(output, end='')
    if os.environ.get('GITHUB_OUTPUT'):
        with open(os.environ['GITHUB_OUTPUT'], 'a') as target:
            target.write(output)
