"""Avoid logging provider bodies, request data, credentials, or private IDs."""
import logging


class SafeProductionFormatter(logging.Formatter):
    def format(self, record):
        # Keep the logger, severity, exception type and HTTP status for triage.
        # Free-form exception messages and request URLs are deliberately omitted.
        error_type = record.exc_info[0].__name__ if record.exc_info else 'none'
        status = getattr(record, 'status_code', '-')
        return f'{record.levelname} {record.name} status={status} exception={error_type}'
