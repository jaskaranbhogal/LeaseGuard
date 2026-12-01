"""Supervise the web server and optional worker within the existing Render instance."""
import os
import signal
import subprocess
import sys
import time

children = []
stopping = False
unexpected = False


def stop(signum=None, frame=None):
    global stopping
    stopping = True
    for child in children:
        if child.poll() is None:
            child.terminate()


signal.signal(signal.SIGTERM, stop)
signal.signal(signal.SIGINT, stop)
try:
    children.append(subprocess.Popen(['gunicorn', 'backend.wsgi:application', '--config', 'gunicorn.conf.py']))
    if os.environ.get('BACKGROUND_JOBS_ENABLED', 'false').lower() == 'true':
        children.append(subprocess.Popen([sys.executable, 'manage.py', 'run_background_jobs']))
    while not stopping and all(child.poll() is None for child in children):
        time.sleep(1)
    unexpected = not stopping
finally:
    stop()
    deadline = time.monotonic() + 100
    for child in children:
        try:
            child.wait(timeout=max(0, deadline - time.monotonic()))
        except subprocess.TimeoutExpired:
            child.kill()
            child.wait()
# An unexpected worker failure restarts the whole supervised instance rather than
# leaving an apparently healthy web process with silently stopped scheduling.
raise SystemExit(1 if unexpected else 0)
