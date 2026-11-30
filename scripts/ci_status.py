"""Fail on failed, cancelled, missing, or unexpectedly skipped CI jobs."""
import json
import os


def validate(needs, expected):
    errors = []
    for name, required in expected.items():
        result = needs.get(name, {}).get('result')
        if required not in ('true', 'false'):
            errors.append(f'{name}: invalid selection')
        elif result != 'success' and not (required == 'false' and result == 'skipped'):
            errors.append(f'{name}: {result}, required={required}')
    return errors


if __name__ == '__main__':
    errors = validate(json.loads(os.environ['CI_NEEDS']), json.loads(os.environ['CI_EXPECTED']))
    if errors:
        raise SystemExit('\n'.join(errors))
    print('Every expected check passed; unrelated jobs were intentionally skipped.')
