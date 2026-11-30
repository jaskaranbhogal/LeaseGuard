#!/usr/bin/env bash
set -euo pipefail
# One migration command runs before Gunicorn forks any workers. The durable
# Atlas lock also serializes concurrent service deploys/restarts.
python manage.py deploy_migrate
exec gunicorn backend.wsgi:application --config gunicorn.conf.py
