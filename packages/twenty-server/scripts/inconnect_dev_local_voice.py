"""Voice ingress checks and legacy Quick Tunnel synchronization for DEV-LOCAL-R1."""

import base64
from datetime import datetime
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time
from urllib.parse import urlencode
from urllib.request import Request
from zoneinfo import ZoneInfo

from inconnect_dev_local_start import (
    APP_ENV, ENV, NODE, ROOT, SERVER, app_config, check, check_storage,
    inspect_recording, listener, private_file, proc_args, proc_link, stop_owned, voice,
)


CLOUDFLARED = ROOT / 'voice-r6/cloudflared'
TUNNEL_ARGS = [str(CLOUDFLARED), '--config', '/dev/null', 'tunnel', '--no-autoupdate',
               '--metrics', '127.0.0.1:32998', '--url', voice.PROXY]
HOST = r'[a-z0-9-]+\.trycloudflare\.com'
IDENTITIES = ROOT / 'voice-resume-20261130.upwcz2uT'
FLAGS = ('ENABLE_INBOUND', 'ENABLE_OUTBOUND', 'ENABLE_V3', 'V3_ENABLE_RECOVERY',
         'RECORDING_ADMISSION', 'RECORDING_RECOVERY')
APP_FIELDS = {'voice_url': 'VoiceUrl'}
NUMBER_FIELDS = {'voice_url': 'VoiceUrl', 'status_callback': 'StatusCallback'}
LOCAL_URL_KEYS = ('INCONNECT_VOICE_URL', 'INCONNECT_VOICE_INBOUND_URL')

# Use the installed backend's callback builders and signature verifier with
# synthetic data. This never sends a signed request or creates a call.
CHECK_CALLBACKS = r"""
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const from = (file) => require('./dist/modules/inconnect-voice/' + file);
const {getVoiceInboundConfig} = from('inconnect-voice-config');
const {readSignedVoiceWebhook, voiceProgressUrl} = from('inconnect-voice-provider.service');
const {inboundProgressUrl} = from('inconnect-voice-inbound.service');
const {conferenceHookUrl, getVoiceConferenceConfig} = from('inconnect-voice-conference-config');
const {recordingHookUrl, recordingRuntime} = from('recording/voice-recording-policy');
const {getExpectedTwilioSignature} = require('twilio');
const env = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
const config = getVoiceInboundConfig(env);
const conference = config && getVoiceConferenceConfig(config, env);
const recording = recordingRuntime(env);
assert.ok(conference?.enabled && conference.recover && recording);
const [origin, priorOrigin] = process.argv.slice(1);
const id = randomUUID(), participant = randomUUID(), segment = randomUUID();
const sid = 'CA' + '0'.repeat(32);
const urls = [
  config.voiceUrl, config.inboundUrl, inboundProgressUrl(config),
  ...['number', 'dial'].map(kind => voiceProgressUrl(config, id, kind)),
  ...['dial', 'client', 'screen'].map(source => inboundProgressUrl(config, {id, parentSid: sid, source})),
  conferenceHookUrl(config, id, 'room'),
  ...['root', 'join', 'progress'].map(kind => conferenceHookUrl(config, id, kind, participant)),
  recordingHookUrl(config, id, segment),
];
const body = {AccountSid: config.accountSid, CallSid: sid};
for (const url of urls) {
  const parsed = new URL(url);
  assert.equal(parsed.origin, origin);
  const originalUrl = parsed.pathname + parsed.search;
  const req = (signedUrl) => ({
    originalUrl,
    rawBody: Buffer.from(new URLSearchParams(body).toString()),
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      'x-twilio-signature': getExpectedTwilioSignature(config.authToken, signedUrl, body),
    },
  });
  assert.deepEqual(readSignedVoiceWebhook(req(url), config, url), body);
  assert.throws(() => readSignedVoiceWebhook(req(priorOrigin + originalUrl), config, url),
    error => error.getStatus() === 403);
}
const a = recording.pilotAuthorization;
const pilotMatches = a && a.workspaceId === config.workspaceId &&
  a.number === recording.pilotNumber && a.number === config.source &&
  a.number === config.allowedDestination && a.revision === '1' &&
  conference.members.length === 2 && recording.pilotAgents?.length === 2 &&
  a.agents.every(id => recording.pilotAgents.includes(id) && conference.members.includes(id));
process.stdout.write(JSON.stringify(pilotMatches && recording.admission && recording.recover ?
  {approved: a.authorizedAt, expires: a.expiresAt} : null));
"""


