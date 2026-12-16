# INCONNECT — operaciones, dependencias, upgrades y gates

Contrato vigente preservado del AGENTS original; reorganización documental del 2026-10-27.
Consultar [estado canónico](INCONNECT_PROJECT_STATUS.md) para aceptación, instalación y activación.
Este contrato no autoriza infraestructura, inspección PostgreSQL ni cambios Git.
Las rutas en código se expresan desde la raíz del repositorio. Las evidencias de
validación citadas son históricas, no ejecuciones de esta reorganización.

## Autoridad y lectura de esta guía

Todos los comandos siguientes son referencias NO AUTORIZANTES. Git writes son
exclusivos del usuario; ni los ejemplos ni la autorización de edición permiten
a Codex ejecutarlos. Base/infraestructura/proveedores requieren autorización
específica y gates aceptados incluso para inspección read-only o CLI preview
que abra conexión. Nunca resetear un entorno existente.

Las secciones fechadas 2026-10-14 describen evidencia histórica; el estado vigente
es [Project Status](INCONNECT_PROJECT_STATUS.md). El checkpoint lifecycle del
15 de octubre superó sólo su condición de reconciliación documental, sin levantar
PG0/PG1/Stage C5/exact-upgrade. No hay adaptador live ni evidencia kernel nueva.

## Validación recuperable y dependencias

