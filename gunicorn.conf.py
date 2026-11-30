"""Bounded concurrency for Render Free (512 MB) and synchronous image analysis."""
import os

bind = '0.0.0.0:' + os.environ.get('PORT', '8000')
workers = 1
worker_class = 'gthread'
threads = 2
timeout = 120
graceful_timeout = 120
keepalive = 5
max_requests = 300
max_requests_jitter = 30
limit_request_line = 4094
limit_request_fields = 50
limit_request_field_size = 8190
# Private paths, query strings and IP addresses never enter access logs.
accesslog = '-'
access_log_format = 'status=%(s)s method=%(m)s duration=%(L)s'
errorlog = '-'
loglevel = 'warning'
capture_output = False
