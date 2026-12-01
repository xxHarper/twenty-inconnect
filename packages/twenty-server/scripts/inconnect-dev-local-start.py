"""Daily launcher for the existing Twenty INCONNECT DEV-LOCAL-R1 instance."""

import argparse
import datetime
import importlib.util
import fcntl
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import select
import signal
import stat
import subprocess
import sys
import time

ROOT = Path('/home/alberto/twenty-inconnect-dev-local-r1')
REPO = Path(__file__).resolve().parents[3]
SERVER = REPO / 'packages/twenty-server'
FRONT = REPO / 'packages/twenty-front'
NODE = Path('/home/alberto/.nvm/versions/node/v24.16.0/bin/node')
PG = Path('/usr/lib/postgresql/18/bin')
PGDATA = ROOT / 'postgres'
APP_ENV = ROOT / 'app.env'
REDIS = Path('/usr/bin/redis-server')
REDIS_CONF = ROOT / 'redis.conf'
NGINX_ROOT = ROOT / 'voice-r5-nginx'
NGINX = NGINX_ROOT / 'runtime/usr/sbin/nginx'
NGINX_CONF = NGINX_ROOT / 'nginx.conf'
NGINX_R5B_SHA256 = 'e1c7c0f530b2901a41fc0d80a26e0fbc68f8e4e82a502445ac3f8ca8f9e527d6'
PG_SYSTEM_ID = '7709558439011452493'
ENV = {'PATH': f'{NODE.parent}:/usr/bin:/bin', 'HOME': str(ROOT.parent), 'LANG': 'C.UTF-8', 'LC_ALL': 'C.UTF-8'}
NEST_ENV = ENV | {
    'NODE_HOST': '127.0.0.1',
    'PG_INSTALL_EXTENSIONS': 'false',
    'NODE_PORT': '33000',
    'DISABLE_DB_MIGRATIONS': 'true',
    'DISABLE_CRON_JOBS_REGISTRATION': 'true',
}
VITE_ENV = ENV | {'REACT_APP_SERVER_BASE_URL': 'http://127.0.0.1:33000'}
NEST_ARGS = [f'--env-file={APP_ENV}', 'dist/main.js']
VITE_ARGS = ['--host', '127.0.0.1', '--port', '33001', '--strictPort']
NGINX_ARGS = [str(NGINX), '-p', str(NGINX_ROOT) + '/', '-c', 'nginx.conf']
WEBHOOK = '/auth/inconnect-voice/twiml'

VOICE_SPEC = importlib.util.spec_from_file_location(
    'inconnect_voice_dev', Path(__file__).with_name('inconnect-voice-dev.py')
)
voice = importlib.util.module_from_spec(VOICE_SPEC)
VOICE_SPEC.loader.exec_module(voice)

CHECK_REDIS = r"""
const { spawnSync } = require('node:child_process');
const url = new URL(process.env[process.argv[1]]);
if (url.protocol !== 'redis:' || url.hostname !== '127.0.0.1' || url.port !== '56379') process.exit(1);
const args = ['-h', '127.0.0.1', '-p', '56379', '--raw'];
if (url.username) args.push('--user', decodeURIComponent(url.username));
const env = { PATH: '/usr/bin:/bin' };
if (url.password) env.REDISCLI_AUTH = decodeURIComponent(url.password);
const run = spawnSync('/usr/bin/redis-cli', [...args, 'PING'], { env, encoding: 'utf8', timeout: 3000 });
process.exit(run.status === 0 && run.stdout.trim() === 'PONG' ? 0 : 1);
"""


class StartupError(RuntimeError):
    pass


def check(condition, message):
    if not condition:
        raise StartupError(message)


def capture(command, *, cwd=ROOT):
    return subprocess.check_output(command, cwd=cwd, env=ENV, text=True, stderr=subprocess.DEVNULL, timeout=15)


def private_file(path, mode, directory=False):
    info = path.lstat()
    file_type = stat.S_ISDIR if directory else stat.S_ISREG
    check(file_type(info.st_mode) and info.st_uid == os.getuid() and stat.S_IMODE(info.st_mode) == mode,
          f'Permisos inesperados en {path}.')


def listener(port):
    rows = capture(['/usr/bin/ss', '-H', '-ltnp', f'sport = :{port}']).splitlines()
    if not rows:
        return set()
    check(len(rows) == 1 and rows[0].split()[3] == f'127.0.0.1:{port}',
          f'El puerto {port} tiene un listener ajeno o fuera de loopback.')
    pids = {int(pid) for pid in re.findall(r'pid=(\d+)', rows[0])}
    check(bool(pids), f'No se pudo identificar el proceso que escucha en {port}.')
    return pids