Aplicar la [política de validación por alcance](#testing-strategy). Para
validación sustancial, ejecutar una comprobación a la vez, con recursos limitados
y Jest `--runInBand` cuando corresponda.
Conservar comando, fuentes/scope, stdout/stderr, exit, JSON cuando aplique,
boot ID y recursos antes/después, y resumen incremental. Tras interrupción,
comparar identidad/estado y validar evidencia antes de continuar; una sesión
perdida o logs incompletos no acreditan PASS. No reiniciar infraestructura ni
repetir automáticamente baterías completas. No elevar límites para ocultar fallos.

Usar runtime WSL/Linux y dependencias nativas correspondientes, versión declarada
por el repo y lockfile inmutable. No actualizar dependencias oportunistamente.
Revisar impactos de versiones en autorización, ORM, drivers y contratos; el
adaptador de descarte del MVP depende explícitamente de TypeORM/pg-pool y exige
revisión de compatibilidad tras un upgrade. Herramientas y versiones observadas
en checkpoints son evidencia fechada, no una autorización de instalación.

Antes de migraciones sensibles, preflight autorizado y auditoría Entity-to-DDL.
Registrar nuevos comandos en descubrimiento normal; no editar up/down ya
committed. Revisar código, locks, efectos y rollback, backups y restauración
por entorno antes de ejecutar. La aceptación source-only no sustituye esos gates.

## DEV-LOCAL-R1 · operación del CRM real

Entorno funcional de desarrollo en WSL2. Su directorio privado, con permisos
`0700`, es `/home/alberto/twenty-inconnect-dev-local-r1`. Contiene `postgres/`,
`redis/` con AOF, `run/` con socket y PID dedicados, `storage/` del CRM,
logs, `credentials/` y `app.env` privado con permisos `0600`.

| Componente | Loopback en WSL | Alcance |
| --- | --- | --- |
| PostgreSQL 18.6 | `127.0.0.1:55432` | Clúster y base `twenty_inconnect_dev_local_r1` dedicados |
| Redis 8.10.0 | `127.0.0.1:56379` | Instancia y ACL dedicadas, incluida `PUNSUBSCRIBE` para la aplicación |
| API Nest | `127.0.0.1:33000` | Entrada `node dist/main.js` del backend |
| Frontend Vite | `127.0.0.1:33001` | HMR y proxy hacia la API dedicada |

El [checkpoint del 18 de noviembre](INCONNECT_PROJECT_STATUS.md#checkpoint-del-18-de-noviembre-de-2026)
acredita bootstrap, acceso desde Chrome de Windows y persistencia del Lead.
El CRM real usa sesión, metadata, permisos y datos persistidos. Storybook
DEMO-A5 sirve en `127.0.0.1:6006` y usa fixtures con Apollo/MSW en memoria.
En DEV-LOCAL-R1 el worker y el registro de cron quedaron inactivos.

Cada paso de la siguiente secuencia requiere autorización específica.

1. **Servicios de datos.** Comprobar primero la identidad del clúster y de
   Redis, el propietario, los directorios, la configuración y los listeners
   dedicados. Si están detenidos, usar sólo el `pg_ctl` de PostgreSQL 18 con
   `-D /home/alberto/twenty-inconnect-dev-local-r1/postgres` y
   `redis-server /home/alberto/twenty-inconnect-dev-local-r1/redis.conf` del
   entorno existente. Cotejar el `system_identifier` de PostgreSQL y el
   `run_id` de Redis por sus destinos dedicados según la
   [evidencia histórica de Gate A](INCONNECT_DEV_LOCAL_R1.md). El bloque de
   creación histórico incluye `initdb` y generación de credenciales para una
   instalación nueva. Para el entorno existente se reutilizan sus datos y
   configuración.
2. **API.** Arrancar por separado desde `packages/twenty-server`, con Node
   Linux y entorno de proceso limpio. Cargar el `app.env` dedicado en privado.
   Verificar los destinos explícitos de `PG_DATABASE_URL`, de la réplica si
   corresponde, de `REDIS_URL` y de `REDIS_QUEUE_URL`. Fijar
   `NODE_HOST=127.0.0.1`, `NODE_PORT=33000`, `PG_INSTALL_EXTENSIONS=false`,
   `DISABLE_DB_MIGRATIONS=true` y `DISABLE_CRON_JOBS_REGISTRATION=true`.
   Confirmar storage dedicado, los orígenes `FRONTEND_URL` y `SERVER_URL`,
   y la configuración de proveedores aprobada antes de ejecutar
   `node dist/main.js`. Evitar imprimir variables privadas o dejar que el
   proceso seleccione los destinos compartidos de los archivos `.env`.
3. **Frontend.** En otro proceso, desde `packages/twenty-front`, fijar
   `REACT_APP_SERVER_BASE_URL=http://127.0.0.1:33000` y ejecutar
   `../../node_modules/.bin/vite --host 127.0.0.1 --port 33001 --strictPort`.
   Mantener las credenciales del backend fuera de Vite. Después de autorizar
   los checks, comprobar listeners y PID, `/healthz` directo y vía proxy,
   GraphQL por el proxy y, en Chrome, login y el flujo CRM autorizado. El
   health HTTP por sí solo acredita la respuesta del proceso.
4. **Reconstrucción y parada.** Tras un cambio de backend, verificar que
   `dist` corresponde a la fuente y dependencias previstas. Antes de
   reconstruir, identificar los artefactos usados por la API activa y
   conservar un build recuperable. Con autorización para reconstruir y
   reiniciar, parar de forma limpia el PID verificado, reconstruir el backend
   y las dependencias locales que cambiaron, y arrancar la API con los mismos
   límites. Repetir las comprobaciones focales desde Vite y Chrome. Para una
   parada del entorno, detener Vite y Nest por sus terminales o por PID
   verificado con `SIGTERM`, luego Redis y PostgreSQL por el
   [procedimiento de parada dedicado de Gate A](INCONNECT_DEV_LOCAL_R1.md#parada-limpia-de-gate-a).
   Confirmar que se liberaron los cuatro listeners y conservar los datos.

En DEV-LOCAL-R1, usar las entradas independientes de API y frontend. Queda
prohibido usar `yarn start` cuando su composición pueda levantar el worker.
Ninguna comprobación de navegador autoriza setup, bootstrap, migraciones,
resets, comandos de Workspace, cambios de datos, cron, workers o proveedores.
El PostgreSQL `default` y Redis compartido quedan fuera de alcance. PHYS-A0
sigue **NO-GO**. PG0/PG1, Stage C5 y exact-upgrade operativo siguen **BLOCKED**.

### Arranque diario desde Windows (DEV-LOCAL-R2 Lite)

Abre **Iniciar Twenty INCONNECT** en el escritorio. El acceso directo
entra en Ubuntu y ejecuta
[inconnect-dev-local-start.py](../scripts/inconnect-dev-local-start.py)
desde el checkout existente. DEV-LOCAL-R2 Lite identifica esta mejora
del arranque de DEV-LOCAL-R1. Los servicios que ya están listos se
reutilizan. Windows abre el CRM en `http://127.0.0.1:33001` tras
comprobar el frontend y la API a través de Vite.

El lanzador comprueba PostgreSQL y Redis dedicados antes de Nest, Vite y
el proxy Nginx. Comprueba el almacenamiento privado y la disponibilidad
del recuperador de grabaciones integrado en Nest. El worker de colas
independiente sigue fuera del arranque diario. Si se detecta uno en el
checkout, el lanzador muestra su PID. Se usa el build existente con
migraciones, instalación de extensiones y registro de cron deshabilitados.

El Quick Tunnel histórico de Voice se identifica por proceso, destino local, bitácora,
readiness y HTTPS. Si está listo, se conserva. Ante una caída confirmada
se reutiliza el binario de Cloudflare y el proxy dedicado para levantar
un único reemplazo. Un conflicto de identidad o un sondeo inconcluso
requiere revisión. El CRM puede abrir aunque Voice esté degradado.

Si el origen o alguna URL cambió, el lanzador muestra el destino de
`/auth/inconnect-voice/twiml` en la TwiML App **Twenty INCONNECT Voice
DEV** y los destinos de `/auth/inconnect-voice/inbound` e
`/auth/inconnect-voice/inbound-progress` en el número DEV **2140**.
El operador termina las llamadas y cierra Teléfono antes de teclear
**SINCRONIZAR**. Con Enter se omite el cambio y se abre el CRM con una
advertencia de Voice. La sincronización valida las identidades DEV contra
los registros privados de la recuperación previa, conserva POST, guarda
las URLs anteriores y verifica los cambios mediante GET. Si el origen de
Nest debe cambiar, se recarga el proceso dedicado tras validar la
ausencia de llamadas, ofertas y reservas activas. Los callbacks
dinámicos se comprueban con los constructores y el verificador de
firmas del build instalado.

Un fallo parcial detiene las siguientes escrituras. La próxima ejecución
lee de nuevo ambos recursos y solicita confirmación para las diferencias
que queden. Los intentos y las lecturas posteriores se conservan en
`startup-logs/` bajo el directorio privado de DEV-LOCAL-R1. El
lanzador informa si el piloto automático está disponible. Su autorización
vence el 1 de enero de 2027 a las 00:00 CDMX, de acuerdo con
[la autorización del piloto](INCONNECT_VOICE_V4.md#piloto-automático-activado-el-1-de-diciembre-de-2026).

Dentro de Ubuntu, la verificación sin arranque de componentes ni
escrituras en Twilio se ejecuta desde el checkout con
`python3 -B packages/twenty-server/scripts/inconnect-dev-local-start.py --verificar`.
Esta comprobación consulta las URLs DEV y escribe la bitácora local
privada. La validación de arranque en frío corresponde al siguiente
encendido del equipo.

El 1 de diciembre de 2026 se ejecutó el acceso directo en caliente a
las 16:26 y 16:28 CDMX. Ambas bitácoras (`20261201T222633.714598Z` y
`20261201T222823.146974Z`) registraron apertura desde Windows, los
mismos PID, el mismo túnel y las tres URLs de Twilio ya sincronizadas.
Las pruebas con dobles de túnel, confirmación y fallo parcial están
registradas en `.cache/inconnect-dev-local-r2-lite-20261201/synthetic-final.log`.
El reemplazo de túnel y la escritura en Twilio se simularon durante
esta validación.

### Arranque y detención con Redis DB 0 en cuarentena

En DEV-LOCAL-R1, `app.env` fija la caché en Redis DB 0 y BullMQ en DB 15,
ambas en el Redis dedicado de `127.0.0.1:56379`. Los 1.208 trabajos
históricos permanecen en DB 0. La ACL del principal de aplicación permite
`SELECT 15` y las operaciones adicionales de BullMQ solo sobre
`bull:webhook-queue:*`. El lanzador exige que `SELECT` devuelva `OK` antes
de aceptar el `PING` de esa base.

Usar **Iniciar Twenty INCONNECT** o ejecutar
`python3 -B packages/twenty-server/scripts/inconnect-dev-local-start.py`
desde el checkout. En modo aislado, el lanzador conserva DB 15, comprueba
el worker si ya está activo y omite el túnel y las comprobaciones remotas
de Voice. Meta mantiene su propio lifecycle y usa el Named Tunnel.
Al iniciar Nest, las recuperaciones de Voice se habilitan solo después de
comprobar en PostgreSQL que no existen llamadas o grabaciones por recuperar.
`--verificar` revisa los procesos existentes sin iniciarlos.

El worker se inicia de forma separada. Antes de hacerlo, confirmar que no
queda otro worker, que la conexión selecciona DB 15 y que esa base carece
de trabajos ejecutables de efectos desconocidos. Conservar el registro de
cron desactivado y limitar el worker a `webhook-queue`.

```bash
cd "$HOME/projects/twenty-inconnect/packages/twenty-server"
env_file="$HOME/twenty-inconnect-dev-local-r1/app.env"
node="$HOME/.nvm/versions/node/v24.16.0/bin/node"
env -i HOME="$HOME" PATH="$(dirname "$node"):/usr/bin:/bin" LANG=C.UTF-8 \
  WORKER_ENABLED_QUEUES=webhook-queue DISABLE_DB_MIGRATIONS=true \
  DISABLE_CRON_JOBS_REGISTRATION=true PG_INSTALL_EXTENSIONS=false \
  INCONNECT_VOICE_RECORDING_RECOVERY=false INCONNECT_VOICE_V3_ENABLE_RECOVERY=false \
  /bin/bash -c '
    REDIS_QUEUE_URL=$("$1" --env-file="$2" -e "
      const u = new URL(process.env.REDIS_QUEUE_URL);
      if (u.protocol !== \"redis:\" || u.hostname !== \"127.0.0.1\" ||
          u.port !== \"56379\" || u.pathname !== \"/15\") process.exit(1);
      process.stdout.write(u.toString());
    ") || exit 1
    export REDIS_QUEUE_URL
    exec "$1" --env-file="$2" dist/queue-worker/queue-worker.js
  ' _ "$node" "$env_file"
```

Comprobar que el módulo de INCONNECT Messaging quedó registrado, que las
otras colas se omitieron y que Redis muestra el cliente bloqueante de
`webhook-queue` en DB 15. Mantener DB 0 en cuarentena hasta que el operador
decida qué trabajo histórico autoriza a reconciliar o reprocesar.

Para detener el entorno, ejecutar primero la parada del conector Meta
administrado descrita abajo. Después cerrar el proxy de Voice y los procesos
dedicados de Nest y Vite para dejar de aceptar trabajo nuevo. Enviar
`SIGTERM` al PID comprobado del worker, esperar su cierre y solo entonces
detener Redis y PostgreSQL según el [procedimiento dedicado](INCONNECT_DEV_LOCAL_R1.md#parada-limpia-de-gate-a).
Usar los PID de los listeners y de la bitácora del arranque vigente y
comprobar ejecutable, directorio de trabajo y argumentos antes de detener
un proceso. Conservar `app.env`, el AOF y la ACL para el siguiente arranque.

### Meta WhatsApp · Named Tunnel en DEV-LOCAL-R1

Cloudflare publica el túnel empresarial existente `twenty-dev` en
`https://meta-dev.inconnect.mx` y lo dirige al Nginx Meta dedicado en
`127.0.0.1:34081`. La regla en Cloudflare termina en
`/webhooks/inconnect-messaging/meta/whatsapp/[^/]+$`. Nginx admite solo la
ruta opaca exacta, GET y POST. Conserva query, headers y cuerpo hacia Nest
en `127.0.0.1:33000`. Nest verifica el Verify Token del challenge y el HMAC
del POST. El CRM, GraphQL, Metadata API, otros endpoints, storage, datos y
métricas quedan fuera del ingress público.

- El acceso directo **Iniciar Twenty INCONNECT** ejecuta
  [el launcher versionado](../scripts/inconnect-dev-local-start.py). El
  arranque diario reutiliza el proxy Meta si su PID, ejecutable y configuración
  aprobada coinciden. Si está apagado, recupera ese proxy con el Nginx
  existente. La ruta privada y la configuración local viven en `meta-ingress/`.
  Los cambios al filtro de Nginx requieren revisar la huella de su configuración.
- Usa `~/twenty-inconnect-dev-local-r1/voice-r6/cloudflared`
  (versión observada 2026.11.1), con el usuario local autorizado. Lee la credencial mediante
  `--token-file ~/.config/twenty-dev/tunnel.token`. Verifica
  directorio privado `0700`, archivo regular `0600` del usuario y apertura
  legible. La configuración implícita se desactiva con `--config /dev/null`
  y la actualización con `--no-autoupdate`. El launcher inicia con entorno
  acotado y fija las métricas a `127.0.0.1:34082`.
- El launcher registra PID, boot ID y hora de inicio del proceso en
  `run/meta-named-tunnel.json`. El lock del launcher serializa sus operaciones.
  El conector manual reconocido se conserva como externo. Se valida usuario,
  binario, comando exacto con el mismo archivo de token y ausencia de
  configuración que pueda sustituirlo. Su `/ready` se busca en el listener
  propio de loopback entre 20241 y 20245. Una configuración ambigua o un
  conector sin propiedad acreditada requiere revisión en su terminal.
- La bitácora privada de `startup-logs/` distingue proxy disponible, PID
  identificado, `/ready` 200 y respuesta del webhook por HTTPS. Compara el
  HTTP 403 del challenge vacío con el rechazo local de Nest. Ese GET se
  rechaza antes de consultar datos y no valida un challenge autenticado ni
  acredita entrega o procesamiento de un POST. Las bitácoras del launcher
  guardan códigos y estados. El proxy registra únicamente hora, método y
  códigos de respuesta. Se descarta la salida cruda del conector.
- La ventana de sondeo del edge es de 30 segundos, con
  timeouts por comprobación. Si el conector pierde conectividad se
  conserva mientras cloudflared aplica su reconexión nativa. El launcher no
  instala un vigilante ni reinicia en bucle. Si cloudflared termina, un
  siguiente arranque explícito puede recuperar una sola instancia mientras
  no haya un conector externo ni un conflicto. Estado degradado devuelve
  código `2` y conserva la disponibilidad del CRM.
- Los accesos locales `meta-ingress/start-meta-tunnel.sh` y
  `meta-ingress/start-meta-tunnel-http2.sh` delegan al modo Meta del launcher.
  El segundo nombre se conserva para compatibilidad. El modo Meta no usa URLs
  temporales ni configuración de Voice. `start-dev-local-r1.sh` es el
  lanzador manual histórico, anterior al acceso directo actual.

#### Transición supervisada y parada

Desde Ubuntu, ejecutar primero la verificación con el conector manual
todavía activo. El modo `--meta` actúa solo sobre el ingress Meta y no
inicia Nest, Vite, PostgreSQL, Redis ni workers.

```bash
cd "$HOME/projects/twenty-inconnect"
launcher=packages/twenty-server/scripts/inconnect-dev-local-start.py
python3 -B "$launcher" --meta --verificar
```

Comprobar en la salida que se reconoce un conector externo, con `/ready`
y el rechazo esperado del webhook público. Si hay un conflicto, correlacionar
el PID informado con la terminal original mediante `ps -p PID -o
pid,tty,lstart` sustituyendo `PID` por el número mostrado. Revisar esa
terminal en privado y confirmar su identidad antes de continuar. Si no se
puede acreditar la identidad, detener la transición. No listar argumentos
que puedan contener credenciales de otros procesos.

En la terminal original, pulsar **Ctrl+C** únicamente sobre el conector
manual identificado y esperar su salida. Volver a la terminal del launcher
y ejecutar:

```bash
python3 -B "$launcher" --meta
python3 -B "$launcher" --meta --verificar
python3 -B "$launcher" --meta
```

Confirmar mismo PID administrado y los tres checks de proxy, edge y webhook.
Para acreditar parada, ejecutar la orden siguiente, verificar que ese
conector terminó y volver a ejecutar el arranque Meta. Mantener la ventana de
interrupción supervisada. La parada usa `pidfd` y valida nuevamente identidad
antes de enviar SIGTERM. Si un proceso es externo, su terminal sigue
administrándolo. El proxy conserva su lifecycle local.

```bash
python3 -B "$launcher" --detener-meta
```

Si falta el token o sus permisos difieren, revisar solo propietario, tipo
y modo con `stat` y legibilidad con el mismo usuario. Si falla la
comprobación del binario, revisar la versión instalada y `tunnel run --help`.
Ante un proxy ausente en verificación, usar `--meta` en la ventana
supervisada. Si el PID está registrado pero `/ready` no devuelve 200, dejar
que cloudflared reconecte y volver a verificar. Si falla la comparación de
HTTP 403, revisar hora y códigos en `meta-ingress/delivery-safe.log`. Un
PID sin marcador válido o un marcador con identidad ambigua requiere
resolver el conflicto antes de intentar otro arranque.

#### Rollback al conector manual permanente

Detener el conector administrado y abrir el mismo túnel en primer plano en
una terminal de Ubuntu con el usuario local autorizado. Conservar esa terminal para su
parada posterior. Si la comprobación de propiedad falla, resolverla antes de
abrir el conector manual.

```bash
python3 -B "$launcher" --detener-meta
env -i HOME="$HOME" PATH=/usr/bin:/bin LANG=C.UTF-8 LC_ALL=C.UTF-8 \
  "$HOME/twenty-inconnect-dev-local-r1/voice-r6/cloudflared" \
  tunnel --config /dev/null --no-autoupdate run \
  --token-file "$HOME/.config/twenty-dev/tunnel.token" >/dev/null 2>&1
```

En otra terminal, repetir `--meta --verificar`. El dominio y el callback
permanentes siguen siendo los del checkpoint. Los scripts Quick archivados
son históricos.

#### Recuperación supervisada de Voice con twenty-dev

El operador confirmó la aceptación física del conector administrado de
`twenty-dev`. El proxy Voice efectivo está limitado a
`127.0.0.1:34080` y usa `voice-r5-nginx/nginx.conf` con los includes
`voice-v2-inbound.conf`, `voice-v3-conference.conf` y
`voice-v4-recording.conf`. Sus seis rutas sólo aceptan POST.
Las cuatro huellas de esos archivos coinciden con las que exige el launcher.
La configuración local todavía contiene un origen Quick Tunnel para
`INCONNECT_VOICE_URL` e `INCONNECT_VOICE_INBOUND_URL`.

En la ventana autorizada, crear un Published application route separado
dentro del mismo conector empresarial **twenty-dev** con estos valores.

| Campo | Valor |
| --- | --- |
| Subdominio | `voice-dev` |
| Dominio | `inconnect.mx` |
| Hostname completo | `voice-dev.inconnect.mx` |
| Tipo de servicio | HTTP |
| Servicio | `http://127.0.0.1:34080` |
| Path | Expresión regular indicada abajo |
| Regla final del túnel | `http_status:404` |

```text
^/auth/inconnect-voice/(twiml|call-progress|inbound|inbound-progress|conference-hook|recording-hook)$
```
Mantener la regla de Meta para `meta-dev.inconnect.mx` y la
terminación 404. Usar HTTP/1.1 hacia Nginx y conservar el path y query
originales, con POST al origin y
sin redirecciones ni transformaciones. Nginx impone el método, el
request-target literal, el orden de query y un máximo de 16 KiB.
[Configuración de ingress de Cloudflare](https://developers.cloudflare.com/tunnel/features/locally-managed-tunnels/configuration-file/)

| Ruta bajo `/auth/inconnect-voice/` | Query que admite el proxy |
| --- | --- |
| `twiml` | Vacía |
| `inbound` | Vacía |
| `inbound-progress` | Vacía para el callback del número, o `id=<uuid>&parent=<CallSid>&source=dial` con `dial`, `client` o `screen` |
| `call-progress` | `id=<uuid>&source=number` o `source=dial` |
| `conference-hook` | `id=<uuid>&kind=room`, o `id=<uuid>&kind=<root/join/progress>&participant=<uuid>` |
| `recording-hook` | `id=<uuid>&segment=<uuid>` |

Nest valida `X-Twilio-Signature` con la URL pública HTTPS exacta, sus
parámetros de query, el formulario y el Account SID configurado. Mantener
`application/x-www-form-urlencoded`, el header de firma y los bytes del
cuerpo. Los callbacks dinámicos de progreso, conferencia y grabación los
construye Nest con el origen de sus URLs Voice.
[Validación de webhooks de Twilio](https://www.twilio.com/docs/usage/webhooks/webhooks-security)

1. Terminar llamadas y transferencias y cerrar Teléfono antes del corte.
   Guardar en privado los tres valores actuales de Twilio y el
   `app.env` anterior. Confirmar el inventario Voice en el procedimiento
   dedicado de mantenimiento.
2. Cambiar sólo `INCONNECT_VOICE_URL` a
   `https://voice-dev.inconnect.mx/auth/inconnect-voice/twiml` e
   `INCONNECT_VOICE_INBOUND_URL` a
   `https://voice-dev.inconnect.mx/auth/inconnect-voice/inbound` dentro de
   `~/twenty-inconnect-dev-local-r1/app.env`. Recargar el
   proceso Nest dedicado para aplicar el nuevo origen de firma. Usar el
   arranque habitual tras detener el PID verificado de Nest, según
   [reconstrucción y parada](#dev-local-r1--operación-del-crm-real).
3. Ejecutar la verificación focal desde el checkout. Debe acreditar el
   proxy, las URLs locales efectivas y el conector administrado ya activo.
   Los POST sin firma a las rutas habilitadas deben devolver 403 en
   loopback y HTTPS. Raíz, health, GraphQL y ajustes de grabación deben
   devolver 404 por el hostname público.

   ```bash
   python3 -B packages/twenty-server/scripts/inconnect-dev-local-start.py --verificar-voice-permanente
   ```

4. Actualizar manualmente estos tres campos de Twilio, todos con método
   POST. Verificar sus valores guardados en la consola.

   | Recurso de Twilio DEV | Campo | Valor |
   | --- | --- | --- |
   | TwiML App **Twenty INCONNECT Voice DEV** | Voice Request URL | `https://voice-dev.inconnect.mx/auth/inconnect-voice/twiml` |
   | Número DEV autorizado | A call comes in / Voice webhook | `https://voice-dev.inconnect.mx/auth/inconnect-voice/inbound` |
   | Número DEV autorizado | Call Status Callback URL | `https://voice-dev.inconnect.mx/auth/inconnect-voice/inbound-progress` |

El verificador focal usa el registro de identidad y el `/ready` del
conector administrado. Con las URLs permanentes explícitas, el arranque
diario sigue esa ruta de verificación, incluso en el entorno con DB 0 en
cuarentena. La rama histórica conserva sus referencias Quick para el
origen anterior. El conector pasa a servir ambos hostnames una vez que
el operador publica Voice. Su detención posterior requiere coordinar
ambos servicios.

## Corte consolidado CC-03 F3–F10

La consolidación es un cambio de aplicación sobre 001-C con la
corrección TypeORM y F2 activos. Su procedimiento único conserva el
rollback anterior y el historial financiero.
[Instalación y rollback de CC-03 F3–F10](INCONNECT_CC_03_MESSAGING_FINANCIAL_UX.md#instalación-y-rollback)

## Corte REQ-MSG-002-A en DEV-LOCAL-R1

El candidato del 16 de diciembre de 2026 actualizó únicamente Nest y Vite.
La ruta contextual se acreditó con una copia PostgreSQL aislada y se
verificó con sesión autorizada tras el corte. Los artefactos anteriores
de F3–F10 se conservan como rollback de aplicación y el esquema permanece.
[Instalación, evidencia y rollback](INCONNECT_MESSAGING_FLOATING_WORKSPACE.md#instalación-acreditada-en-dev-local-r1)

El corte posterior REQ-MSG-002-A-R1 del 16 de diciembre promovió únicamente
Vite y los catálogos. Se preservaron los servicios del corte anterior, y el
rollback de R1 restaura exclusivamente el frontend de REQ-MSG-002-A.
[Gates y rollback de R1](INCONNECT_MESSAGING_FLOATING_WORKSPACE.md#corte-de-r1-del-16-de-diciembre-de-2026)

REQ-MSG-002-A-R2 promovió Vite con los mismos servicios protegidos. El
rollback de R2 restaura el frontend R1 ya cotejado.
[Gates y rollback de R2](INCONNECT_MESSAGING_FLOATING_WORKSPACE.md#corte-de-r2-del-16-de-diciembre-de-2026)

## Estado operativo al 10 de noviembre de 2026

La vía autorizada en ese checkpoint para preparar la presentación era la colección estática de
Storybook DEMO-A5. Evitar `yarn start` para ese fin. El script raíz inicia
frontend y backend. También inicia el worker cuando puede conectarse al
puerto TCP 3000.
El arranque puede abrir conexiones a PostgreSQL y Redis y producir efectos
operativos, incluido procesamiento de colas por el worker. Los flags
`DISABLE_DB_MIGRATIONS` y `DISABLE_CRON_JOBS_REGISTRATION` omiten los pasos
correspondientes del entrypoint de la imagen. Nest conserva la inicialización
de módulos, datasources y sesiones. Vite aislado puede renderizar el frontend,
pero la navegación normal de las pantallas internas requiere backend, sesión
y metadata. Storybook usa datos ficticios y resuelve las interacciones con
Apollo/MSW en memoria. [Guía DEMO-A5](../../twenty-front/.storybook-demo-a5/README.md) ·
[Guion ejecutivo](../../twenty-front/.storybook-demo-a5/GUION.md)

Para servir un build existente desde la raíz del repositorio, el operador usa
`bash packages/twenty-front/.storybook-demo-a5/serve.sh`. El script sirve
únicamente en `127.0.0.1:6006` y se detiene con `Ctrl+C` en la terminal que
lo inició. El build local bajo `.cache` está fuera del inventario versionado.
Un clon nuevo requiere reconstruir la colección según la guía antes de
servirla.

En staging, S1 reportó la comprobación física de PostgreSQL y Redis en Proxmox
en su checkpoint. El estado actual de esos servicios queda sin verificar.
S2 y S2-R1 prepararon el contexto y las entradas de build. Quedan pendientes
la verificación de la aprobación del snapshot APK, el cierre de manifiestos,
la comprobación del builder y el primer build de Twenty. Se conserva la
barrera `staging-app-blocked`. El bootstrap, el arranque de Nest y del worker,
las migraciones, F13, Attention y la instalación del Store requieren sus
propias autorizaciones y gates. PG0/PG1, Stage C5 y exact-upgrade operativo
siguen **BLOCKED**. [Estado canónico](INCONNECT_PROJECT_STATUS.md) ·
[Procedimiento y restricciones de STAGING-S2](../../twenty-docker/inconnect-staging/STAGING-S2.md)

## Evidencia histórica 2026-10-14 — gates retenidos

This dated operational snapshot extends the historical 2026-10-12 product/runtime checkpoint below.
It governs F13 execution readiness; all existing licensing, security, authorization,
transaction, Messaging, and Record Access contracts remain in force.
Git and database state must be rechecked before action under the applicable authorization;
this documentation update performs no database inspection or physical execution.

### Product status and deployment boundary

- **IMPLEMENTED — F13A/B:** canonical phone resolution and automatic existing-record linking.
- **IMPLEMENTED / PHYSICALLY VERIFIED IN DEVELOPMENT — F13C.2B:** conditional fresh
  `NO_MATCH -> CRM create -> link` orchestration, physically accepted in disposable development PostgreSQL.
  This acceptance does not imply production activation, deployment, or environment provisioning.
- **PENDING — F13C.3:** deployment/migration preparation remains pending.
- **NOT ACTIVATED by this checkpoint:** no migration, principal provisioning, configuration activation,
  or deployment in normal local `default`, another environment, or production is asserted.
- Registered Fast Instance Commands: `1790793305698` (Auto Create Configuration) and
  `1790793305700` (Automation Principal); required order is **5698 before 5700**.
  Registration, local commits, and test success never authorize migration execution.
  Do not claim either command ran in normal local `default` or production without checking actual
  environment-specific tracking through a separately authorized inspection.

### Committed development preparation

- Exact-upgrade guards and writer-session verification tooling were committed locally:
  `ab6845a6489069db6663bc86c274e981e2478929` and `da8f1ab090805b2f89f5b12f105a24fddadbce59`.
- PG0 disposable physical-harness preparation was committed locally at
  `bd4b762e35b22c21cf5c57353eb5907d16df7c79`, adding exactly **16 files**.
  Its tests passed; its physical execution gate remains **BLOCKED**.
- The operational exact-upgrade executor also remains **BLOCKED**.
- Earlier documentation preflight matched branch `feature/inconnect-messaging` and HEAD
  `bd4b762e35b22c21cf5c57353eb5907d16df7c79`, with no tracked modifications or staged changes
  and exactly the 11 untracked lifecycle files described below. This is a snapshot, not a future guarantee.

### PG1 isolation evidence and limits

The following are reported results of earlier probes, not probes performed by this update:

- Rootless user/network/mount/PID namespaces work inside the normal Codex WSL sandbox.
- Private loopback and private procfs work.
- Minimal filesystem fencing hid the normal PostgreSQL socket and data directory for the
  inspected harmless workload; this is not blanket isolation acceptance for a database workload.
- Parent mounts and networking remained unchanged in successful probes.
- Supervised normal exit passed; a forced-timeout cleanup test passed.

Remaining limits and gates:

- Supervisor SIGTERM lifecycle acceptance remains incomplete.
- Automatic supervisor death propagation was not established.
- SIGKILL Stage D was not executed; guardian death recovery was not validated.
- Disposable PostgreSQL provisioning, session inspection, and physical command execution were not authorized.
- Successful namespace tests are not proof of a production-ready PostgreSQL supervisor.

### F13C.3B1 lifecycle tooling — SOURCE-ONLY IMPLEMENTATION COMPLETE

Exactly **11 source/test files** under
`packages/twenty-server/src/database/scripts/inconnect-exact-upgrade/physical-harness/lifecycle-probe/`
are accepted **ONLY as inert source-only development preparation** for a local development commit.
There is no live process adapter, no real filesystem evidence writer, and no physical lifecycle
acceptance. The tooling is not integrated into a live runner.

- **P1-A:** corrected and regression-tested.
- **P1-B:** corrected and regression-tested.
- **P1-C:** validated under the pure source contract; this does not establish kernel-backed identity authority.
- **P2-A:** historical reporting, current acceptance, and revocation reconciled.
- **P2-B:** malformed inventories fail closed while independently safe finalization continues.
- **P2-C:** kernel process identity, approved executable provenance, exec transitions, and partial
  acquisition are modeled separately.

Final independent review: **PASS_WITH_CONDITIONS**. Its only condition was documentation
reconciliation, satisfied by this checkpoint update. This supersedes the earlier M1-R failure,
pending P1-A/P1-B corrections, and pending M2 source review.

Latest reported validation: **4 focused Jest suites / 256 tests PASS**; server typecheck **PASS**;
targeted typed lint **PASS**; formatting and whitespace **PASS**; inert imports **PASS**.
These source-validation results were not rerun by this documentation update and do not authorize
physical lifecycle execution, PostgreSQL upgrades, or production activation.

### Execution boundary

- **BLOCKED:** Stage C5, PG1 physical execution, PG0 physical execution, and the operational
  exact-upgrade executor. Source tests and local commits do not lift these gates.
- Do not run Stage C or Stage D, enable PG1, provision disposable PostgreSQL, or inspect sessions
  without action-specific user authorization and satisfaction of the relevant acceptance gates.
- Do not run F13C Fast Commands 5698 or 5700, database setup/reset, or BullMQ consumers;
  do not modify normal PostgreSQL or change the current Codex WSL sandbox repair bind mount.
  This checkpoint grants no execution permission.
- Fixture IDs, local Workspace/Role IDs, and cluster identities are temporary evidence,
  never permanent product constants. Normal local `default` and disposable targets remain distinct.

## Key Commands

All examples below are references subject to the execution warning and action-specific authorization.

### Development

Use the independent entries above for DEV-LOCAL-R1. The worker target requires
separate authorization.

```bash
# Individual package development
npx nx start twenty-front     # Start frontend dev server
npx nx start twenty-server    # Start backend server
npx nx run twenty-server:worker  # Start background worker
```

### Testing

Select checks using the [testing strategy](#testing-strategy). Integration
tests with a DB reset require explicit authorization for the action and target.

```bash
# Preferred: run a single test file (fast)
npx jest path/to/test.test.ts --config=packages/PROJECT/jest.config.mjs --runInBand

# Run a full package suite when justified by scope or risk
npx nx test twenty-front      # Frontend unit tests
npx nx test twenty-server     # Backend unit tests
npx nx run twenty-server:test:integration:with-db-reset  # Integration tests with DB reset
# To run an individual test or a pattern of tests, use the following command:
cd packages/{workspace} && npx jest "pattern or filename"

# Storybook
npx nx storybook:build twenty-front
npx nx storybook:test twenty-front

```

### Code Quality
```bash
# Diff lint when main gives a useful scope for the current change
npx nx lint:diff-with-main twenty-front
npx nx lint:diff-with-main twenty-server
npx nx lint:diff-with-main twenty-front --configuration=fix  # Auto-fix

# Linting (full project - slower, use only when needed)
npx nx lint twenty-front
npx nx lint twenty-server

# Type checking
npx nx typecheck twenty-front
npx nx typecheck twenty-server

# Format selected files
npx nx format:write --files=path/to/file.ts,path/to/other-file.ts

# Check formatting without writing
npx oxfmt --check path/to/file.ts path/to/other-file.ts
```

### Build
```bash
# Build packages (twenty-shared must be built first)
npx nx build twenty-shared
npx nx build twenty-front
npx nx build twenty-server
```

### Database Operations

Setup, reset, initialization, migration, and migration generation require action-specific authorization; listing them here grants none.

```bash
# Database management
npx nx database:reset twenty-server         # Reset database
npx nx run twenty-server:database:init:prod # Initialize database
npx nx run twenty-server:database:migrate:prod # Run instance commands (fast only)

# Generate an instance command (fast or slow)
npx nx run twenty-server:database:migrate:generate --name <name> --type <fast|slow>
```

### Database Inspection (Postgres MCP)

The repository includes a read-only Postgres MCP configuration in `.mcp.json`. Only when that MCP is available in the current runtime and the specific database inspection is authorized, use it to:
- Inspect workspace data, metadata, and object definitions while developing
- Verify migration results (columns, types, constraints) after running migrations
- Explore the multi-tenant schema structure (core, metadata, workspace-specific schemas)
- Debug issues by querying raw data to confirm whether a bug is frontend, backend, or data-level
- Inspect metadata tables to debug GraphQL schema generation issues

Do not assume the MCP is available. When it is, treat it as read-only; for authorized write operations (reset, migrations, sync), use the CLI commands above.

### GraphQL
```bash
# Generate GraphQL types (run after schema changes)
npx nx run twenty-front:graphql:generate
npx nx run twenty-front:graphql:generate --configuration=metadata
```

### Database & Upgrade Commands
- **PostgreSQL** as primary database
- **Redis** for caching and sessions
- **ClickHouse** for analytics (when enabled)
- When changing entity files, an **instance command** is required; run its generator only with action-specific authorization (`database:migrate:generate --name <name> --type <fast|slow>`)
- **Fast** instance commands handle schema changes; **slow** ones add a `runDataMigration` step for data backfills
- **Workspace commands** iterate over all active/suspended workspaces for per-workspace upgrades
- Commands use `@RegisteredInstanceCommand` and `@RegisteredWorkspaceCommand` decorators for automatic discovery
- Include both `up` and `down` logic in instance commands
- Never delete or rewrite committed instance command `up`/`down` logic
- See `packages/twenty-server/docs/UPGRADE_COMMANDS.md` for full documentation

## Dev Environment Setup

For explicitly authorized environment setup, dev environments (Codex web, Cursor, local) use one script:

```bash
bash packages/twenty-utils/setup-dev-env.sh
```

This script starts Postgres + Redis (auto-detecting local services versus Docker), creates databases, copies `.env` files, and initializes the database schema by running migrations on a fresh database. It is designed to be idempotent, but repeated runs can still start services, create resources, modify files/data, or run migrations. Each invocation requires action-specific user authorization for its target and possible side effects; idempotence does not make it harmless validation.

- `--docker` — force Docker mode (uses `packages/twenty-docker/docker-compose.dev.yml`)
- `--down` — stop services
- `--reset` — wipe data and restart fresh
- **Skip the setup script** for source-only tasks, including architecture questions, code review, documentation, and focused source validation. Select static and behavior checks by scope, without starting services or databases.

**Note:** CI workflows (GitHub Actions) manage services via Actions service containers and run setup steps individually — they don't use this script.

## Registro de comandos: cadena base y extensión C2

La cadena base siguiente es la reportada en octubre antes de C2, no el total
actual universal. I-B añade en fuente el Fast `1792540800000`,
`CreateInconnectMessagingAttentionLedgerFastInstanceCommand`, registrado para
2.32.0 después de 5698/5700. Ver [I-B](INCONNECT_ATTENTION_ADAPTER_C2_I_B.md).
Registro no implica instalación; no se ha acreditado ejecución física de C2.
La tabla propuesta del distribuidor no es un comando registrado ni instalado.

### Messaging Instance Command Registration

The required Messaging upgrade chain is registered and discoverable by the normal upgrade runner, not merely present in the filesystem. Registered Fast commands are:

- Transport Spine — `1788982508902`
- Webhook Projection — `1789040000000`
- Template Intent — `1789473600000`
- Inbound Attachments — `1789682400000`
- Outbound Uploads — `1789768800000`
- Conversation Work State — `1790006024000`
- CRM Context Fields — `1790010000000`
- Phone Identity Fields — `1790550000000`
- Auto Create Configuration — `1790793305698`
- Automation Principal — `1790793305700`

The registered Slow command is Webhook Backfill — `1789040000001`. Current registration inspection found ten Messaging Fast Instance Commands, the one existing Messaging Slow Instance Command, and the existing Workspace Command in the normal provider discovery. The real upgrade mechanism groups and orders all Fast commands in the Fast sequence, then all Slow commands in the Slow sequence, then workspace commands; Slow is not interleaved globally with Fast by timestamp. The missing registrations previously identified for Webhook Projection Fast, Webhook Backfill Slow, and Outbound Upload Fast were corrected before this checkpoint. Permanent rule: every new Messaging Instance Command must be registered so that the normal upgrade runner can discover it.

The F13C commands are `2-32-instance-command-fast-1790793305698-add-inconnect-messaging-auto-create-configuration.ts`, implemented by `AddInconnectMessagingAutoCreateConfigurationFastInstanceCommand`, and `2-32-instance-command-fast-1790793305700-add-inconnect-messaging-automation-principal.ts`, implemented by `AddInconnectMessagingAutomationPrincipalFastInstanceCommand`. Both are registered for `2.32.0` at their filename timestamps. Registration and disposable validation do not imply execution in production.

The CRM Context Fields command is `2-32-instance-command-fast-1790010000000-add-inconnect-messaging-context-fields.ts`. It adds `core.inconnectMessagingContextField` with seven columns, a UUID primary key, Workspace FK, configuration/anchor composite FK, FieldMetadata/object/workspace composite FK, unique workspace + field, unique workspace + ordinal, `ordinal >= 0`, and cascading presentation-row lifecycle. It has no `messagingConfigurationId` column and requires no Slow Command. Its `down` removes only the ContextField table and its owned constraints/indexes; MessagingConfiguration, Conversations, Messages, ConversationMemberState, ObjectMetadata, FieldMetadata, and CRM record data remain. Loss of presentation configuration on downgrade is acceptable.

The Phone Identity Fields command is `2-32-instance-command-fast-1790550000000-add-inconnect-messaging-phone-identity-fields.ts`, implemented by `AddInconnectMessagingPhoneIdentityFieldsFastInstanceCommand` and registered for `2.32.0` at timestamp `1790550000000`. It adds `core.inconnectMessagingPhoneIdentityField` with Workspace, exact MessagingConfiguration anchor, and exact FieldMetadata/object/workspace integrity; unique workspace + Field and workspace + ordinal constraints; role and ordinal checks; and a partial unique index allowing at most one `PRIMARY` per workspace. Non-empty configuration having exactly one `PRIMARY` is additionally revalidated by the application service. No Slow Command or CRM backfill is required.

### Local Development Runtime

This checkout expects WSL/Linux for local Codex work. Node Linux v24.16.0 and repository Yarn 4.13.0 were validated. Do not mix Windows-installed `node_modules` native bindings with WSL Node, Nx, or Jest. A WSL `yarn install --immutable` restored Linux bindings without changing `yarn.lock`.

### PostgreSQL Environment Precedence

All dotenv loaders owned by `twenty-server` use fallback-only semantics. The stable precedence contract is:

1. An explicit value already present in `process.env`.
2. `.env.test` when `NODE_ENV === 'test'`, or `.env` otherwise, for variables absent from the process environment.
3. Existing undefined/default handling when neither source supplies a value.

Dotenv files must never silently replace caller-provided configuration from a shell, CI, container, or script. If explicit `process.env.PG_DATABASE_URL` points to a disposable database while `.env` points to `default`, the disposable URL remains effective. The same precedence preserves an explicit `process.env.PG_DATABASE_REPLICA_URL`; `.env` or `.env.test` supplies either URL only when that variable is absent externally.

`core.datasource.ts` and `raw.datasource.ts` intentionally retain their own dotenv loading because direct and CLI consumers outside Nest depend on the file fallback. Both obey the same safe precedence. Importing Core then Raw, or Raw then Core, cannot change an explicit database or replica URL. This invariant applies to later `twenty-server` dotenv loaders as well: never reintroduce `override: true` or equivalent behavior that silently replaces explicit process configuration.

Normal local development retains its existing fallback. When `PG_DATABASE_URL` is absent from the external environment and the selected dotenv file contains it, the application and CLI receive that value; developers do not need to export it manually. Environment-file discovery itself was not redesigned, so fallback still depends on the existing working-directory assumptions, including `packages/twenty-server` for the relevant direct loaders. This is a non-blocking tooling limitation, not a product defect.

For separately authorized destructive or disposable database validation, explicit `PG_DATABASE_URL` retains the precedence above, but defense in depth still applies. Under that authorization, verify the actual target and command tracking before an environment-specific execution claim or write, including `current_database()`, `inet_server_port()`, and `current_setting('data_directory')` where appropriate. A changed port or database name alone does not establish physical isolation. The current F13 physical-execution gates above remain blocked; this guidance does not authorize connecting, probing, provisioning, or running commands.

### Historical Fase 12A Tooling Incident

This note is historical and does not describe current environment-precedence behavior. Before the hardening, the then-active `override: true` policy caused a Fase 12A run intended for a disposable database to use the local `default` database. The mismatch was detected and stopped; it was local development only and never production. Read-only forensic review found no evidence of application-data DML, the Messaging tables were empty, and the Messaging upgrade chain registered at that time remained applied and marked complete locally. The local `default` database was intentionally left at the valid Messaging schema state of that incident; no rollback is implied. This historical observation is not current command tracking and makes no execution claim for the later F13C commands 5698 or 5700.

## INCONNECT Upstream Upgrade Procedure

Remote and branch model:

- `upstream`: official `twentyhq/twenty`.
- `origin`: INCONNECT fork.
- Stable product branch: `inconnect-main`.
- Feature branches: `feature/*`.
- Upgrade branches: `update/twenty-<version-or-date>`.

Before selecting an upstream reference, perform an INCONNECT impact analysis covering:

- ORM/query builders and Search;
- workspace permissions and actor context;
- Nest module wiring;
- metadata and owner relation helpers;
- GraphQL schema/codegen;
- Settings routes, API, and UI;
- Redis/cache contracts and generation fencing;
- instance/workspace/legacy migrations;
- authentication and workspace context.

Upgrade procedure:

Git writes in this procedure and its examples are performed personally by the user. Codex is restricted to read-only Git inspection; database, infrastructure and deployment actions retain their separate authorization gates.

1. Start from a clean, synchronized `inconnect-main`.
2. Run `git fetch upstream --tags`.
3. Inspect upstream commits, release notes, schema changes, and migrations before merging.
4. Create `update/twenty-<version-or-date>` from `inconnect-main`.
5. Merge the chosen upstream Twenty reference into the update branch without rewriting INCONNECT history.
6. Resolve conflicts preserving both the new upstream architecture and every INCONNECT security invariant.
7. Do not resolve generated GraphQL output manually when regeneration is the correct solution; update source operations/schema and run the repository codegen.
8. Review every upstream migration/instance/workspace command before applying it.
9. Never run `database:reset` against an existing environment.
10. Test the upgrade in local development and staging before production.
11. Run focused and regression coverage for `ownRecords`, `ownAndTeamRecords`, `allRecords`, writes, owner integrity, Team cache, policy cache, Record Access Settings, and Commercial Teams Settings.
12. Bootstrap the real backend and frontend; do not rely only on isolated tests.
13. Perform a manual smoke test for representative Executive, Coordinator, Supervisor, and Admin actors.
14. Back up the production database and establish rollback/recovery steps before deployment.
15. Merge the validated update branch into `inconnect-main` only after all checks pass.

Suggested commands after choosing a reviewed upstream reference:

```bash
git switch inconnect-main
git pull --ff-only origin inconnect-main
git fetch upstream --tags
git switch -c update/twenty-<version-or-date>
git merge --no-ff <reviewed-upstream-reference>
```

Do not apply migrations merely because the merge completed. Migration authorization and environment-specific backups remain separate gates.

## Convenciones de ingeniería y validación de fuente

Estas convenciones se aplican cuando la fase autoriza código. Los comandos no
son autorización y documentación sola no requiere builds/tests/codegen.

### Tech Stack
- **Frontend**: React 18, TypeScript, Jotai (state management), Linaria (styling), Vite
- **Backend**: NestJS, TypeORM, PostgreSQL, Redis, GraphQL (with GraphQL Yoga)
- **Monorepo**: Nx workspace managed with Yarn 4

### Package Structure
```
packages/
├── twenty-front/          # React frontend application
├── twenty-server/         # NestJS backend API
├── twenty-ui/             # Shared UI components library
├── twenty-shared/         # Common types and utilities
├── twenty-emails/         # Email templates with React Email
├── twenty-website/    # Next.js marketing website
├── twenty-docs/           # Documentation website
├── twenty-zapier/         # Zapier integration
└── twenty-e2e-testing/    # Playwright E2E tests
```

### Key Development Principles
- **Functional components only** (no class components)
- **Named exports only** (no default exports)
- **Types over interfaces** (except when extending third-party interfaces)
- **String literals over enums** (except for GraphQL enums)
- **No 'any' type allowed** — strict TypeScript enforced
- **Event handlers preferred over useEffect** for state updates
- **Props down, events up** — unidirectional data flow
- **Composition over inheritance**
- **No abbreviations** in variable names (`user` not `u`, `fieldMetadata` not `fm`)

### Naming Conventions
- **Variables/functions**: camelCase
- **Constants**: SCREAMING_SNAKE_CASE
- **Types/Classes**: PascalCase (suffix component props with `Props`, e.g. `ButtonProps`)
- **Files/directories**: kebab-case with descriptive suffixes (`.component.tsx`, `.service.ts`, `.entity.ts`, `.dto.ts`, `.module.ts`)
- **TypeScript generics**: descriptive names (`TData` not `T`)

### File Structure
- Components under 300 lines, services under 500 lines
- Components in their own directories with tests and stories
- Use `index.ts` barrel exports for clean imports
- Import order: external libraries first, then internal (`@/`), then relative

### Comments
- Use short-form comments (`//`), not JSDoc blocks
- Explain WHY (business logic), not WHAT
- Do not comment obvious code
- Multi-line comments use multiple `//` lines, not `/** */`

### State Management
- **Jotai** for global state: atoms for primitive state, selectors for derived state, atom families for dynamic collections
- Component-specific state with React hooks (`useState`, `useReducer` for complex logic)
- GraphQL cache managed by Apollo Client
- Use functional state updates: `setState(prev => prev + 1)`

### Backend Architecture
- **NestJS modules** for feature organization
- **TypeORM** for database ORM with PostgreSQL
- **GraphQL** API with code-first approach
- **Redis** for caching and session management
- **BullMQ** for background job processing


## Development Workflow

IMPORTANT: When Context7 is available and appropriate, use it for code generation, setup or configuration steps, and library/API documentation. Do not assume Context7 or another MCP is configured, and do not block work only because it is absent unless the requested task genuinely depends on that external source.

### Before Making Changes
1. Choose validation proportional to the change using the testing strategy below.
2. Ensure entity changes include instance commands. Running `database:migrate:generate` requires action-specific authorization.
3. Check backward compatibility of GraphQL schema changes and run `graphql:generate` after those changes.

### Code Style Notes
- Use **Linaria** for styling with zero-runtime CSS-in-JS (styled-components pattern)
- Follow **Nx** workspace conventions for imports
- Use **Lingui** for internationalization
- Apply security first, then formatting (sanitize before format)

### Testing Strategy

- Documentation-only changes use document integrity, relevant link and whitespace checks only.
- For small code changes, run focused checks of the affected behavior when needed. Use lint, types and formatting at the scope the change warrants. Skip `lint:diff-with-main` if it would scan a large historical diff and scoped checks cover the change.
- For security, authorization or persistence changes, exercise the critical paths and denials affected by the change. Preserve Owner Integrity, Record Access, isolation, transaction and idempotency guarantees.
- For functional validation, prefer the real browser flow in DEV-LOCAL-R1 when available and specifically authorized. Full suites are reserved for concrete risks, broad integration or a gate that requires them.
- Reuse recorded results while the covered code, dependencies and relevant conditions remain unchanged. Keep evidence of the checks actually run. Consolidate duplicate tests only while working in their module and preserve coverage. Keep the existing suites.
- Test observable behavior. Prefer user-visible roles, labels and text, realistic interactions with `@testing-library/user-event`, descriptive test names and clean mocks between tests.

## Important Files
- `nx.json` - Nx workspace configuration with task definitions
- `tsconfig.base.json` - Base TypeScript configuration
- `package.json` - Root package with workspace definitions
- `.cursor/rules/` - Detailed development guidelines and best practices
