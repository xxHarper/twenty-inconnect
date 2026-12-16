"""Lifecycle of the DEV-LOCAL-R1 Meta ingress and its existing Named Tunnel."""

import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import time

from inconnect_dev_local_start import (
    ENV, NGINX, ROOT, StartupError, check, dead_pidfile, listener, private_file,
    proc_args, proc_link, read_pid, request_http, stop_owned,
)


PUBLIC_ORIGIN = 'https://meta-dev.inconnect.mx'
INGRESS = ROOT / 'meta-ingress'
PROXY_PORT = 34081
METRICS_PORT = 34082
CLOUDFLARED = ROOT / 'voice-r6/cloudflared'
TOKEN = ROOT.parent / '.config/twenty-dev/tunnel.token'
PID_RECORD = ROOT / 'run/meta-named-tunnel.json'
BOOT_ID = Path('/proc/sys/kernel/random/boot_id')
PROXY_DIGEST = '0a3b7b391e471a7f88f35da4945b1d19dc72e00383e420ba8b21b1666ad70b31'
PROXY_ARGS = [os.fsencode(arg) for arg in (NGINX, '-p', f'{INGRESS}/', '-c', 'nginx.conf')]
# Explicit empty config and environment prevent implicit credentials, origin
# overrides and exposure of the metrics listener.
TUNNEL_ARGS = [os.fsencode(arg) for arg in (
    CLOUDFLARED, 'tunnel', '--config', '/dev/null', '--no-autoupdate',
    '--metrics', f'127.0.0.1:{METRICS_PORT}', 'run', '--token-file', TOKEN,
)]
MANUAL_ARGS = [b'tunnel', b'run', b'--token-file', os.fsencode(TOKEN)]
MANUAL_SAFE_ARGS = [
    b'tunnel', b'--config', b'/dev/null', b'--no-autoupdate',
    b'run', b'--token-file', os.fsencode(TOKEN),
]
MANUAL_METRICS_PORTS = range(20241, 20246)
VOICE_QUICK_ARGS = [
    b'--config', b'/dev/null', b'tunnel', b'--no-autoupdate', b'--metrics',
    b'127.0.0.1:32998', b'--url', b'http://127.0.0.1:34080',
]


def verify_connector_config():
    check(os.getuid() == os.geteuid() != 0, 'Meta requiere el usuario local sin privilegios.')
    try:
        private_file(TOKEN.parent, 0o700, directory=True)
        check(TOKEN.resolve() == TOKEN, 'La ruta privada del token Meta contiene enlaces.')
        # Open for readability and verify permissions without reading any bytes.
        with os.fdopen(os.open(TOKEN, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), 'rb') as token:
            info = os.fstat(token.fileno())
    except OSError as error:
        raise StartupError('El archivo privado de token Meta está ausente o no es legible.') from error
    check(stat.S_ISREG(info.st_mode) and info.st_uid == os.getuid()
          and stat.S_IMODE(info.st_mode) == 0o600 and info.st_size > 0,
          'Token Meta vacío o con propietario, tipo o permisos inseguros.')
    try:
        private_file(CLOUDFLARED, 0o700)
        result = subprocess.run([*TUNNEL_ARGS[:-2], b'--help'], cwd=INGRESS, env=ENV,
                                stdin=subprocess.DEVNULL, capture_output=True, timeout=5)
    except (OSError, subprocess.SubprocessError) as error:
        raise StartupError('El binario instalado de cloudflared Meta no está disponible.') from error
    check(result.returncode == 0 and re.search(rb'(?m)^\s*--token-file\s', result.stdout),
          'cloudflared no admite la invocación con archivo de token.')


def process_start(pid):
    # comm in /proc/PID/stat is parenthesized and may contain spaces or ')'.
    fields = Path(f'/proc/{pid}/stat').read_bytes().rsplit(b') ', 1)[1].split()
    if fields[0] in (b'Z', b'X'):
        raise ProcessLookupError(pid)
    return int(fields[19])


def known_binary(pid):
    return (Path(f'/proc/{pid}').stat().st_uid == os.getuid()
            and proc_link(pid, 'exe') == str(CLOUDFLARED))