def tunnel_owner(pid):
    return (Path(f'/proc/{pid}').stat().st_uid == os.getuid()
            and proc_link(pid, 'exe') == str(CLOUDFLARED)
            and proc_args(pid) == list(map(os.fsencode, TUNNEL_ARGS)))


def process_log(pid):
    for descriptor in ('fd/1', 'fd/2'):
        path = Path(proc_link(pid, descriptor))
        if path.is_relative_to(ROOT) or path.is_relative_to(SERVER.parents[1] / '.cache'):
            private_file(path, 0o600)
            return path
    raise RuntimeError('No se identificó la bitácora privada del proceso dedicado.')


def tunnel_host(pid):
    with process_log(pid).open('rb') as log:
        header = log.read(262144).decode(errors='replace')
    hosts = set(re.findall(r'https://(' + HOST + r')\b', header))
    check(len(hosts) <= 1, 'La bitácora del túnel contiene orígenes ambiguos.')
    return next(iter(hosts), None)


def tunnel_status(host):
    ready = voice.probe(voice.METRICS)
    public = voice.public_request_code(host, voice.VOICE_PATH + '/twiml', 'POST') if host else None
    return ready, public


def public_name_removed(host):
    with voice.HTTP.open(Request(
        'https://cloudflare-dns.com/dns-query?' + urlencode({'name': host, 'type': 'A'}),
        headers={'Accept': 'application/dns-json'},
    ), timeout=6) as response:
        answer = json.load(response)
    return answer.get('Status') == 3


def ensure_tunnel(run, observe, log):
    check(CLOUDFLARED.resolve() == CLOUDFLARED and CLOUDFLARED.is_file()
          and CLOUDFLARED.stat().st_uid == os.getuid()
          and not CLOUDFLARED.stat().st_mode & 0o022 and os.access(CLOUDFLARED, os.X_OK),
          'El binario dedicado de Cloudflare no coincide.')
    pids = listener(32998)
    if pids:
        check(len(pids) == 1 and tunnel_owner(next(iter(pids))), 'El listener de Cloudflare es ajeno.')
        pid = next(iter(pids))
        host = tunnel_host(pid)
        state = tunnel_status(host)
        if state != (200, 403) and not observe:
            time.sleep(3)
            state = tunnel_status(host)
        if state == (200, 403):
            log(f'Ya operativo · Quick Tunnel https://{host} · PID {pid}.')
            return pid, host
        check(not observe and (state[0] == 503 or state[1] == 502
                               or (host and state[1] is None and public_name_removed(host))),
              f'Quick Tunnel sin verificar (readiness {state[0]}, HTTPS {state[1]}).')
        log(f'Advertencia · Quick Tunnel caído (readiness {state[0]}, HTTPS {state[1]}).')
        stop_owned(pid, lambda p: listener(32998) == {p} and tunnel_owner(p))
    check(not observe, 'Quick Tunnel detenido.')
    for process in Path('/proc').iterdir():
        if process.name.isdecimal():
            try:
                check(proc_link(int(process.name), 'exe') != str(CLOUDFLARED),
                      'Ya existe un conector dedicado sin listener verificado.')
            except (FileNotFoundError, PermissionError, ProcessLookupError):
                continue
    check(not listener(32998), 'Se ocupó el puerto del túnel antes del arranque.')
    log('Iniciando Quick Tunnel de reemplazo.')
    with (run / 'tunnel.log').open('xb') as output:
        child = subprocess.Popen(TUNNEL_ARGS, cwd=ROOT, env=ENV, stdin=subprocess.DEVNULL,
                                 stdout=output, stderr=output, start_new_session=True)
    deadline = time.monotonic() + 45
    while time.monotonic() < deadline and child.poll() is None:
        if listener(32998) == {child.pid} and tunnel_owner(child.pid):
            host = tunnel_host(child.pid)
            if host and tunnel_status(host) == (200, 403):
                log(f'Correcto · Quick Tunnel https://{host} · PID {child.pid}.')
                return child.pid, host
        time.sleep(1)
    raise RuntimeError('El Quick Tunnel nuevo aún no está listo. Revisar tunnel.log.')


def desired_urls(host):
    base = f'https://{host}{voice.VOICE_PATH}'
    local = dict(zip(LOCAL_URL_KEYS, (base + '/twiml', base + '/inbound')))
    remote = ({'voice_url': local[LOCAL_URL_KEYS[0]]},
              {'voice_url': local[LOCAL_URL_KEYS[1]], 'status_callback': base + '/inbound-progress'})
    return local, remote