def read_pid(path):
    lines = path.read_bytes().splitlines()
    check(bool(lines) and re.fullmatch(rb'[1-9][0-9]*', lines[0]) and int(lines[0]) > 1,
          f'PID inválido en {path}.')
    return int(lines[0])


def dead_pidfile(path):
    if not path.exists():
        return None
    pid = read_pid(path)
    check(not Path(f'/proc/{pid}').exists(), f'El PID {pid} de {path.name} sigue presente. Revisar antes de arrancar.')
    return pid


def proc_link(pid, field):
    return os.readlink(f'/proc/{pid}/{field}')


def proc_args(pid):
    return Path(f'/proc/{pid}/cmdline').read_bytes().rstrip(b'\0').split(b'\0')


def env_has(pid, key, value):
    return os.fsencode(f'{key}={value}') in Path(f'/proc/{pid}/environ').read_bytes().split(b'\0')


def pid_owner(pids, pidfile, binary, cwd):
    pid = read_pid(pidfile)
    return pids == {pid} and proc_link(pid, 'exe') == str(binary) and proc_link(pid, 'cwd') == str(cwd)


def nest_owner(pids):
    if len(pids) != 1:
        return False
    pid = next(iter(pids))
    args = proc_args(pid)[1:]
    return (Path(f'/proc/{pid}').stat().st_uid == os.getuid()
            and proc_link(pid, 'exe') == str(NODE) and proc_link(pid, 'cwd') == str(SERVER)
            and args in ([os.fsencode(arg) for arg in NEST_ARGS],
                         [b'--env-file', os.fsencode(APP_ENV), b'dist/main.js'])
            and all(env_has(pid, key, NEST_ENV[key]) for key in ('NODE_HOST', 'PG_INSTALL_EXTENSIONS')))


def vite_owner(pids):
    if len(pids) != 1:
        return False
    pid = next(iter(pids))
    return (proc_link(pid, 'exe') == str(NODE) and proc_link(pid, 'cwd') == str(FRONT)
            and len(proc_args(pid)) == len(VITE_ARGS) + 2
            and Path(os.fsdecode(proc_args(pid)[1])).resolve() == (REPO / 'node_modules/.bin/vite').resolve()
            and proc_args(pid)[-len(VITE_ARGS):] == [os.fsencode(arg) for arg in VITE_ARGS]
            and env_has(pid, 'REACT_APP_SERVER_BASE_URL', VITE_ENV['REACT_APP_SERVER_BASE_URL']))


def nginx_owner(pids):
    pid = read_pid(NGINX_ROOT / 'nginx.pid')
    flag = os.fsencode(f'-p {NGINX_ROOT}/ -c nginx.conf')
    return pid in pids and proc_link(pid, 'exe') == str(NGINX) and flag in b' '.join(proc_args(pid))


def node_service_pending(cwd, entry, label):
    # The lock serializes this launcher. Refuse a Node entry started outside it
    # if that process has not bound its port yet.
    for proc in Path('/proc').iterdir():
        if not proc.name.isdecimal():
            continue
        try:
            if os.readlink(proc / 'cwd') == str(cwd) and os.readlink(proc / 'exe') == str(NODE):
                if entry(proc_args(int(proc.name))):
                    raise StartupError(f'{label} PID {proc.name} existe pero aún no escucha. Volver a verificar.')
        except (FileNotFoundError, PermissionError, ProcessLookupError):
            continue


def queue_workers():
    pids = []
    for process in Path('/proc').iterdir():
        if not process.name.isdecimal():
            continue
        pid = int(process.name)
        try:
            if proc_link(pid, 'cwd') == str(SERVER) and proc_link(pid, 'exe') == str(NODE):
                if any(arg.removesuffix(b'.js').endswith(b'dist/queue-worker/queue-worker')
                       for arg in proc_args(pid)[1:]):
                    pids.append(pid)
        except (FileNotFoundError, PermissionError, ProcessLookupError):
            continue
    return pids


def request_http(port, method, path):
    conn = http.client.HTTPConnection('127.0.0.1', port, timeout=4)
    try:
        kwargs = {'body': 'probe=startup', 'headers': {'Content-Type': 'application/x-www-form-urlencoded'}}
        conn.request(method, path, **(kwargs if method == 'POST' else {}))
        response = conn.getresponse()
        return response.status, response.read(131072)
    finally:
        conn.close()