def managed_process():
    try:
        private_file(PID_RECORD, 0o600)
        record = json.loads(PID_RECORD.read_bytes())
    except FileNotFoundError:
        return None
    except ValueError as error:
        raise StartupError('Registro PID de Meta inválido.') from error
    check(isinstance(record, dict) and type(record.get('pid')) is int and record['pid'] > 1
          and type(record.get('start')) is int and record['start'] > 0
          and isinstance(record.get('boot'), str), 'Registro PID de Meta inválido.')
    pid = record['pid']
    try:
        if record['boot'] != BOOT_ID.read_text().strip() or record['start'] != process_start(pid):
            return None
        check(known_binary(pid) and proc_args(pid) == TUNNEL_ARGS and proc_link(pid, 'cwd') == str(INGRESS),
              'El PID registrado de Meta cambió de identidad.')
        return pid
    except (FileNotFoundError, ProcessLookupError):
        return None


def manual_process(pid, args):
    if not known_binary(pid) or args[1:] not in (MANUAL_ARGS, MANUAL_SAFE_ARGS):
        return False
    environ = Path(f'/proc/{pid}/environ').read_bytes().split(b'\0')
    if os.fsencode(f'HOME={TOKEN.parents[2]}') not in environ or any(
        line.startswith((b'TUNNEL_', b'CLOUDFLARED_')) for line in environ
    ):
        return False
    if args[1:] == MANUAL_SAFE_ARGS:
        return True
    # The operator's original command uses default config discovery. A local config
    # could supply a token that takes precedence over the approved file.
    config_dirs = (
        TOKEN.parents[2] / '.cloudflared', TOKEN.parents[2] / '.cloudflare-warp',
        TOKEN.parents[2] / 'cloudflare-warp', Path('/etc/cloudflared'),
        Path('/usr/local/etc/cloudflared'),
    )
    for directory in config_dirs:
        for name in ('config.yml', 'config.yaml'):
            try:
                (directory / name).lstat()
            except FileNotFoundError:
                continue
            return False
    return True


def discover_connectors(managed_pid):
    manual = []
    conflicts = []
    for proc in Path('/proc').iterdir():
        if not proc.name.isdecimal():
            continue
        pid = int(proc.name)
        try:
            if pid == managed_pid or (proc / 'comm').read_bytes().strip() != b'cloudflared':
                continue
        except (FileNotFoundError, ProcessLookupError):
            continue
        try:
            start = process_start(pid)
            args = proc_args(pid)
            if known_binary(pid) and args[1:] == VOICE_QUICK_ARGS:
                continue
            if manual_process(pid, args) and process_start(pid) == start:
                manual.append((pid, start))
            else:
                conflicts.append(pid)
        except (FileNotFoundError, ProcessLookupError):
            continue
        except PermissionError:
            conflicts.append(pid)
    candidates = conflicts + [pid for pid, _ in manual] + ([managed_pid] if managed_pid else [])
    check(not conflicts and len(manual) + bool(managed_pid) <= 1,
          f'Conflicto de identidad cloudflared · PID {sorted(candidates)}. '
          'Revisar las terminales antes de la transición.')
    return manual[0] if manual else None


def proxy_path():
    private_file(INGRESS, 0o700, directory=True)
    path_file = INGRESS / 'webhook-path.private'
    config = INGRESS / 'nginx.conf'
    private_file(path_file, 0o600)
    private_file(config, 0o600)
    path = path_file.read_bytes().removesuffix(b'\n')
    check(re.fullmatch(rb'/webhooks/inconnect-messaging/meta/whatsapp/'
                       rb'[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}', path),
          'Ruta privada del proxy Meta inválida.')
    raw = config.read_bytes()
    check(raw.count(path) == 2
          and hashlib.sha256(raw.replace(path, b'@META_WEBHOOK@')).hexdigest() == PROXY_DIGEST,
          'El filtro aprobado del proxy Meta cambió.')
    return path.decode('ascii')


def proxy_owner(pids):
    pid_file = INGRESS / 'nginx.pid'
    private_file(pid_file, 0o600)
    pid = read_pid(pid_file)
    return (pid in pids and Path(f'/proc/{pid}').stat().st_uid == os.getuid()
            and proc_link(pid, 'exe') == str(NGINX)
            and proc_args(pid) == [b'nginx: master process ' + b' '.join(PROXY_ARGS)])


def ensure_proxy(ensure, launch):
    def start_proxy():
        pid_file = INGRESS / 'nginx.pid'
        stale = dead_pidfile(pid_file)
        launch('meta-nginx-test', [*PROXY_ARGS, b'-t'], silent=True)
        check(not listener(PROXY_PORT) and dead_pidfile(pid_file) == stale,
              'El listener o PID de Nginx Meta cambió antes de arrancar.')
        launch('meta-nginx', PROXY_ARGS, silent=True)

    ensure('Proxy Meta', PROXY_PORT, proxy_owner, start_proxy,
           lambda: request_http(PROXY_PORT, 'GET', '/')[0] == 404)


