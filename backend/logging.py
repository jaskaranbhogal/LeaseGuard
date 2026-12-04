"""Avoid logging provider bodies, request data, credentials, or private IDs."""
import logging
import re


class SafeProductionFormatter(logging.Formatter):
    def format(self, record):
        # Keep the logger, severity, exception type and HTTP status for triage.
        # Free-form exception messages and request URLs are deliberately omitted.
        error_type = record.exc_info[0].__name__ if record.exc_info else 'none'
        status = getattr(record, 'status_code', '-')
        message = f'{record.levelname} {record.name} status={status} exception={error_type}'
        if getattr(record, 'safe_event', None) == 'firebase_id_token_verification_failed':
            message += ' event=firebase_id_token_verification_failed'
            for attribute in ('safe_error_type', 'safe_provider_code'):
                value = getattr(record, attribute, '')
                if isinstance(value, str) and re.fullmatch(r'[A-Za-z0-9_.-]{1,64}', value):
                    message += f' {attribute}={value}'
        if getattr(record, 'safe_event', None) == 'background_job':
            message += ' event=background_job'
            if getattr(record, 'safe_job', None) in {'guided', 'reset', 'retention-audit'}:
                message += ' job=' + record.safe_job
            if getattr(record, 'safe_result', None) in {'success', 'retry'}:
                message += ' result=' + record.safe_result
            value = getattr(record, 'safe_error_type', '')
            if isinstance(value, str) and re.fullmatch(r'[A-Za-z0-9_.-]{1,64}', value):
                message += ' safe_error_type=' + value
        return message