def twilio_resources(config):
    known_app, known_number = [
        json.loads(voice.private_file(IDENTITIES / name))
        for name in ('twilio-app.after.json', 'twilio-number.after.json')
    ]
    account = config['INCONNECT_VOICE_ACCOUNT_SID']
    app = config['INCONNECT_VOICE_TWIML_APP_SID']
    number = config['INCONNECT_VOICE_INBOUND_NUMBER']
    number_sid = known_number['sid']
    check(all(re.fullmatch(prefix + r'[a-fA-F0-9]{32}', sid)
              for prefix, sid in (('AC', account), ('AP', app), ('PN', number_sid)))
          and account == known_app['account_sid'] == known_number['account_sid']
          and app == known_app['sid'] and re.fullmatch(r'\+[1-9]\d{1,14}', number)
          and number == known_number['phone_number'] == config['INCONNECT_VOICE_CALLER_ID']
          and number.endswith('2140') and config['INCONNECT_VOICE_AUTH_TOKEN'],
          'La configuración privada no coincide con las identidades Twilio DEV documentadas.')
    auth = base64.b64encode(f'{account}:{config["INCONNECT_VOICE_AUTH_TOKEN"]}'.encode()).decode()
    paths = (f'/Applications/{app}.json', f'/IncomingPhoneNumbers/{number_sid}.json')

    def request(index, fields=None):
        query = Request(f'https://api.twilio.com/2010-04-01/Accounts/{account}' + paths[index],
                        data=urlencode(fields).encode() if fields is not None else None,
                        headers={'Authorization': f'Basic {auth}', 'Accept': 'application/json',
                                 'Content-Type': 'application/x-www-form-urlencoded'})
        with voice.HTTP.open(query, timeout=12) as response:
            return json.load(response)

    def read(index):
        record = request(index)
        check(record.get('account_sid') == account and record.get('voice_method') == 'POST',
              'La cuenta o el método POST de Twilio DEV cambió.')
        if index == 0:
            check(record.get('sid') == app and record.get('friendly_name') == 'Twenty INCONNECT Voice DEV',
                  'La App de Twilio DEV es distinta.')
            fields = APP_FIELDS
        else:
            check(record.get('sid') == number_sid and record.get('phone_number') == number
                  and record['capabilities']['voice'] and record.get('status_callback_method') == 'POST'
                  and not any(record.get(k) for k in ('voice_application_sid', 'trunk_sid', 'voice_fallback_url')),
                  'El número 2140 o su enrutamiento de Twilio DEV cambió.')
            fields = NUMBER_FIELDS
        for key in fields:
            check(isinstance(record.get(key), str), 'Twilio devolvió un campo de URL inválido.')
            route = ('inbound-progress' if key == 'status_callback' else 'inbound' if index else 'twiml')
            check(re.fullmatch(r'https://' + HOST + voice.VOICE_PATH + '/' + route, record[key]),
                  'Twilio devolvió un webhook fuera del contrato DEV.')
        return {key: record[key] for key in fields}

    return read, request


def private_plan(run, name, result):
    with (run / name).open('x') as file:
        json.dump(result, file, indent=2)
        file.write('\n')
        file.flush()
        os.fsync(file.fileno())


def confirm(origin, before, after, local_change, observe, log):
    log(f'Requiere autorización · Nuevo origen {origin}.')
    for index, field, label in (
        (0, 'voice_url', 'TwiML App Twenty INCONNECT Voice DEV · Voice URL'),
        (1, 'voice_url', 'Número DEV 2140 · Voice URL'),
        (1, 'status_callback', 'Número DEV 2140 · Status Callback'),
    ):
        status = 'coincide' if before[index][field] == after[index][field] else 'actualizar'
        log(f'  {label} · {status} · {after[index][field]} (POST)')
    if local_change:
        log('La sincronización recarga Nest. Cierra Teléfono y termina las llamadas del piloto.')
    if observe or not sys.stdin.isatty():
        return False
    try:
        return input('Escribe SINCRONIZAR para autorizar, o Enter para omitir: ').strip() == 'SINCRONIZAR'
    except EOFError:
        return False


def sync_remote(read, request, before, after, recheck, run):
    private_plan(run, 'twilio-urls.before.json', {'app': before[0], 'number': before[1], 'method': 'POST'})
    expected = list(before)
    for index, mapping in enumerate((APP_FIELDS, NUMBER_FIELDS)):
        if expected[index] == after[index]:
            continue
        recheck()
        check([read(0), read(1)] == expected, 'Las URLs de Twilio cambiaron desde la confirmación.')
        fields = {mapping[key]: value for key, value in after[index].items() if expected[index][key] != value}
        path = ('app', 'number')[index]
        private_plan(run, f'twilio-{path}.attempt.json', fields)
        try:
            request(index, fields)
        except (OSError, ValueError):
            # A transport failure may have happened after Twilio applied the change.
            # Resolve it by GET below, never by repeating the POST.
            pass
        expected[index] = after[index]
        actual = [read(0), read(1)]
        private_plan(run, f'twilio-{path}.readback.json', actual)
        check(actual == expected, 'Actualización Twilio incompleta. Se detuvieron las escrituras.')
    final = [read(0), read(1)]
    private_plan(run, 'twilio-urls.after.json', {'app': final[0], 'number': final[1], 'method': 'POST'})
    check(final == list(after), 'La lectura final de Twilio no coincide.')