def wait_for_edge(pid, still_owns, ports, child, seconds):
    deadline = time.monotonic() + seconds
    while True:
        if child is not None and child.poll() is not None:
            raise StartupError(f'cloudflared Meta terminó con código {child.returncode}.')
        check(still_owns(), 'Cambió la identidad del conector Meta durante la comprobación.')
        for port in ports:
            if listener(port) != {pid}:
                continue
            try:
                ready = request_http(port, 'GET', '/ready')[0] == 200
            except (OSError, http.client.HTTPException):
                ready = False
            if ready and still_owns() and listener(port) == {pid}:
                return
        if time.monotonic() >= deadline:
            raise StartupError('cloudflared Meta iniciado, conexión al edge sin acreditar. '
                               'Comprobar de nuevo con --meta --verificar.')
        time.sleep(0.5)


def verify_webhook(path):
    # An empty challenge is rejected before application lookup. The request has
    # no query, signature, provider payload or redirect following.
    local_status, local_body = request_http(PROXY_PORT, 'GET', path)
    check(local_status == 403, f'El webhook Meta local devolvió HTTP {local_status}; se esperaba 403.')
    public = subprocess.run(
        ['/usr/bin/curl', '--disable', '--silent', '--max-time', '5', '--max-filesize', '4096',
         '--proto', '=https', '--write-out', '\n%{http_code}', '--config', '-'],
        input=f'url = "{PUBLIC_ORIGIN}{path}"\n'.encode(), env=ENV,
        capture_output=True, timeout=6,
    )
    public_body, _, status = public.stdout.rpartition(b'\n')
    code = status.decode('ascii') if re.fullmatch(rb'[0-9]{3}', status) else 'sin respuesta'
    check(public.returncode == 0 and status == b'403' and public_body == local_body,
          f'El HTTPS permanente de Meta no devolvió el mismo rechazo que Nest '
          f'(HTTP {code}, curl {public.returncode}).')


def check_meta(args, run, log, launch, ensure):
    path = proxy_path()
    verify_connector_config()
    private_file(PID_RECORD.parent, 0o700, directory=True)
    managed_pid = managed_process()
    manual = discover_connectors(managed_pid)

    if manual:
        log(f'Meta · conector externo reconocido · PID {manual[0]}.')
    elif managed_pid is not None:
        log(f'Meta · conector administrado existente · PID {managed_pid}.')
    ensure_proxy(ensure, launch)

    child = None
    if manual:
        pid, start = manual

        def still_owns():
            return process_start(pid) == start and manual_process(pid, proc_args(pid))

        ports = MANUAL_METRICS_PORTS
    else:
        if managed_pid is None:
            check(not args.verificar, 'No hay conector Meta en ejecución.')
            check(not listener(METRICS_PORT), 'Puerto local de métricas Meta ocupado.')
            check(discover_connectors(None) is None, 'Apareció un conector externo Meta. Volver a verificar.')
            child = launch('meta-cloudflared', TUNNEL_ARGS, cwd=INGRESS, detach=True, silent=True)
            managed_pid = child.pid
            log(f'Meta · conector administrado iniciado · PID {managed_pid}.')
            record = {'pid': managed_pid, 'start': process_start(managed_pid),
                      'boot': BOOT_ID.read_text().strip()}
            staged = run / PID_RECORD.name
            with staged.open('x') as output:
                json.dump(record, output)
            staged.replace(PID_RECORD)
        pid = managed_pid

        def still_owns():
            return managed_process() == pid

        ports = (METRICS_PORT,)

    wait_for_edge(pid, still_owns, ports, child, seconds=0 if args.verificar else 30)
    log('Meta · conexión al edge acreditada por /ready en loopback.')
    verify_webhook(path)
    log(f'Meta · webhook accesible en {PUBLIC_ORIGIN}; el challenge sin credenciales recibe HTTP 403.')


def stop_meta(log):
    private_file(PID_RECORD.parent, 0o700, directory=True)
    pid = managed_process()
    if pid is None:
        log('Meta · sin conector administrado que detener.')
        return
    stop_owned(pid, lambda candidate: managed_process() == candidate)
    PID_RECORD.unlink()
    log(f'Meta · conector administrado detenido · PID {pid}.')
