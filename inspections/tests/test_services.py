import io
import json
from unittest.mock import MagicMock, patch

try:
    import httpx
except ImportError:
    import httpx2 as httpx
from google import genai
from google.genai import types
from django.test import SimpleTestCase, override_settings
from PIL import Image

from inspections.prompts import build_message
from inspections.services import AIComparisonError, compare_images, prepare_image


def make_image(width=800, height=600):
    buf = io.BytesIO()
    Image.new("RGB", (width, height), "white").save(buf, format="PNG")
    return buf.getvalue()


DAMAGE_RESPONSE = {
    "photo_quality": "good",
    "same_area": True,
    "change_detected": True,
    "classification": "damage",
    "severity": "medium",
    "confidence": "high",
    "obstructed_areas": None,
    "findings": [
        {
            "description": "Water staining along the bottom right of the wall near the outlet.",
            "classification": "damage",
            "pre_existing_worsened": False,
        }
    ],
    "summary": "Water damage along the bottom of the wall to the right of the doorway.",
}


def mock_client(response_text):
    client = MagicMock()
    client.models.generate_content.return_value = MagicMock(text=response_text)
    return client


@override_settings(GEMINI_API_KEY="test-key", GEMINI_MODEL="gemini-test")
class CompareImagesTests(SimpleTestCase):

    def test_sdk_wire_payload_uses_json_schema_without_legacy_fields(self):
        requests = []

        def respond(request):
            requests.append(json.loads(request.content))
            return httpx.Response(200, json={"candidates": [{"content": {
                "parts": [{"text": json.dumps(DAMAGE_RESPONSE)}], "role": "model",
            }}]})

        client = genai.Client(api_key="test-key", http_options=types.HttpOptions(
            client_args={"transport": httpx.MockTransport(respond)},
        ))
        with patch("inspections.services._get_client", return_value=client):
            result = compare_images(make_image(), make_image(), "Kitchen", "Oven wall")

        self.assertEqual(result["classification"], "damage")
        self.assertEqual(len(requests), 1)
        config = requests[0]["generationConfig"]
        self.assertNotIn("responseSchema", config)
        schema = config["responseJsonSchema"]
        self.assertIs(schema["additionalProperties"], False)
        self.assertIs(schema["$defs"]["Finding"]["additionalProperties"], False)
        self.assertNotIn("additional_properties", json.dumps(requests[0]))

    def test_returns_parsed_result(self):
        client = mock_client(json.dumps(DAMAGE_RESPONSE))
        with patch("inspections.services._get_client", return_value=client):
            result = compare_images(make_image(), make_image(), "Living room", "Entrance")

        self.assertEqual(result["classification"], "damage")
        self.assertEqual(result["severity"], "medium")
        self.assertEqual(len(result["findings"]), 1)

    def test_sends_both_images_and_area_info(self):
        client = mock_client(json.dumps(DAMAGE_RESPONSE))
        with patch("inspections.services._get_client", return_value=client):
            compare_images(
                make_image(), make_image(), "Kitchen", "Oven wall",
                known_issues="Small chip on backsplash",
            )

        kwargs = client.models.generate_content.call_args.kwargs
        contents = kwargs["contents"]
        self.assertEqual(kwargs["model"], "gemini-test")
        self.assertEqual(len(contents), 3)
        self.assertIn("Area: Oven wall", contents[2])
        self.assertIn("Known issues at move-in: Small chip on backsplash", contents[2])

    def test_bad_response_raises(self):
        client = mock_client("not json")
        with patch("inspections.services._get_client", return_value=client):
            with self.assertRaises(AIComparisonError):
                compare_images(make_image(), make_image(), "Kitchen", "Oven wall")

    def test_api_failure_raises(self):
        client = MagicMock()
        client.models.generate_content.side_effect = RuntimeError("429 rate limited")
        with patch("inspections.services._get_client", return_value=client):
            with self.assertRaises(AIComparisonError):
                compare_images(make_image(), make_image(), "Kitchen", "Oven wall")

    @override_settings(GEMINI_API_KEY="")
    def test_missing_key_raises(self):
        with self.assertRaises(AIComparisonError):
            compare_images(make_image(), make_image(), "Kitchen", "Oven wall")


class HelperTests(SimpleTestCase):
    def test_photo_rotation_applies_after_exif_and_preserves_the_source(self):
        source = Image.new('RGB', (80, 40), 'black')
        source.paste('white', (0, 0, 20, 20))
        exif = source.getexif()
        exif[274] = 6  # EXIF rotates clockwise by 90 degrees.
        original = io.BytesIO()
        source.save(original, format='JPEG', exif=exif)
        payload = original.getvalue()
        expectations = [(0, (40, 80), (30, 10)), (90, (80, 40), (70, 30)),
                        (180, (40, 80), (10, 70)), (270, (80, 40), (10, 10))]
        for rotation, dimensions, corner in expectations:
            with self.subTest(rotation=rotation):
                with Image.open(io.BytesIO(prepare_image(payload, rotation))) as result:
                    self.assertEqual(result.size, dimensions)
                    self.assertGreater(result.getpixel(corner)[0], 230)
                    self.assertIsNone(result.getexif().get(274))
        with Image.open(io.BytesIO(payload)) as unchanged:
            self.assertEqual(unchanged.getexif()[274], 6)
        with self.assertRaises(ValueError):
            prepare_image(payload, 45)


    def test_blank_fields_become_none(self):
        message = build_message("Bathroom", "Toilet")
        self.assertIn("Landlord notes: None", message)
        self.assertIn("Known issues at move-in: None", message)

    def test_large_photos_get_resized(self):
        out = Image.open(io.BytesIO(prepare_image(make_image(4032, 3024))))
        self.assertEqual(max(out.size), 1500)
        self.assertEqual(out.format, "JPEG")
