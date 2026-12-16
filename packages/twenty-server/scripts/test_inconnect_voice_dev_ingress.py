import importlib.util
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch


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

    def test_permanent_ingress_checks_shared_owner_and_never_uses_quick_metrics(self):
        host = voice.PERMANENT_HOST
        config = {key: value.replace(self.host, host) for key, value in self.config.items()}
        shared_connector = Mock()
        rejected = (403, b'{"statusCode":403}')
        with patch.object(voice, "probe") as quick, \
             patch.object(voice, "probe_response", return_value=rejected) as local, \
             patch.object(voice, "public_response", return_value=rejected) as public:
            result = voice.check_ingress(config, verify_named_connector=shared_connector)
        quick.assert_not_called()
        shared_connector.assert_called_once_with()
        self.assertEqual(result["host"], host)
        self.assertEqual(len(result["webhooks"]), 6)
        self.assertEqual(local.call_count, 6)
        self.assertTrue(all(call.args[0].startswith(voice.PROXY + voice.VOICE_PATH)
                            for call in local.call_args_list))
        self.assertTrue(all(call.args[0] == host and call.args[2] == "POST"
                            for call in public.call_args_list))

    def test_permanent_public_403_must_match_nest_rejection(self):
        config = {key: value.replace(self.host, voice.PERMANENT_HOST) for key, value in self.config.items()}
        with patch.object(voice, "probe_response", return_value=(403, b'{"statusCode":403}')), \
             patch.object(voice, "public_response", return_value=(403, b"error code: 1010")):
            with self.assertRaisesRegex(RuntimeError, "twiml returned 403 but did not match Nest"):
                voice.check_ingress(config, verify_named_connector=Mock())

    def test_permanent_public_probes_identify_the_verifier(self):
        host = voice.PERMANENT_HOST
        with patch.object(voice, "probe_response", return_value=(404, b"")) as probe:
            self.assertEqual(voice.public_get_code(host, "/healthz"), 404)
        probe.assert_called_once_with(f"https://{host}/healthz", "GET",
                                      headers={"User-Agent": voice.PERMANENT_PROBE_AGENT}, body_limit=0)

    def test_permanent_ingress_fails_closed_without_named_owner(self):
        config = {key: value.replace(self.host, voice.PERMANENT_HOST)
                  for key, value in self.config.items()}
        with patch.object(voice, "probe") as local, patch.object(voice, "public_request_code") as public:
            with self.assertRaisesRegex(RuntimeError, "requires the managed Named Tunnel"):
                voice.check_ingress(config)
            local.assert_not_called()
            public.assert_not_called()

    def test_permanent_ingress_rejects_mixed_signature_origins(self):
        config = {**self.config, "INCONNECT_VOICE_URL":
                  self.config["INCONNECT_VOICE_URL"].replace(self.host, voice.PERMANENT_HOST)}
        with patch.object(voice, "probe") as local, patch.object(voice, "public_request_code") as public:
            with self.assertRaisesRegex(RuntimeError, "different public Voice origins"):
                voice.check_ingress(config, verify_named_connector=Mock())
            local.assert_not_called()
            public.assert_not_called()

    def test_skips_recordings_when_recovery_is_off(self):
        config = {**self.config, "INCONNECT_VOICE_RECORDING_RECOVERY": "false"}
        with patch.object(voice, "probe", side_effect=[200] + [403] * 5), \
             patch.object(voice, "public_request_code", return_value=403):
            self.assertNotIn("recording-hook", voice.check_ingress(config)["webhooks"])


class PermanentVoiceLauncherTest(unittest.TestCase):
    def test_focal_mode_uses_existing_connector_without_stack_preflight(self):
        launch_spec = importlib.util.spec_from_file_location(
            'inconnect_dev_local_start', Path(__file__).with_name('inconnect-dev-local-start.py'),
        )
        launcher = importlib.util.module_from_spec(launch_spec)
        with patch.dict(sys.modules, {launch_spec.name: launcher}):
            launch_spec.loader.exec_module(launcher)
            import inconnect_dev_local_meta as named
            import inconnect_dev_local_voice as operational

            config, _ = operational.desired_urls(launcher.voice.PERMANENT_HOST)
            log_artifact = {"host": launcher.voice.PERMANENT_HOST, "webhooks": {}}

            def verify_ingress(actual, *, verify_named_connector):
                self.assertEqual(actual, config)
                verify_named_connector()
                return log_artifact

            args = SimpleNamespace(verificar_voice_permanente=True)
            with TemporaryDirectory() as directory, \
                 patch.object(launcher, 'capture', return_value='mock-head'), \
                 patch.object(launcher, 'app_config', return_value=(b'', config)), \
                 patch.object(launcher, 'verify_nginx_config'), \
                 patch.object(launcher, 'listener', side_effect=[{345}, {678}] * 2), \
                 patch.object(launcher, 'nginx_owner', return_value=True), \
                 patch.object(launcher, 'nest_owner', return_value=True), \
                 patch.object(launcher, 'preflight') as preflight, \
                 patch.object(operational, 'check_effective') as check_effective, \
                 patch.object(operational, 'ensure_tunnel') as quick, \
                 patch.object(operational, 'twilio_resources') as twilio, \
                 patch.object(named, 'managed_process', return_value=123), \
                 patch.object(named, 'wait_for_edge') as ready, \
                 patch.object(launcher.voice, 'check_ingress', side_effect=verify_ingress), \
                 patch.object(launcher.voice, 'public_get_code', side_effect=[404, 403, 404, 404, 404, 404]):
                first_run = Path(directory) / 'blocked'
                first_run.mkdir()
                self.assertEqual(launcher.start_services(first_run, args), 1)
                self.assertIn('/healthz devolvió HTTP 403 y debe devolver 404.',
                              (first_run / 'startup.log').read_text())
                self.assertFalse((first_run / 'voice-ingress.json').exists())
                self.assertEqual(launcher.start_services(Path(directory), args), 0)
                evidence = json.loads((Path(directory) / 'voice-ingress.json').read_text())
                self.assertEqual(evidence['privateRoutes'], {
                    '/': 404, '/healthz': 404, '/graphql': 404,
                    '/auth/inconnect-voice/recording-settings': 404,
                })
            preflight.assert_not_called()
            quick.assert_not_called()
            twilio.assert_not_called()
            self.assertEqual(check_effective.call_count, 2)
            check_effective.assert_called_with(678, config)
            self.assertEqual(ready.call_args.args[0], 123)
            self.assertEqual(ready.call_args.args[2], (named.METRICS_PORT,))
            self.assertEqual(ready.call_args.kwargs, {'child': None, 'seconds': 0})


if __name__ == "__main__":
    unittest.main()
