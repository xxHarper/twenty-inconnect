import importlib.util
from pathlib import Path
import unittest
from unittest.mock import patch


spec = importlib.util.spec_from_file_location(
    "inconnect_voice_dev", Path(__file__).with_name("inconnect-voice-dev.py"),
)
voice = importlib.util.module_from_spec(spec)
spec.loader.exec_module(voice)


class InconnectVoiceIngressTest(unittest.TestCase):
    host = "voice-pilot.trycloudflare.com"
    config = {
        "INCONNECT_VOICE_URL": f"https://{host}/auth/inconnect-voice/twiml",
        "INCONNECT_VOICE_INBOUND_URL": f"https://{host}/auth/inconnect-voice/inbound",
        "INCONNECT_VOICE_ENABLE_INBOUND": "true",
        "INCONNECT_VOICE_ENABLE_OUTBOUND": "true",
        "INCONNECT_VOICE_ENABLE_V3": "true",
        "INCONNECT_VOICE_RECORDING_RECOVERY": "true",
    }

    def test_running_connector_without_ready_connections_fails(self):
        with patch.object(voice, "probe", return_value=503), \
             patch.object(voice, "public_request_code") as public:
            with self.assertRaisesRegex(RuntimeError, "no ready connections"):
                voice.check_ingress(self.config)
            public.assert_not_called()

    def test_local_guard_does_not_mask_edge_502(self):
        with patch.object(voice, "probe", side_effect=[200, 403]), \
             patch.object(voice, "public_request_code", return_value=502):
            with self.assertRaisesRegex(RuntimeError, "Public unsigned Voice twiml request returned 502"):
                voice.check_ingress(self.config)

    def test_public_unsigned_request_must_not_be_accepted(self):
        with patch.object(voice, "probe", side_effect=[200, 403]), \
             patch.object(voice, "public_request_code", return_value=200):
            with self.assertRaisesRegex(RuntimeError, "Public unsigned Voice twiml request returned 200"):
                voice.check_ingress(self.config)

    def test_checks_both_directions_and_canonical_conference_and_recording_routes(self):
        with patch.object(voice, "probe", side_effect=[200] + [403] * 6), \
             patch.object(voice, "public_request_code", return_value=403) as public:
            result = voice.check_ingress(self.config)
        self.assertEqual(
            set(result["webhooks"]),
            {"twiml", "inbound", "call-progress", "inbound-progress", "conference-hook", "recording-hook"},
        )
        self.assertTrue(all(request.args[2] == "POST" for request in public.call_args_list))
        paths = [request.args[1] for request in public.call_args_list]
        self.assertTrue(any(path.endswith("&source=number") for path in paths))
        self.assertTrue(any(path.endswith("&kind=room") for path in paths))
        self.assertTrue(any("&segment=" in path for path in paths))

    def test_skips_recordings_when_recovery_is_off(self):
        config = {**self.config, "INCONNECT_VOICE_RECORDING_RECOVERY": "false"}
        with patch.object(voice, "probe", side_effect=[200] + [403] * 5), \
             patch.object(voice, "public_request_code", return_value=403):
            self.assertNotIn("recording-hook", voice.check_ingress(config)["webhooks"])


if __name__ == "__main__":
    unittest.main()