def private_command(command, *, env=NEST_ENV):
    return subprocess.run(command, cwd=SERVER, env=env, stdin=subprocess.DEVNULL,
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=9).returncode


def inspect_recording():
    result = subprocess.run(
        [NODE, 'dist/database/scripts/inconnect-voice-v4/install.js', '--inspect'],
        cwd=SERVER, env=ENV, capture_output=True, check=True, timeout=25,
    )
    state = json.loads(result.stdout)
    check(state.get('state') == 'installed', 'El esquema V4 esperado no está disponible.')
    return state


def verify_redis(run):
    path = ROOT/'credentials/redis'
    private_file(path, 0o600)
    identity_env = ENV | {'REDISCLI_AUTH': path.read_text().strip()}
    def ask(endpoint, *args):
        return subprocess.check_output(
            ['/usr/bin/redis-cli','--raw','-e','--user','dev_local_r1_admin',*endpoint,*args],
            env=identity_env,text=True,stderr=subprocess.DEVNULL,timeout=5).strip()
    sock=['-s',str(ROOT/'run/redis.sock')]
    tcp=['-h','127.0.0.1','-p','56379']
    def identify(endpoint):
        return dict(line.split(':',1) for line in ask(endpoint,'INFO','server').splitlines() if ':' in line)
    local,remote=identify(sock),identify(tcp)
    check(bool(re.fullmatch(r'[0-9a-f]{40}',local['run_id'])) and local['run_id']==remote['run_id']
          and int(remote['process_id'])==read_pid(ROOT/'run/redis.pid')
          and ask(sock,'CONFIG','GET','dir').splitlines()==['dir',str(ROOT/'redis')]
          and ask(sock,'CONFIG','GET','appendonly').splitlines()==['appendonly','yes']
          and ask(tcp,'PING')=='PONG', 'Redis dedicado no coincide por TCP, socket y AOF.')
    (run/'redis-identity.json').write_text(json.dumps({'matchingSocketAndTcp':True,'persistentAof':True})+'\n')


def check_storage(path):
    private_file(path, 0o700, directory=True)
    disk = os.statvfs(path)
    check(path.resolve() == path and os.access(path, os.R_OK | os.W_OK | os.X_OK)
          and not disk.f_flag & os.ST_RDONLY and disk.f_bavail > 0 and disk.f_favail > 0,
          f'Almacenamiento privado no disponible: {path.name}.')


def verify_nginx_config():
    for name,digest in {
        'voice-v2-inbound.conf':'6ae0be559704a1addc5b2a9905bab9ec092dbe92a2505de0765f676d82380a6a',
        'voice-v3-conference.conf':'ecf7438b48fa11d9de25d463d44b10492ee6e73af0221c88c8109762ceb4ebee',
        'voice-v4-recording.conf':'b6f16c927b30207b7967f2842d369ea50bcfc5f965f96c78722fbbf5e34db795',
    }.items():
        path=NGINX_ROOT/name
        check(path.resolve()==path and path.stat().st_uid==os.getuid() and not(path.stat().st_mode&0o022)
              and hashlib.sha256(path.read_bytes()).hexdigest()==digest,'Un include Voice difiere del filtro dedicado aprobado.')
    check(NGINX_CONF.resolve() == NGINX_CONF and NGINX_CONF.stat().st_uid == os.getuid()
          and hashlib.sha256(NGINX_CONF.read_bytes()).hexdigest() == NGINX_R5B_SHA256,
          'El filtro aprobado de Nginx cambió. Revisarlo antes de recuperar el proxy.')


def app_config():
    raw = voice.private_file(APP_ENV)
    config = voice.read_env(raw)
    expected = {
        'NODE_ENV': 'production',
        'NODE_PORT': '33000',
        'DISABLE_DB_MIGRATIONS': 'true',
        'DISABLE_CRON_JOBS_REGISTRATION': 'true',
        'STORAGE_TYPE': 'local',
        'STORAGE_LOCAL_PATH': str(ROOT / 'storage'),
        'TELEMETRY_ENABLED': 'false',
        'FRONTEND_URL': 'http://127.0.0.1:33001',
        'SERVER_URL': 'http://127.0.0.1:33001',
    }
    check(all(config.get(k) == v for k, v in expected.items())
          and not (config.get('NODE_OPTIONS') or config.get('NODE_PATH'))
          and (config.get('APP_SECRET') or config.get('ENCRYPTION_KEY')),
          'app.env no coincide con el arranque dedicado de Nest.')
    for key, protocols in (
        ('PG_DATABASE_URL', ('postgres', 'postgresql')),
        ('PG_DATABASE_REPLICA_URL', ('postgres', 'postgresql')),
        ('REDIS_URL', ('redis',)),
        ('REDIS_QUEUE_URL', ('redis',)),
    ):
        value = config.get(key)
        if key == 'PG_DATABASE_REPLICA_URL' and not value:
            continue
        endpoint = voice.urlsplit(value or '')
        check(endpoint.scheme in protocols and not (endpoint.query or endpoint.fragment),
              f'Destino dedicado incompatible en {key}.')
    return raw, config