def check_effective(pid, config):
    check(listener(33000) == {pid}, 'Cambió el proceso Nest durante la comprobación.')
    proc = Path(f'/proc/{pid}')
    live = dict(entry.split(b'=', 1) for entry in (proc / 'environ').read_bytes().split(b'\0') if b'=' in entry)
    keys = [key for key in config if key.startswith('INCONNECT_VOICE_')]
    check(all(live.get(os.fsencode(key), os.fsencode(config[key])) == os.fsencode(config[key]) for key in keys),
          'Nest y app.env tienen valores Voice diferentes.')
    if any(os.fsencode(key) not in live for key in keys):
        # The earlier launcher let Node load some variables directly from app.env.
        boot = time.time() - time.clock_gettime(time.CLOCK_BOOTTIME)
        ticks = int((proc / 'stat').read_text().rsplit(') ', 1)[1].split()[19])
        check(APP_ENV.stat().st_mtime < boot + ticks / os.sysconf('SC_CLK_TCK'),
              'app.env es más nuevo que el Nest activo. El origen efectivo es incierto.')


def check_recording(pid, config, log, wait=False):
    recording_root = ROOT / 'voice-recordings'
    try:
        check(config.get('INCONNECT_VOICE_RECORDING_STORAGE_ROOT') == str(recording_root),
              'La ruta de grabaciones es distinta.')
        check_storage(recording_root)
        log('Correcto · Almacenamiento privado disponible.')
        inspect_recording()
        nest_log = process_log(pid)
        deadline = time.monotonic() + (10 if wait else 0)
        while True:
            with nest_log.open('rb') as file:
                header = file.read(262144)
                file.seek(max(0, nest_log.stat().st_size - 32768))
                tail = file.read()
            if (b'Voice recording recovery ready' in header
                    and tail.rfind(b'Voice recording recovery deferred')
                    <= tail.rfind(b'Voice recording recovery ready')):
                break
            check(time.monotonic() < deadline, 'El recuperador de grabaciones no confirmó su disponibilidad.')
            time.sleep(0.5)
        log('Correcto · Recuperador de grabaciones listo en Nest.')
        if b'Voice Conference recovery could not read pending calls' in tail or b'Voice Conference recovery deferred' in tail:
            log('Advertencia · Conference registró avisos de recuperación en el log actual.')
            return False
        return True
    except (RuntimeError, OSError, ValueError, KeyError, subprocess.SubprocessError) as error:
        log('Advertencia · Grabación sin verificar. ' + (str(error) if isinstance(error, RuntimeError) else type(error).__name__))
        return False



def uses_permanent_voice(config):
    return any(voice.urlsplit(config.get(key, '')).hostname == voice.PERMANENT_HOST
               for key in LOCAL_URL_KEYS)


def check_permanent_voice(config, pid, run, log):
    from inconnect_dev_local_meta import METRICS_PORT, managed_process, wait_for_edge

    desired, _ = desired_urls(voice.PERMANENT_HOST)
    check(all(config.get(key) == url for key, url in desired.items()),
          'Voice requiere ambas URLs locales del hostname permanente.')
    check_effective(pid, config)

    def verify_named_connector():
        connector_pid = managed_process()
        check(connector_pid is not None, 'Voice requiere el conector twenty-dev administrado.')
        wait_for_edge(connector_pid, lambda: managed_process() == connector_pid,
                      (METRICS_PORT,), child=None, seconds=0)

    ingress = voice.check_ingress(config, verify_named_connector=verify_named_connector)
    private_routes = {}
    for route in ('/', '/healthz', '/graphql', voice.VOICE_PATH + '/recording-settings'):
        status = voice.public_get_code(voice.PERMANENT_HOST, route)
        check(status == 404, f'El GET público de Voice a {route} devolvió HTTP {status} y debe devolver 404.')
        private_routes[route] = status
    ingress['privateRoutes'] = private_routes
    private_plan(run, 'voice-ingress.json', ingress)
    log('Correcto · Ingress de Voice verificado mediante el conector twenty-dev existente.')
    return True


