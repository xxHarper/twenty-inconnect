"""Source-only checks with synthetic processes, files and HTTP responses."""

from contextlib import ExitStack
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch


spec = importlib.util.spec_from_file_location(
    'inconnect_dev_local_start', Path(__file__).with_name('inconnect-dev-local-start.py'),
)
launcher = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = launcher
spec.loader.exec_module(launcher)
import inconnect_dev_local_meta as meta


class MetaLifecycleTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.settings = ExitStack()
        self.addCleanup(self.settings.close)
        self.pidfile = self.root / 'tunnel.json'
        self.change('PID_RECORD', self.pidfile)
        self.change('BOOT_ID', self.root / 'boot')
        meta.BOOT_ID.write_text('test-boot\n')
        self.launch = Mock(return_value=SimpleNamespace(pid=1234))
        self.ensure = Mock()
        self.log = Mock()
        self.path = '/webhooks/inconnect-messaging/meta/whatsapp/00000000-0000-0000-0000-000000000000'

    def change(self, name, value):
        self.settings.enter_context(patch.object(meta, name, value))

    def prepare(self):
        self.change('proxy_path', Mock(return_value=self.path))
        self.change('verify_connector_config', Mock())
        self.change('listener', Mock(return_value=set()))
        self.change('process_start', Mock(return_value=321))
        self.change('managed_process', Mock(return_value=None))
        self.change('discover_connectors', Mock(return_value=None))
        self.change('wait_for_edge', Mock())
        self.change('verify_webhook', Mock())

    def start(self, observe=False):
        meta.check_meta(SimpleNamespace(verificar=observe), self.root,
                        self.log, self.launch, self.ensure)

    def test_normal_start_registers_safe_detached_invocation_and_reuses_it(self):
        self.prepare()
        previous_umask = os.umask(0o077)
        self.addCleanup(os.umask, previous_umask)
        self.start()
        self.launch.assert_called_once_with('meta-cloudflared', meta.TUNNEL_ARGS,
                                            cwd=meta.INGRESS, detach=True, silent=True)
        self.assertEqual(json.loads(self.pidfile.read_text()),
                         {'pid': 1234, 'start': 321, 'boot': 'test-boot'})
        self.assertEqual(self.pidfile.stat().st_mode & 0o777, 0o600)
        self.assertEqual(meta.TUNNEL_ARGS[-2:], [b'--token-file', os.fsencode(meta.TOKEN)])
        self.assertIn(b'--no-autoupdate', meta.TUNNEL_ARGS)
        self.assertIn(b'127.0.0.1:34082', meta.TUNNEL_ARGS)
        self.assertTrue({'TUNNEL_TOKEN', 'TUNNEL_TOKEN_FILE'}.isdisjoint(meta.ENV))
        for banned in (b'trycloudflare', b'--url', b'--token=', b'--token '):
            self.assertNotIn(banned, b' '.join(meta.TUNNEL_ARGS))
        self.assertNotIn(str(meta.TOKEN), str(self.log.call_args_list))
        meta.managed_process.return_value = 1234
        self.start()
        self.launch.assert_called_once()
        meta.verify_webhook.assert_called_with(self.path)

    def test_external_is_reused_and_stop_does_not_signal(self):
        self.prepare()
        meta.discover_connectors.return_value = (2345, 654)
        self.start()
        self.launch.assert_not_called()
        self.assertFalse(self.pidfile.exists())
        self.assertEqual(meta.wait_for_edge.call_args.args[2], meta.MANUAL_METRICS_PORTS)
        with patch.object(meta, 'stop_owned') as stop:
            meta.stop_meta(self.log)
        stop.assert_not_called()

    def test_recognizes_original_manual_args_without_reading_token(self):
        fake_home = self.root / 'alberto'
        self.change('TOKEN', fake_home / '.config/twenty-dev/tunnel.token')
        args = [b'cloudflared', b'tunnel', b'run', b'--token-file', os.fsencode(meta.TOKEN)]
        self.change('MANUAL_ARGS', args[1:])
        with patch.object(meta, 'known_binary', return_value=True), \
             patch.object(meta.Path, 'read_bytes', return_value=os.fsencode(f'HOME={fake_home}\0')):
            self.assertTrue(meta.manual_process(2345, args))
            self.assertFalse(meta.manual_process(2345, args + [b'--token', b'fixture']))

    def test_conflicting_named_connector_does_not_start(self):
        self.prepare()
        meta.discover_connectors.side_effect = launcher.StartupError('Conflicto')
        with self.assertRaisesRegex(launcher.StartupError, 'Conflicto'):
            self.start()
        self.launch.assert_not_called()
        self.ensure.assert_not_called()

    def test_observe_never_spawns(self):
        self.prepare()
        with self.assertRaisesRegex(launcher.StartupError, 'No hay conector'):
            self.start(observe=True)
        self.launch.assert_not_called()

    def test_proxy_failure_never_starts_connector(self):
        self.prepare()
        self.ensure.side_effect = launcher.StartupError('Proxy Meta está detenido.')
        with self.assertRaisesRegex(launcher.StartupError, 'Proxy Meta'):
            self.start()
        self.launch.assert_not_called()
        meta.verify_webhook.assert_not_called()

    def test_disconnected_connector_reports_degraded_and_reconnects_without_spawn(self):
        self.change('listener', Mock(return_value={1234}))
        self.change('request_http', Mock(side_effect=[(503, b''), (200, b'')]))
        with self.assertRaisesRegex(launcher.StartupError, 'sin acreditar'):
            meta.wait_for_edge(1234, lambda: True, (meta.METRICS_PORT,), None, seconds=0)
        meta.wait_for_edge(1234, lambda: True, (meta.METRICS_PORT,), None, seconds=0)
        self.launch.assert_not_called()

    def test_foreign_metrics_listener_is_not_readiness(self):
        self.change('listener', Mock(return_value={9999}))
        self.change('request_http', Mock())
        with self.assertRaisesRegex(launcher.StartupError, 'sin acreditar'):
            meta.wait_for_edge(1234, lambda: True, (meta.METRICS_PORT,), None, seconds=0)
        meta.request_http.assert_not_called()

    def test_owned_stop_and_replaced_pid(self):
        self.pidfile.write_text('{}')
        self.change('managed_process', Mock(side_effect=[1234, 1234]))
        with patch.object(meta, 'stop_owned', side_effect=lambda pid, owns: self.assertTrue(owns(pid))) as stop:
            meta.stop_meta(self.log)
        stop.assert_called_once()
        self.assertFalse(self.pidfile.exists())

        self.pidfile.write_text('{}')
        self.change('managed_process', Mock(side_effect=[1234, None]))
        with patch.object(meta, 'stop_owned', side_effect=lambda pid, owns: launcher.check(
            owns(pid), 'Identidad cambiada'
        )):
            with self.assertRaisesRegex(launcher.StartupError, 'Identidad cambiada'):
                meta.stop_meta(self.log)
        self.assertTrue(self.pidfile.exists())

    def test_meta_only_launcher_does_not_enter_stack_or_voice_preflight(self):
        args = SimpleNamespace(meta=True, detener_meta=False, verificar=True)
        with patch.object(meta, 'check_meta') as check_meta, \
             patch.object(launcher, 'capture', return_value='synthetic-head'), \
             patch.object(launcher, 'preflight') as stack_preflight:
            self.assertEqual(launcher.start_services(self.root, args), 0)
        check_meta.assert_called_once()
        stack_preflight.assert_not_called()

    def test_stale_start_ticks_cannot_establish_ownership(self):
        self.pidfile.write_text('{"pid": 1234, "start": 321, "boot": "test-boot"}')
        self.pidfile.chmod(0o600)
        self.change('process_start', Mock(return_value=654))
        self.change('known_binary', Mock())
        self.assertIsNone(meta.managed_process())
        meta.known_binary.assert_not_called()

    def test_token_and_binary_failures_before_any_service_action(self):
        token = self.root / 'token'
        binary = self.root / 'cloudflared'
        self.change('TOKEN', token)
        self.change('CLOUDFLARED', binary)
        with self.assertRaisesRegex(launcher.StartupError, 'token Meta está ausente'):
            meta.verify_connector_config()
        token.write_text('synthetic-test-token')
        token.chmod(0o644)
        with self.assertRaisesRegex(launcher.StartupError, 'permisos inseguros'):
            meta.verify_connector_config()
        token.chmod(0o600)
        with patch.object(meta.os, 'open', side_effect=PermissionError):
            with self.assertRaisesRegex(launcher.StartupError, 'no es legible'):
                meta.verify_connector_config()
        with self.assertRaisesRegex(launcher.StartupError, 'binario instalado de cloudflared'):
            meta.verify_connector_config()
        binary.touch(mode=0o700)
        with patch.object(meta.subprocess, 'run', return_value=SimpleNamespace(returncode=0, stdout=b'help')):
            with self.assertRaisesRegex(launcher.StartupError, 'no admite'):
                meta.verify_connector_config()
        self.launch.assert_not_called()

    def test_only_exact_meta_route_is_probed_and_public_guard_must_match(self):
        body = b'{"statusCode":403,"message":"Forbidden"}'
        self.change('request_http', Mock(return_value=(403, body)))
        with patch.object(meta.subprocess, 'run', return_value=SimpleNamespace(
            returncode=0, stdout=body + b'\n403',
        )) as request:
            meta.verify_webhook(self.path)
        meta.request_http.assert_called_once_with(34081, 'GET', self.path)
        command = request.call_args.args[0]
        self.assertNotIn(self.path, ' '.join(command))
        self.assertNotIn('--location', command)
        self.assertEqual(request.call_args.kwargs['input'],
                         f'url = "https://meta-dev.inconnect.mx{self.path}"\n'.encode())
        with patch.object(meta.subprocess, 'run', return_value=SimpleNamespace(
            returncode=0, stdout=b'Edge challenge\n403',
        )):
            with self.assertRaisesRegex(launcher.StartupError, 'mismo rechazo'):
                meta.verify_webhook(self.path)

    def test_proxy_config_change_fails_closed(self):
        self.change('INGRESS', self.root)
        path_file = self.root / 'webhook-path.private'
        config = self.root / 'nginx.conf'
        path_file.write_text(self.path + '\n')
        config.write_text(f'{self.path}\n{self.path}\n')
        for item in (path_file, config):
            item.chmod(0o600)
        self.change('PROXY_DIGEST', hashlib.sha256(b'@META_WEBHOOK@\n@META_WEBHOOK@\n').hexdigest())
        self.assertEqual(meta.proxy_path(), self.path)
        with config.open('a') as file:
            file.write('location /graphql { proxy_pass http://127.0.0.1:33000; }')
        with self.assertRaisesRegex(launcher.StartupError, 'filtro aprobado'):
            meta.proxy_path()


if __name__ == '__main__':
    unittest.main()