def preflight():
    for directory in (ROOT, PGDATA, ROOT / 'redis', ROOT / 'run'):
        private_file(directory, 0o700, directory=True)
    private_file(APP_ENV, 0o600)
    check(os.access(NODE, os.X_OK) and (SERVER / 'dist/main.js').is_file()
          and os.access(REPO / 'node_modules/.bin/vite', os.X_OK), 'Falta un lanzador existente de Nest o Vite.')
    check_storage(ROOT / 'storage')
    app_config()
    control = capture([PG / 'pg_controldata', PGDATA])
    match = re.search(r'^Database system identifier:\s*(\d+)$', control, re.M)
    check(match and match[1] == PG_SYSTEM_ID, 'Identidad de PostgreSQL incorrecta.')
    settings = {'port': '55432', 'listen_addresses': '127.0.0.1', 'data_directory': str(PGDATA)}
    for key, wanted in settings.items():
        check(capture([PG / 'postgres', '-D', PGDATA, '-C', key]).strip() == wanted,
              f'La configuración de PostgreSQL cambió en {key}.')
    redis_expected = {
        'bind': '127.0.0.1', 'port': '56379', 'dir': str(ROOT / 'redis'),
        'pidfile': str(ROOT / 'run/redis.pid'), 'aclfile': str(ROOT / 'redis.acl'),
        'unixsocket': str(ROOT / 'run/redis.sock'), 'appendonly': 'yes',
        'protected-mode': 'yes', 'daemonize': 'yes',
    }
    redis_options = {}
    for line in REDIS_CONF.read_text().splitlines():
        parts = line.strip().split(None, 1)
        if not parts or parts[0].startswith('#'):
            continue
        name = parts[0].lower()
        check(name != 'include', 'Redis tiene una configuración adicional no verificada.')
        if name in redis_expected:
            check(name not in redis_options and len(parts) == 2, f'Directiva de Redis ambigua: {name}.')
            redis_options[name] = parts[1]
    check(redis_options == redis_expected, 'La configuración de Redis dejó de coincidir con DEV-LOCAL-R1.')



def mem_available():
    return next(line.split()[1] for line in Path('/proc/meminfo').read_text().splitlines()
                if line.startswith('MemAvailable:'))