def check_voice(args, pid, reload_nest, run, log):
    raw, config = app_config()
    check_effective(pid, config)
    recording_ok = check_recording(pid, config, log)
    check(all(config.get('INCONNECT_VOICE_' + flag) == 'true' for flag in FLAGS[:4]),
          'Inbound, Outbound o la recuperación de Conference no están habilitados.')
    cutoff = datetime(2027, 1, 1, tzinfo=ZoneInfo('America/Mexico_City'))
    now = datetime.now(cutoff.tzinfo)
    if now >= cutoff:
        log('Advertencia · La autorización de grabación automática del piloto venció.')

    tunnel_pid, host = ensure_tunnel(run, args.verificar, log)
    origin = f'https://{host}'
    desired, remote = desired_urls(host)
    edited = {**config, **desired}
    ingress = voice.check_ingress(edited)
    check(all(voice.public_get_code(host, route) == 404
              for route in ('/', '/healthz', voice.VOICE_PATH + '/recording-settings')),
          'El túnel no aplica el filtro de rutas privadas esperado.')
    private_plan(run, 'voice-ingress.json', ingress)

    previous = voice.urlsplit(config[LOCAL_URL_KEYS[0]]).netloc
    old_origin = (f'https://{previous}' if re.fullmatch(HOST, previous) and previous != host
                  else 'https://previous.invalid')
    test = subprocess.run([NODE, '-e', CHECK_CALLBACKS, origin, old_origin], cwd=SERVER, env=ENV,
                          input=json.dumps(edited), text=True, capture_output=True, timeout=12)
    check(test.returncode == 0, 'Falló la comprobación de origen y firma de callbacks dinámicos.')
    log('Correcto · Origen y firmas verificados para 13 callbacks. Los webhooks públicos rechazan solicitudes sin firma.')
    approval = json.loads(test.stdout)
    read, request = twilio_resources(config)
    before = [read(0), read(1)]
    local_change = edited != config
    if local_change or before != list(remote):
        if not confirm(origin, before, remote, local_change, args.verificar, log):
            log('Advertencia · Sincronización omitida. El CRM está disponible. Voice y la grabación automática pueden fallar.')
            return False

        def recheck():
            check(listener(32998) == {tunnel_pid} and tunnel_owner(tunnel_pid)
                  and tunnel_status(host) == (200, 403), 'El túnel cambió o perdió disponibilidad.')
            state = inspect_recording()
            check(all(state.get(key) == 0 for key in ('active', 'openOffers', 'reservations')),
                  'Finaliza las llamadas y transferencias antes de sincronizar.')

        recheck()
        check([read(0), read(1)] == before, 'Las URLs de Twilio cambiaron desde la confirmación.')
        if local_change:
            replacement = raw
            for key, value in desired.items():
                replacement, count = re.subn(rb'(?m)^' + key.encode() + rb'=[^\r\n]*',
                                             f'{key}={value}'.encode(), replacement)
                check(count == 1, 'app.env contiene una declaración Voice ambigua.')
            check(voice.read_env(replacement) == edited, 'El cambio local afectaría otra configuración.')
            with (run / 'app.env.before').open('xb') as backup:
                backup.write(raw)
                backup.flush()
                os.fsync(backup.fileno())
            voice.publish(raw, replacement)
            try:
                pid = reload_nest()
                check_effective(pid, edited)
                voice.check_ingress(edited)
            except (RuntimeError, OSError, ValueError, subprocess.SubprocessError):
                voice.publish(replacement, raw)
                log('Advertencia · Se restauró app.env. Se intentará recuperar Nest con el origen anterior.')
                reload_nest()
                raise
            recording_ok = check_recording(pid, edited, log, wait=True)
        try:
            sync_remote(read, request, before, remote, recheck, run)
        except (RuntimeError, OSError, ValueError, KeyError, subprocess.SubprocessError):
            log('Advertencia · Revisa la evidencia privada de Twilio. La próxima ejecución volverá a leer ambos recursos y pedirá autorización si hay diferencias.')
            raise
    log('Correcto · Telefonía disponible para el piloto según las comprobaciones de configuración e ingress.')
    if (recording_ok and approval and now < cutoff
            and datetime.fromisoformat(approval['approved']) <= now < datetime.fromisoformat(approval['expires']) <= cutoff):
        log('Correcto · Grabación automática disponible para el piloto autorizado hasta el 31 de diciembre de 2026 inclusive, CDMX.')
        return True
    log('Advertencia · Grabación automática sin disponibilidad acreditada para el piloto.')
    return False
