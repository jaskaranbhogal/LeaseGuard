import io
from datetime import timedelta
from random import Random
from unittest.mock import patch

from django.test import SimpleTestCase
from django.utils import timezone
from PIL import Image

from inspections.media import REPORT_MAX_BYTES
from . import store
from .reports import PDF, ReportTooLarge


class ReportCompressionTests(SimpleTestCase):
    def test_reports_at_or_below_limit_keep_original(self):
        for size in (REPORT_MAX_BYTES - 1, REPORT_MAX_BYTES):
            with self.subTest(size=size), patch.object(PDF, 'render', return_value=b'x' * size) as render:
                pdf = PDF('Small report')
                try:
                    at = timezone.now()
                    self.assertEqual(len(pdf.optimized(at)), size)
                    render.assert_called_once_with(at, quality=88, scale=1)
                finally:
                    pdf.page.close()

    def test_large_report_keeps_each_page_and_does_not_modify_evidence(self):
        image = Image.frombytes('RGB', (752, 950), Random(9).randbytes(752 * 950 * 3))
        source = image.tobytes()
        pdf = PDF('Large report')
        try:
            for index in range(20):
                pdf.evidence(f'Inspection area {index + 1}', image, image)
            at = timezone.now()
            original = pdf.render(at)
            result = pdf.optimized(at)
            self.assertGreater(len(original), REPORT_MAX_BYTES)
            self.assertLessEqual(len(result), REPORT_MAX_BYTES)
            self.assertTrue(result.startswith(b'%PDF-'))
            self.assertTrue(result.rstrip().endswith(b'%%EOF'))
            self.assertEqual(result.count(b'/Type /Page\n'), 21)
            # Verify each embedded page actually decodes as a readable JPEG.
            offset = 0
            for _ in range(21):
                start = result.index(b'\xff\xd8', offset)
                offset = result.index(b'\xff\xd9', start) + 2
                with Image.open(io.BytesIO(result[start:offset])) as embedded:
                    embedded.load()
                    self.assertGreaterEqual(embedded.width, 1200)
            self.assertEqual(source, image.tobytes())
        finally:
            image.close()
            for page in pdf.pages:
                page.close()

    def test_uncompressible_report_fails(self):
        pdf = PDF('Oversized report')
        try:
            with patch.object(pdf, 'render', return_value=b'x' * (REPORT_MAX_BYTES + 1)) as render:
                with self.assertRaises(ReportTooLarge):
                    pdf.optimized(timezone.now())
                self.assertEqual(render.call_count, 4)
        finally:
            pdf.page.close()


class ReportBaselineTests(SimpleTestCase):
    def test_legacy_reports_use_the_baseline_at_render_time(self):
        rendered = timezone.now()
        original = {'id': 'original', 'approved_at': (rendered - timedelta(days=1)).isoformat()}
        replacement = {'id': 'replacement', 'approved_at': (rendered + timedelta(minutes=1)).isoformat()}
        record = {'unit_id': 'unit', 'history': [{
            'action': 'report-finalized', 'at': (rendered + timedelta(minutes=2)).isoformat(),
        }]}
        with patch.object(store, 'collection') as collection:
            collection.return_value.find_one.return_value = {
                'active_id': replacement['id'], 'versions': [original, replacement],
            }
            self.assertEqual(store.baseline(record), replacement)
            self.assertEqual(store.baseline(record, report_at=rendered), original)
            record['history'][0]['baseline_id'] = replacement['id']
            self.assertEqual(store.baseline(record, report_at=rendered), replacement)
            record['history'][0]['baseline_id'] = ''
            self.assertIsNone(store.baseline(record, report_at=rendered))