def start_services(run, args):
    with (run / 'startup.log').open('x', buffering=1) as evidence:
        def log(message):
            print(message, flush=True)
            evidence.write(message + '\n')

        def launch(name, command, *, cwd=ROOT, env=ENV, detach=False):
            log(f'Iniciando {name}.')
            with (run / f'{name}.log').open('ab') as output:
                args = dict(cwd=cwd, env=env, stdin=subprocess.DEVNULL, stdout=output, stderr=output)
                if detach:
                    return subprocess.Popen(command, start_new_session=True, **args)
                result = subprocess.run(command, timeout=45, **args)
            log(f'{name}: exit {result.returncode}')
            check(result.returncode == 0, f'Falló {name}. Ver {run}/{name}.log.')

        def ensure(label, port, owns, start, health):
            owners = listener(port)
            existing = bool(owners)
            check(not owners or owns(owners), f'El listener de {label} no pertenece al servicio dedicado.')
            check(existing or not args.verificar, f'{label} está detenido.')
            child = None if existing else start()
            deadline = time.monotonic() + 45
            while time.monotonic() < deadline:
                if child is not None and child.poll() is not None:
                    raise StartupError(f'{label} terminó con código {child.returncode}. Ver {run}.')
                owners = listener(port)
                if owners:
                    check(owns(owners), f'Identidad inesperada para {label} en {port}.')
                    try:
                        if health():
                            action = 'Ya operativo' if existing else 'Correcto, iniciado'
                            log(f'{label} {action} · 127.0.0.1:{port} · PID {", ".join(map(str, sorted(owners)))}')
                            return owners
                    except (OSError, http.client.HTTPException):
                        pass
                time.sleep(0.5)
            raise StartupError(f'{label} no quedó listo dentro del plazo. Ver {run}.')

        def start_pg():
            dead_pidfile(PGDATA / 'postmaster.pid')
            launch('postgres-start', [PG / 'pg_ctl', '-D', PGDATA, '-l', ROOT / 'postgres.log',
                                      '-w', '-t', '30', 'start'])

        def start_redis():
            dead_pidfile(ROOT / 'run/redis.pid')
            launch('redis-start', [REDIS, REDIS_CONF])

        def start_nest():
            node_service_pending(SERVER, lambda args: args[-1] == b'dist/main.js', 'NestJS')
            _, config = app_config()
            voice_config = {key: value for key, value in config.items() if key.startswith('INCONNECT_VOICE_')}
            return launch('nest', [NODE, *NEST_ARGS], cwd=SERVER, env=NEST_ENV | voice_config, detach=True)

        def start_vite():
            vite_entry = lambda args: any(arg.endswith((b'/vite', b'/vite.js')) for arg in args[1:])
            node_service_pending(FRONT, vite_entry, 'Vite')
            return launch('vite', [REPO / 'node_modules/.bin/vite', *VITE_ARGS], cwd=FRONT, env=VITE_ENV, detach=True)

        def start_nginx():
            pidfile = NGINX_ROOT / 'nginx.pid'
            obsolete = dead_pidfile(pidfile)
            launch('nginx-test', [*NGINX_ARGS, '-t'])
            if obsolete:
                check(dead_pidfile(pidfile) == obsolete, 'El archivo PID de Nginx cambió durante nginx -t.')
                pidfile.rename(run / 'nginx.pid.obsoleto')
                log(f'Nginx: PID obsoleto {obsolete} archivado.')
            check(not listener(34080), 'Se ocupó el puerto de Nginx antes del arranque.')
            launch('nginx-start', NGINX_ARGS)

        def health_nginx():
            status, body = request_http(34080, 'POST', WEBHOOK)
            return (status == 403 and json.loads(body).get('message') == 'Voice call is unavailable'
                    and request_http(34080, 'GET', WEBHOOK)[0] == 405
                    and request_http(34080, 'POST', WEBHOOK + '?startup=1')[0] == 404)

        boot = Path('/proc/sys/kernel/random/boot_id').read_text().strip()
        try:
            log(f'Inicio {datetime.datetime.now(datetime.timezone.utc).isoformat()} · WSL boot {boot}')
            log('MemAvailable inicial ' + mem_available() + ' kB')
            log('Fuente ' + capture(['/usr/bin/git', '--no-optional-locks', 'log', '-1', '--format=%H'], cwd=REPO).strip())
            preflight()
            log(f'PostgreSQL dedicado verificado en disco · system_identifier {PG_SYSTEM_ID}')
            ensure('PostgreSQL', 55432, lambda p: pid_owner(p, PGDATA / 'postmaster.pid', PG / 'postgres', PGDATA),
                   start_pg, lambda: private_command([PG / 'pg_isready', '-q', '-h', '127.0.0.1', '-p', '55432', '-t', '3']) == 0)
            ensure('Redis', 56379, lambda p: pid_owner(p, ROOT / 'run/redis.pid', REDIS, ROOT / 'redis'),
                   start_redis, lambda: all(
                       private_command([NODE, f'--env-file={APP_ENV}', '-e', CHECK_REDIS, key]) == 0
                       for key in ('REDIS_URL', 'REDIS_QUEUE_URL')))
            verify_redis(run)
            nest = ensure('NestJS', 33000, nest_owner, start_nest,
                          lambda: request_http(33000, 'GET', '/healthz')[0] == 200)
            ensure('Vite', 33001, vite_owner, start_vite, lambda: (
                request_http(33001, 'GET', '/')[0] == 200
                and request_http(33001, 'GET', '/healthz')[0] == 200
            ))
            log('Correcto · CRM disponible en http://127.0.0.1:33001.')
            workers = queue_workers()
            if workers:
                log(f'Advertencia · Worker de colas detectado en el checkout, PID {workers}. Revisar su alcance.')
            else:
                log('Correcto · Worker de colas independiente inactivo, según el alcance de DEV-LOCAL-R1.')
        except (OSError, RuntimeError, ValueError, KeyError, subprocess.SubprocessError) as error:
            log('Error · ' + safe_error(error))
            log('Evidencia privada en ' + str(run))
            return 1

        try:
            from inconnect_dev_local_voice import check_voice
            private_file(NGINX_ROOT, 0o700, directory=True)
            verify_nginx_config()
            ensure('Nginx', 34080, nginx_owner, start_nginx, health_nginx)
            pid = next(iter(nest))

            def reload_nest():
                owners = listener(33000)
                if owners:
                    check(nest_owner(owners), 'Nest cambió antes de recargar.')
                    stop_owned(next(iter(owners)), lambda p: listener(33000) == {p} and nest_owner({p}))
                return next(iter(ensure('NestJS', 33000, nest_owner, start_nest,
                                       lambda: request_http(33000, 'GET', '/healthz')[0] == 200)))

            result = check_voice(args, pid, reload_nest, run, log)
        except (OSError, RuntimeError, ValueError, KeyError, subprocess.SubprocessError) as error:
            log('Advertencia · Telefonía sin verificar. ' + safe_error(error))
            log('Advertencia · Grabación automática sin disponibilidad acreditada.')
            result = False
        log('MemAvailable final ' + mem_available() + ' kB')
        log('Evidencia privada en ' + str(run))
        if args.windows:
            try:
                open_windows_crm()
                log('Correcto · CRM abierto en el navegador de Windows.')
            except (StartupError, OSError, subprocess.SubprocessError) as error:
                log('Error · Acceso desde Windows. ' + safe_error(error))
                return 1
        return 0 if result and not workers else 2


