import io
from random import Random
from unittest.mock import patch

from django.test import SimpleTestCase
from django.utils import timezone
from PIL import Image

from inspections.media import REPORT_MAX_BYTES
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