def safe_error(error):
    if isinstance(error, (StartupError, RuntimeError)):
        return str(error)
    return f'Comprobación interrumpida ({type(error).__name__}).'


def stop_owned(pid, owns):
    fd = os.pidfd_open(pid)
    try:
        check(owns(pid), 'Cambió la identidad del proceso antes de detenerlo.')
        poll = select.poll()
        poll.register(fd, select.POLLIN)
        signal.pidfd_send_signal(fd, signal.SIGTERM)
        check(poll.poll(20_000), 'El proceso dedicado no terminó en el plazo esperado.')
    finally:
        os.close(fd)


def open_windows_crm():
    # Inline PowerShell works from WSL without changing Windows script policies.
    command = """
    $ErrorActionPreference = 'Stop'
    $url = 'http://127.0.0.1:33001'
    for ($i = 0; $i -lt 5; $i++) {
        try {
            $front = Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 -Uri "$url/"
            $api = Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 -Uri "$url/healthz"
            if ($front.StatusCode -eq 200 -and $api.StatusCode -eq 200) {
                Start-Process $url
                exit 0
            }
        } catch {
            Start-Sleep -Milliseconds 500
        }
    }
    exit 1
    """
    result = subprocess.run(
        ['/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe', '-NoProfile',
         '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', command],
        stdin=subprocess.DEVNULL, capture_output=True, timeout=35,
    )
    check(result.returncode == 0, 'Windows no pudo comprobar o abrir el CRM en el puerto 33001.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--verificar', action='store_true', help='Comprobar servicios y URLs sin recuperar ni actualizar.')
    parser.add_argument('--windows', action='store_true', help='Abrir el CRM en Windows cuando esté disponible.')
    args = parser.parse_args()
    try:
        result = run_daily(args)
    except (StartupError, OSError, subprocess.SubprocessError) as error:
        print('Error · DEV-LOCAL-R1. ' + safe_error(error), file=sys.stderr)
        result = 1
    if args.windows and result and not args.verificar and sys.stdin.isatty():
        input('Presiona Enter para cerrar.')
    return result


def run_daily(args):
    os.umask(0o077)
    print('Iniciando comprobación de Twenty INCONNECT en DEV-LOCAL-R1.', flush=True)
    private_file(ROOT, 0o700, directory=True)
    with (ROOT / 'startup.lock').open('a') as lock, (ROOT / 'voice-v2-maintenance.lock').open('a') as voice_lock:
        try:
            for handle in (lock, voice_lock):
                fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise StartupError('Ya se está ejecutando el lanzador de DEV-LOCAL-R1.')
        history = ROOT / 'startup-logs'
        history.mkdir(mode=0o700, exist_ok=True)
        private_file(history, 0o700, directory=True)
        timestamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S.%fZ')
        run = history / timestamp
        run.mkdir(mode=0o700)
        return start_services(run, args)


if __name__ == '__main__':
    sys.modules['inconnect_dev_local_start'] = sys.modules[__name__]
    raise SystemExit(main())
