# Voice V4 · Grabación y almacenamiento privado

Voice V4 está instalado en DEV-LOCAL-R1. El cierre focalizado de R2
conserva las llamadas y grabaciones verificadas. El modo automático de R3
quedó habilitado para el piloto autorizado en diciembre de 2026.
El cierre físico de Voice V3 R1 cubre las tres llamadas documentadas. Inbound,
Outbound y Conference de DEV-LOCAL-R1 conservan su configuración. PHYS-A0 sigue
NO-GO.
[Voice V3 R1](INCONNECT_VOICE_V3.md#cierre-funcional-y-operativo-de-r1-en-dev-local-r1)

## Captura y privacidad

La llamada lógica conserva su ID, el ConferenceSid y el tramo PSTN del cliente.
Twilio captura los dos sentidos de ese tramo en mono. El tramo es el mismo si
cambia el agente y pertenece al Conference exacto mediante su participante
persistido. V3 mantiene deshabilitadas las grabaciones automáticas de TwiML y de
tramos adicionales. El recurso Call Recording de Twilio admite detener esa
captura en una llamada activa. El recurso Conference Recording admite pausa y
reanudación y carece de esa operación de cierre.
[Twilio Recordings](https://www.twilio.com/docs/voice/api/recording#update-a-recording)

El piloto propuesto usa un aviso verbal versionado y confirmación explícita de
opt-in por el agente actual, con el cliente y el agente conectados. Se guarda
quién confirmó, cuándo, el aviso mostrado y la revisión aprobada. Una vez
aceptada la confirmación, la captura arranca automáticamente para la dirección
habilitada. El workspace parte deshabilitado y las llamadas sin vínculo CRM
quedan fuera de captura, reproducción y descarga. La confirmación del agente es
una declaración operativa y carece de evidencia directa e independiente de la
voz del cliente. El piloto exige acuerdo previo de todos los agentes
participantes y el aviso aprobado. Si el cliente rechaza, la llamada ordinaria
continúa. Si retira el consentimiento durante una captura, el procedimiento del
piloto exige terminar la llamada y continuar por un canal sin grabación. La
política y su texto requieren aprobación antes de cualquier llamada de prueba.

- **Hold ordinario y transferencia directa.** La captura sigue sobre el tramo
  PSTN. Puede conservar música de espera y los intervalos que oye el cliente.
  Durante un Hold ordinario el procedimiento prohíbe usar la sala para consultas
  privadas.
- **Transferencia asistida.** Antes de poner al cliente en Hold para consultar,
  el mismo bloqueo de la llamada reserva la operación de cierre. El POST de
  cierre se emite tras COMMIT. Sólo la respuesta terminal exacta o un evento
  terminal auténtico y correlacionado libera la barrera. Una lectura de
  procesamiento, un timeout y una respuesta con otra identidad conservan el
  bloqueo. La admisión TwiML del receptor también verifica la barrera.
- **Restauración.** Si el cierre queda incierto, se devuelve el control a la
  llamada comercial y el intento asistido falla. Un nuevo intento puede reemitir
  el cierre de un SID conocido. Tras completar, cancelar o rechazar, V3
  confirma la salida o el aislamiento del agente y la restauración del cliente.
  Sólo tras concluir esa transición puede arrancar un segmento nuevo. El fin
  del cliente tiene prioridad y corta la admisión de segmentos.
- **Tiempo de reproducción.** Twilio `skip` omite el intervalo pausado,
  `silence` conserva su duración como silencio. El cierre y reinicio de V4
  omite el intervalo privado mediante archivos separados, incluidos los
  segundos de espera de confirmación y restauración. No se sintetiza silencio ni
  se pegan archivos. La duración de cada segmento proviene del proveedor y se
  presenta aparte de la duración de la llamada.
  [Twilio PauseBehavior](https://www.twilio.com/docs/voice/api/recording#update-a-recording)

La garantía de fuente cubre los tramos que controla V4 y depende del
comportamiento documentado de Twilio y de un único iniciador de grabación en
la cuenta piloto para esas llamadas. Confirmar en una prueba física la
correlación y exclusión de audio. Otras herramientas de captura o conferencia
configuradas por un administrador de Twilio quedan fuera de esta garantía.

## Ingestión, autorización y recuperación

PostgreSQL conserva política, identidad de cuenta/aplicación, llamada,
Conference, tramo de cliente, segmento interno, Recording SID, evidencia de
callback, duración y fases independientes de captura e ingestión. Un intento
por época lógica y un Recording SID único por cuenta impiden duplicados. El
callback usa la firma oficial de Twilio y correlación exacta con el tramo,
la cuenta y el identificador del intento en la URL canónica. Persiste la
evidencia y el trabajo en la misma transacción. Un evento tardío no degrada
captura terminada. Un arranque con respuesta perdida se reconcilia con callback
exacto y jamás se reenvía por ausencia aparente.
[Twilio RecordingStatusCallback](https://www.twilio.com/docs/voice/api/recording#recordingstatuscallback)

Un trabajador de recuperación dentro de la API reclama filas vencidas por
lease PostgreSQL, revalida el Recording exacto, y descarga por HTTPS y
autenticación al endpoint fijo de Twilio. El callback sólo registra datos.
La recuperación ignora las URL reportadas por Twilio y rechaza redirects.
Valida MIME `audio/mpeg`, tamaño declarado cuando lo hay y tamaño real,
frames MP3 mono y duración aproximada del archivo. Para una respuesta sin
`Content-Length` exige la delimitación HTTP `Transfer-Encoding: chunked`.
SHA-256 y tamaño son de los bytes originales.
Se acotan la descarga a 32 MiB y el tiempo de red a 45 s. La descarga corre
fuera de las transacciones. Los errores temporales de red, disco y espacio
reprograman el trabajo con espera creciente. Una captura con SID desconocido
requiere callback auténtico o intervención que acredite su identidad; no se
elige una grabación coincidente de la cuenta.

La ruta privada reutiliza **FileEntity** como metadato genérico. El driver
genérico local de Twenty escribe streams al destino y carece de publicación
sin sobrescritura, fsync de directorio, raíz dedicada y lectura de rango con
un descriptor verificado. El adaptador de Voice agrega esos controles dentro
de su volumen privado, sin modificar el almacenamiento general. Se escribe
primero un archivo exclusivo de modo 0600. Se valida y sincroniza el contenido,
se publica un enlace duro en el mismo volumen y se sincroniza el directorio.
FileEntity y AVAILABLE se escriben juntos, bajo el lease vigente. Si el
trabajador pierde su lease o se interrumpe después de publicar el archivo, el
siguiente intento verifica la copia inmutable contra una recuperación
autenticada. Las escrituras parciales del intento se retiran al fallar. Una
caída abrupta puede dejar un `.partial` sin publicar. Operación deberá
inventariar estos restos por separado y obtener aprobación antes de limpiar.
Un archivo final presente pero incompatible queda excluido de reproducción y
requiere reconciliación operativa. No se sobrescribe un archivo existente.

La reproducción pasa por el backend y reautoriza cada solicitud HTTP a partir
de la sesión, Workspace Member actual, la visibilidad de la llamada y el Lead
exacto por Twenty y Record Access. La concesión de reproducción vive en la
política del workspace y se aplica en la consulta SQL final. Las Teams afectan
el alcance vigente por el contrato de Record Access. La descarga explícita
requiere además su concesión de Voice y `DOWNLOAD_FILE` vigente. La
administración requiere `SECURITY` vigente y un UserWorkspace autorizado por
el despliegue. Un FileEntity o un enlace histórico carecen de autoridad
directa. La ruta de audio verifica el archivo local, su tamaño y SHA-256
antes de emitir bytes y admite un único HTTP Range. Devuelve 206 o 416 según
corresponda. Una pérdida del archivo se detecta en la apertura, incluso cuando
el historial conserva el último estado durable de disponibilidad. El navegador
recibe audio y un ID de segmento sin URL de Twilio, clave del proveedor ni
ID de FileEntity. Una sesión cookie usa el reproductor nativo con Range. Una
sesión bearer carga, tras acción del operador, un Blob de hasta 32 MiB por
segmento. Revocar permisos bloquea solicitudes nuevas. El reproductor no
impide que un usuario autorizado conserve el audio que ya recibió.

## Capacidad, respaldo y restauración

El perfil inicial usa MP3 mono provisto por Twilio, sin transcodificar.
A **32 kb/s** de referencia, 1,000 minutos consumen **240 MB** y 10,000
consumen **2.4 GB**, en unidades decimales y antes de respaldos. A
**64 kb/s**, consumen **480 MB** y **4.8 GB**. Medir el bitrate y el
consumo real del piloto y reservar espacio adicional para staging, reintentos,
sistema de archivos y copias de respaldo.

La operación requiere un volumen persistente propio, montado de forma
coherente para todas las réplicas de la API con semántica POSIX de enlaces
duros, exclusión y fsync. La raíz absoluta debe existir, pertenecer a la cuenta
de servicio y quedar fuera de rutas públicas y capas efímeras. Usar acceso
0700 a directorios, cifrado en reposo bajo custodia de INCONNECT y TLS para
navegador y proveedor. Monitorear espacio e inodos, latencia, antigüedad de
leases, fallos por clase, segmentos pendientes e integridad. Para escalar,
mantener almacenamiento compartido o un único escritor con acceso coherente
para los lectores. Validar esa topología antes de multiplicar réplicas.

Respaldar PostgreSQL y los archivos como conjunto verificable. Usar un corte
consistente o un manifiesto snapshot con workspace, segmento, tamaño,
SHA-256 y archivo, y verificarlo al restaurar fuera del entorno activo.
Ejercitar la recuperación sin Twilio, registrar RPO/RTO y vigilar archivos
faltantes, restaurados o huérfanos. Un volumen cifrado y una descarga correcta
no acreditan restaurabilidad. Acordar retención, borrado local y legal hold
antes de producción. Para datos financieros, evitar pedir o repetir datos de
tarjeta durante captura y diseñar un canal separado para pagos o una barrera
comprobada por el responsable de seguridad. Twilio y este incremento no
acreditan cumplimiento PCI.

La eliminación futura de la copia de Twilio requiere política aprobada,
verificación del respaldo y restauración local, doble control o aprobación,
retención y legal hold, guarda de auditoría por SID, idempotencia durable,
rotación de credenciales, resolución de resultados ambiguos y conciliación
por el proveedor. V4 carece de purge y no altera el almacenamiento remoto.

## Solicitud de autorización para DEV-LOCAL-R1

Cada paso corresponde a una aprobación enfocada. Los gates PG0/PG1, Stage C5,
PHYS-A0 y exact-upgrade operativo mantienen su estado. No usar la cadena general
de migraciones para aplicar sólo V4.

1. Confirmar el esquema Slow `2.32.0_AddInconnectVoiceRecordingSlowInstanceCommand_1795791600000`
   y el instalador dedicado. Desde el build de twenty-server, el plan sin
   conexión es `node dist/database/scripts/inconnect-voice-v4/install.js --plan`.
   Aprobar primero la inspección con
   `node dist/database/scripts/inconnect-voice-v4/install.js --inspect`.
   Para instalación, aprobar la ventana sin clientes, el respaldo con
   `pg_dump` y su verificación por `pg_restore --list`, y el comando
   `node dist/database/scripts/inconnect-voice-v4/install.js --install 1795791600000`.
   El instalador comprueba la identidad dedicada, ausencia de llamadas,
   ofertas y reservas activas y los dos registros de tracking. Detener sólo
   la API dedicada durante la ventana, dejando persistentes los flags V3.
   Tras un commit ambiguo, volver a inspeccionar antes de cualquier reintento.
2. Aprobar el build con `yarn nx build twenty-server` y
   `yarn nx build twenty-front`, el cambio de build en el runtime de
   DEV-LOCAL-R1 y el reinicio de su API dedicada. Conservar los flags de
   Inbound, Outbound, Conference, Hold y Transfer en sus valores de V3 R1.
3. Aprobar un volumen privado de desarrollo, su ruta absoluta y la cuenta
   de servicio. Crear el directorio privado con
   `install -d -m 0700 -- <raíz-aprobada>` bajo esa cuenta, y confirmar
   escritura, enlace duro, fsync y espacio. Añadir las variables de abajo
   al entorno dedicado. Habilitar recuperación primero con admisión apagada.
4. Aprobar en el Nginx y túnel dedicados únicamente
   `POST /auth/inconnect-voice/recording-hook?id=<callId>&segment=<segmentId>`.
   Preservar URL y query originales, imponer límite 16 KiB y evitar guardar
   query/cuerpo/cabeceras de firma en logs. Validar configuración con
   `nginx -t -c <config-dev-aprobada>`, recargar sólo el proceso dedicado
   y comprobar que una petición sin firma responde 403. La aplicación
   entrega esa URL a Twilio al iniciar cada segmento. No se requiere editar
   la TwiML App ni el número. Confirmar permisos de la clave DEV para crear,
   finalizar y leer el Recording del tramo y para GET del MP3.
5. Aprobar aviso, opt-in verbal, agentes del piloto, Lead de prueba y
   concesiones de reproducción y descarga. Usar GET y POST
   `/auth/inconnect-voice/recording-settings` con la sesión administrativa
   aprobada. El POST usa la revisión devuelta por GET, `notice`, `inbound`,
   `outbound`, `playbackMembers` y `downloadMembers`. Las listas contienen
   IDs Workspace Member de ese workspace. Habilitar admisión sólo después
   de validar el callback y almacenamiento. Para desactivar, impedir nuevas
   confirmaciones y drenar las llamadas autorizadas manteniendo recuperación.
6. Autorizar explícitamente las llamadas de piloto, la grabación del celular
   y ambos navegadores, y una revocación reversible de Record Access del Lead
   de prueba. Aprobar los cambios CRM individualmente.

```dotenv
INCONNECT_VOICE_RECORDING_ADMISSION=false
INCONNECT_VOICE_RECORDING_RECOVERY=false
INCONNECT_VOICE_RECORDING_STORAGE_ROOT=<raíz-absoluta-privada-aprobada>
INCONNECT_VOICE_RECORDING_ADMINS=<UserWorkspace-UUID-del-administrador-autorizado>
INCONNECT_VOICE_RECORDING_PILOT_NUMBER=<E.164-del-celular-autorizado>
INCONNECT_VOICE_RECORDING_PILOT_AGENTS=<dos-UUID-de-UserWorkspace-del-piloto-separados-por-coma>
```

## Matriz de validación manual

1. Probar llamada entrante y saliente vinculadas al Lead sintético. En una,
   omitir la confirmación y comprobar que conserva el flujo sin grabación.
   En las aprobadas, leer el aviso, obtener opt-in, confirmar desde el
   navegador del agente y comprobar que el indicador cambia al confirmarse
   la captura.
2. Decir frases sintéticas distintas antes y después de Hold, de la
   transferencia directa y de la asistida. En la consulta, decir una frase
   exclusiva en cada navegador. Completar una transferencia y comprobar
   cancelación y rechazo en llamadas aparte. Terminar una llamada durante
   consulta. En un ensayo de fallo aprobado, impedir la confirmación de
   cierre y comprobar que el receptor nunca entra en consulta.
3. En Calls y Recents, esperar disponibilidad local. Correlacionar el
   ID lógico con cada segmento. Comparar `sha256sum -- <archivo-privado>`
   y tamaño con los metadatos de ese segmento por inspección autorizada.
   Escuchar la grabación desde Twenty, buscar dentro del audio y comprobar
   que las frases de consulta nunca aparecen en ninguno de los segmentos.
4. Identificar en la pestaña Network los GET de Twenty y las respuestas
   206. Para comprobar la independencia completa, bloquear temporalmente
   la salida a Twilio sólo para la API dedicada después de cerrar el
   piloto, o comprobar trazas de egreso de la reproducción con acceso
   explícitamente aprobado. Reproducir de nuevo desde una sesión nueva.
5. Repetir la URL en el navegador sin concesión y tras revocar el acceso
   vigente al Lead. Esperar 403 o 404 sin bytes de audio. Comprobar que
   reproducción y descarga obedecen permisos separados y que un acceso
   anónimo al endpoint de archivos genérico tampoco obtiene el contenido.

## Validación de fuente del 30 de noviembre de 2026

Pasaron 22 pruebas nuevas en tres suites V4. Las pruebas usan eventos
firmados de prueba, dobles de Twilio y PostgreSQL, y bytes MP3 sintéticos
en directorios temporales de Linux. Cubren rechazo de firmas, orden de
eventos, barrera de consulta y restauración, fallos de almacenamiento,
leases, correlación de la autorización y reproducción local sin red.
Pasaron el chequeo de tipos en los archivos modificados, el typecheck de
frontend, Oxlint con tipos y Oxfmt en el alcance V4. El typecheck global
de servidor devolvió errores fuera del alcance V4, incluidos resolución
de dependencias y tipos de utilidades de prueba. El plan de instalación
emitió las cuatro sentencias del Slow sin abrir una conexión.
La instalación, las comprobaciones físicas de audio y la activación
están pendientes.

## Archivos de esta entrega

- Servidor. `src/modules/inconnect-voice/recording/` contiene captura,
  política, almacenamiento, MP3, recuperación, controlador y tres suites.
  Se conectan `inconnect-voice.module.ts`, `inconnect-voice.service.ts`,
  `inconnect-voice-call.store.ts` y los puntos de Conference de
  controlador, servicio, estado, store, recovery y webhook.
- Esquema y preparación. Slow `1795791600000`, registro de Instance
  Commands, runtime de instaladores Voice y `src/database/scripts/inconnect-voice-v4/install.ts`.
- Frontend. `VoiceRecordingPanel.tsx`, `VoiceConferenceControls.tsx`,
  `VoiceCallHistory.tsx`, `VoiceRecents.tsx`, `voiceApi.ts` y catálogos
  de Lingui `en.po` y `es-ES.po`.
- Documentación. Guía V4, referencia desde V3, estado canónico y
  backlog de telefonía.

Evidencia local de comandos, alcances, hashes, salidas, JSON de Jest,
recursos y estado Git en `.cache/inconnect-voice-v4-validation-20261130/`.

## Instalación y piloto DEV-LOCAL-R1 del 30 de noviembre de 2026

El Slow exacto `1795791600000` está aplicado. La inspección de seguimiento
confirmó sus dos filas, de instancia y workspace. PostgreSQL dedicado
validó tres tablas con 24, 5 y 9 columnas, sus llaves y restricciones, y
siete índices. El snapshot se conservó en `voice-v4-backup.khZAMv` bajo el
runtime privado. Coincidieron las huellas de llamadas, tramos, ofertas,
FileEntity y permisos anteriores. Se conservaron 46 llamadas, 89 tramos,
18 ofertas, 901 s y cero llamadas, ofertas o reservas activas.

[CRM local](http://127.0.0.1:33001). API Nest en 33000, Vite en 33001,
Nginx en 34080, PostgreSQL en 55432 y Redis en 56379, todos ligados a
loopback. El recuperador V4 registró disponibilidad tras consultar
PostgreSQL desde el build activo. Este recuperador vive en la API y
opera con leases de PostgreSQL. El worker general de BullMQ no es
necesario para grabaciones. Inbound, Outbound, Conference, Hold y
Transfer quedaron activos. La configuración mantiene apagados el
registro de cron y la ejecución general de migraciones.

La raíz de Voice es
`/home/alberto/twenty-inconnect-dev-local-r1/voice-recordings` en ext4.
Tiene modo 0700 y el fixture sintético de 1,008 bytes quedó en
`.pilot-fixtures`, en modo 0600. Se verificaron publicación completa,
apertura, SHA-256 y repetición idempotente con otro lease. El proceso
conserva la ruta al reiniciarse. Para sustituir el almacenamiento,
montar un volumen privado POSIX con la misma semántica en la raíz
aprobada, restaurar archivos y metadatos consistentes, verificar los
hashes y cambiar sólo `INCONNECT_VOICE_RECORDING_STORAGE_ROOT` con los
componentes V4 drenados.

El origen DEV de Twilio se verificó mediante GET de la aplicación y el
número existentes. La clave de desarrollo pudo leer un Call SID histórico
del piloto y consultar sus grabaciones. El Nginx local publica únicamente
el callback exacto. La solicitud sin firma se rechazó en local y por el
túnel. Una firma sintética válida llegó a la barrera de correlación y fue
rechazada por carecer de segmento. El endpoint genérico no admite el
directorio de grabaciones. Ninguna prueba creó llamadas ni grabaciones.

La política V4 está en revisión 1 y la admisión está activa. Los controles
se aplican al confirmar y al iniciar cada segmento. Exigen coincidencia
exacta del número del cliente con el número piloto, el origen entrante y
destino saliente autorizados, y coincidencia de los dos agentes con el
equipo habilitado de Conference. Se exige un Lead vinculado y una
confirmación nueva de consentimiento en cada llamada. El administrador
puede reproducir y los permisos de descarga explícita quedan vacíos.
Voice Test puede continuar como segundo agente de Conference. Su acceso
CRM se conserva y carece de concesión V4 de reproducción. Su sesión
InPrivate mostró cero Leads. La comprobación del enlace directo se
interrumpió por la verificación de URL del controlador de Edge y queda
pendiente de confirmación manual.

El typecheck nativo de servidor pasó. Los 191 diagnósticos de la
invocación anterior de `tsc` con la configuración de build estaban
fuera del inventario V4. La compilación Nest con SWC y el arranque real
funcionaron. Pasaron 15 pruebas focalizadas de captura y el lint
tipado y formato de los seis archivos ajustados en el piloto.

### Primera grabación y pruebas restantes

1. Abrir el [Lead de prueba](http://127.0.0.1:33001/object/lead/de082d27-e4c1-47d1-899f-81f9ca2ac6a0)
   en la sesión del administrador. En **Teléfono**, ponerse disponible.
   Para A, dejar Voice Test fuera de línea hasta que el administrador
   conteste. Llamar desde el celular de pruebas al número DEV terminado en
   **2140** y responder en la sesión del administrador.
2. Ya conectados, leer «Esta llamada será grabada para fines de prueba y
   evaluación de calidad. ¿Estás de acuerdo con continuar?». Después
   de un sí explícito, pulsar **Confirmar aviso y consentimiento del
   cliente** en el softphone. Esperar **Grabación activa**, decir
   «V4 piloto, frase comercial uno» y terminar la llamada.
3. En **Recientes** o en **llamadas del Lead → Ver detalles de la
   llamada → Grabaciones**, esperar **Disponible en Twenty** y pulsar
   **Reproducir grabación**. Para B, seleccionar el Lead en el marcador
   del administrador y hacer la llamada al celular autorizado, con la
   misma secuencia de consentimiento y reproducción.
4. Para C y D, poner también disponible a Voice Test. En llamadas
   separadas, usar **Transferir → Directa** y **Transferir →
   Asistida**. En la consulta asistida decir «V4 consulta violeta 734»
   únicamente entre navegadores. Completar la transferencia, decir una
   frase distinta con el cliente y revisar todos los segmentos tras
   colgar. La frase privada debe faltar en cada segmento.
5. Para F, repetir la asistida y usar **Cancelar transferencia** en
   el navegador de origen. En otra llamada, rechazar la oferta en Voice
   Test. Comprobar restablecimiento con el cliente y reanudación en un
   segmento separado. Para H, omitir la confirmación y comprobar que
   la llamada no adquiere segmentos.
6. Para G, abrir el mismo enlace del Lead en Voice Test y corroborar
   la denegación. Si se prueba la URL de reproducción exacta de la
   grabación desde esa sesión, debe devolver 403 o 404 sin audio.
   La sesión administradora debe reproducir.
7. Para I, ejecutar desde `packages/twenty-server` en WSL
   `node ../../.cache/inconnect-voice-v4-pilot-20261130/check-recording.cjs`.
   Lee sólo el clúster de desarrollo identificado, abre los archivos
   locales y verifica MIME, longitud y SHA-256. Para J, abrir Network
   durante la reproducción y corroborar el GET de Twenty. El caso
   automatizado en fuente reproduce con Twilio inaccesible. La prueba
   física de egreso del backend corresponde a la primera grabación real.

Evidencia de instalación y salud en
`.cache/inconnect-voice-v4-pilot-20261130/`. El build anterior a V4
sigue disponible en la evidencia privada de mantenimiento. Aún faltan
las llamadas manuales, la ingestión de audio capturado por Twilio, la
reproducción física y la aceptación operativa.

## R1 · Incidente del túnel de DEV-LOCAL-R1

Cloudflare dejó de reconocer el registro del Quick Tunnel anterior. El
primer `Unauthorized: Tunnel not found` quedó registrado a las 15:07:42
(hora de Ciudad de México). El conector conservaba un PID pero su
`/ready` devolvió 503 con cero conexiones y el DNS público devolvió
NXDOMAIN. Nest y Nginx alcanzaban las barreras de firma localmente.

Entre las 15:20:38 y las 15:22:03, Request Inspector registró HTTP 502
de Cloudflare en los cuatro inicios entrantes y los dos salientes,
antes de generar TwiML. Debugger registró `11200` para esos inicios y
`15003` para los cuatro callbacks de progreso entrante. Los dos
Call SID salientes correspondían a intenciones de la sesión SDK del
piloto y ambas se cerraron sin crear tramos. No quedaron llamadas,
ofertas ni reservas activas. PostgreSQL conservó el esquema V4, la
política revisión 1 y cero grabaciones o eventos nuevos.

Con autorización específica se reemplazó el conector y se sincronizó
el origen `https://aqua-direct-agriculture-quantum.trycloudflare.com`.
Por lectura posterior en Twilio se confirmó el único cambio `voice_url`
de la TwiML App **Twenty INCONNECT Voice DEV** y los cambios
`voice_url` y `status_callback` del número DEV terminado en 2140.
Los tres webhooks conservan POST. Las URLs anteriores y posteriores
quedaron guardadas en la evidencia privada del rebind.

La API dedicada volvió a arrancar con los mismos flags persistentes
de Inbound, Outbound, Conference y Recording. El recuperador V4 quedó
listo y PostgreSQL conservó su esquema e inventario. Se comprobó el
rechazo HTTP 403 de POST sin firma por las seis rutas públicas y
locales. Con la configuración activa se verificaron 13 URLs, incluidas
las de progreso, los cuatro tipos de callback de Conference y el de
grabación. Sus firmas se aceptaron para el nuevo origen y se rechazaron
si estaban calculadas para el anterior. Un webhook entrante sintético
con firma válida devolvió TwiML de rechazo para un origen ajeno al
piloto, sin crear una llamada. Se conservaron el consentimiento
previo y la exclusión de audio de consulta privada.

El entorno queda listo para repetir la primera grabación real.
Recargar el CRM y comprobar que Teléfono muestra al administrador
**Disponible** antes de llamar desde el celular autorizado. El último
sondeo administrativo conservó la preferencia Disponible, con el
dispositivo aún sin registrar. La llamada física y la reproducción
siguen pendientes de la prueba manual.

**Pendiente operativo.** Sustituir el Quick Tunnel por un endpoint
HTTPS estable de DEV-LOCAL-R1, en una intervención de infraestructura
separada y autorizada. La intervención deberá sincronizar el origen
público de la API, las URLs de Twilio y la validación de firmas.
Este cierre mantiene el Quick Tunnel de reemplazo.

El preflight `python3 packages/twenty-server/scripts/inconnect-voice-dev.py check-ingress`
verifica conexiones listas y las rutas canónicas locales y públicas de
las dos direcciones, Conference y Recording antes de reintentar el
piloto. Distingue un 403 esperado de un 502 de Cloudflare. Es una
verificación sin llamadas y sin modificaciones en Twilio.

La evidencia de Request Inspector, Debugger, PostgreSQL y los checks
de R1 está en `.cache/inconnect-voice-v4-r1-20261130/`.

## R1 · Recuperación del 1 de diciembre de 2026

Se recuperó el entorno existente después de un apagado completo. El
control de PostgreSQL confirmó la misma instancia dedicada y recuperó
el registro WAL existente. Redis cargó su AOF persistente y se
verificó la misma identidad por TCP y socket Unix. Nest y Vite
respondieron HTTP 200. El recuperador de grabaciones integrado en
Nest registró `Voice recording recovery ready`. El arranque final no
registró errores de nivel ERROR ni FATAL.

La inspección de sólo lectura confirmó el esquema y tracking del
Slow `1795791600000`. La comparación con el cierre anterior conservó
48 llamadas, 89 tramos, 18 ofertas y 901 s. Quedaron cero llamadas
activas, ofertas abiertas, reservas, grabaciones y eventos de
grabación. La raíz privada `/home/alberto/twenty-inconnect-dev-local-r1/voice-recordings`
sigue disponible con permisos 0700. El fixture existente conserva sus
1008 bytes y su SHA-256. No se ejecutaron migraciones.

El conector anterior dejó de resolver. El nuevo origen
`https://stripes-ant-quality-exec.trycloudflare.com` se verificó por DNS
público y por HTTPS hacia el proxy dedicado antes de sincronizar la
TwiML App **Twenty INCONNECT Voice DEV** y el número DEV terminado en
**2140**. Por lectura posterior se comprobaron `twiml` en la App y
`inbound` e `inbound-progress` en el número, todos bajo
`/auth/inconnect-voice/` y con POST. Se guardaron las URLs anteriores y
posteriores en la evidencia de la recuperación.

Los seis webhooks rechazaron los POST sin firma con HTTP 403. Se
verificaron 13 URLs generadas para el origen vigente, incluidas las de
Conference, progreso y Recording. Las firmas calculadas para el
origen anterior fueron rechazadas. Un webhook entrante sintético y
firmado recibió TwiML de rechazo por estar fuera del piloto. La sonda
de grabación firmada con identidad sin correlación recibió 403. Las
sondas dejaron el inventario intacto.

Inbound, Outbound, Conference y Recording permanecen activos. La
política revisión 1 conserva la admisión limitada al celular y a los
dos agentes autorizados, con Lead vinculado y consentimiento previo.
La reproducción mantiene su única concesión administrativa y la
descarga explícita sigue deshabilitada. La evidencia del arranque,
las lecturas de Twilio y las sondas está bajo
`.cache/inconnect-voice-v4-r1-resume-20261201`.

Para comenzar, abra [CRM local](http://127.0.0.1:33001) como administrador,
abra **Teléfono** y confirme que quede efectivamente **Disponible**. La
última sonda de recuperación aún veía el dispositivo sin registrar.
Desde el celular autorizado llame al número DEV terminado en 2140 y
siga [la prueba entrante A](#instalación-y-piloto-dev-local-r1-del-30-de-noviembre-de-2026).
La grabación física y la reproducción desde Twenty siguen pendientes.
Sustituir el Quick Tunnel por un endpoint HTTPS estable sigue siendo
una intervención de infraestructura separada. PHYS-A0 permanece **NO-GO**.

## R2 · Recuperación de ingestión del 1 de diciembre de 2026

El operador confirmó entrada, salida, consentimiento y captura activa en
cuatro llamadas reales del piloto. Twilio registró cuatro MP3 mono
completados. Twenty conservó los ocho callbacks correlacionados, dos por
segmento. Los trabajos quedaron pendientes con reintentos. El recuperador
obtenía HTTP 200 y `audio/mpeg` con `Transfer-Encoding: chunked`. Exigía
`Content-Length` y descartaba las respuestas antes de leer el audio.

R2 acepta la delimitación `chunked` cuando el proveedor omite la longitud.
Con una longitud declarada sigue verificando su coincidencia. Conserva
el límite de 32 MiB, el timeout, la autenticación, el rechazo de redirects,
la validación de frames MP3 mono y duración, SHA-256 y la publicación bajo
lease. Una descarga interrumpida no publica un archivo completo. El
frontend consulta periódicamente la autoridad de Twenty mientras está
abierto el panel de grabaciones. R2 no requirió cambios de frontend.

Se adelantó únicamente el siguiente intento de los cuatro trabajos
identificados. El recuperador reclamó sus leases y los cuatro segmentos
terminaron en `AVAILABLE` con un archivo privado y una referencia por
segmento. Se comprobó que el archivo local coincide con los bytes
recuperados de Twilio y con los bytes entregados por el endpoint Voice.
El inventario quedó sin archivos duplicados, parciales ni leases activos.

| Hora CDMX | Dirección | Grabación | Bytes | SHA-256 |
| --- | --- | ---: | ---: | --- |
| 11:39 | Entrante | 12 s | 46811 | `b32d72758cbef83d5d21923d09a8257d0c807f545d764aebf4453da58d146ef7` |
| 11:40 | Entrante | 13 s | 49737 | `d11be5686a55fdd2a2de4921901ac04f3251315408b43ffe1784e595ac209451` |
| 11:41 | Saliente | 53 s | 211174 | `1e0f6146e3aa5e32c1958ed52bf10be9cd3d561987bd7aab2e1cb9dd37c6e935` |
| 11:42 | Entrante | 31 s | 124134 | `274872e7a905a2602e92117d06519799e600085ded56958a04733fb75ebaaa8a` |

La sesión administrativa confirmó que las cuatro llamadas están en
Recents y en el historial del Lead. Para cada segmento, el endpoint
autorizado sirvió el MP3 completo con HTTP 200, el rango solicitado
con 206 y el rango inválido con 416. Las rutas anónimas y genéricas
rechazaron el acceso. La descarga explícita devolvió 404 y la política
conservó la lista de descarga vacía. La prueba focalizada de
reproducción verificó que la ruta mantiene el servicio disponible
sin egreso de audio. La verificación visual con Chrome quedó bloqueada
por la comprobación de URL de la herramienta de navegador. La escucha
desde la sesión del operador queda pendiente.

Para escucharlas en el [Lead de prueba](http://127.0.0.1:33001/object/lead/de082d27-e4c1-47d1-899f-81f9ca2ac6a0),
abra **Calls**, localice la llamada, expanda **Grabaciones** y pulse
**Play recording**. Si aparece el reproductor nativo pausado, pulse
su botón de reproducción. El mismo control está en
**Teléfono → Recents → Ver detalles de la llamada → Grabaciones**.

Pasaron 26 pruebas focalizadas, el typecheck de servidor, el lint tipado
y el formato de los archivos modificados. Sólo se reinició Nest de
DEV-LOCAL-R1. Inbound, Outbound, Conference y Recording siguen
habilitados con el consentimiento y las restricciones del piloto.
PHYS-A0 sigue **NO-GO**. Evidencia operativa privada en
`.cache/inconnect-voice-v4-r2-20261201`.

Pendientes UX del piloto sin impacto en la recuperación de R2

- Mezcla de textos en español e inglés.
- Etiqueta genérica «Workspace member» en el historial.
- Presentación de estados de grabación.
- Posible desbordamiento horizontal en Calls.

## Cierre funcional y operativo focalizado de R2

El operador confirmó reproducción desde **Recents** y desde **Calls** en
el Lead, también con el softphone **Offline**. Confirmó el aviso y el
consentimiento antes de capturar, el indicador **Recording active** y
la captura activa en el agente receptor después de una transferencia.

### Correlación de llamadas del 1 de diciembre de 2026

La lectura acotada al celular, workspace, cuenta y aplicación DEV
correlacionó cinco llamadas lógicas atendidas, cuatro entrantes y una
saliente. Todas estaban vinculadas al Lead autorizado y registraron
consentimiento de revisión 1 antes del intento de captura. Cada llamada
conserva un Recording SID completado en el tramo del cliente y un
MP3 mono local con el mismo tamaño y SHA-256 que FileEntity. Los diez
eventos de inicio y fin corresponden a esos mismos segmentos. El
manifiesto privado conserva las identidades y las cinco huellas completas.

| Inicio CDMX | Dirección | Conversación (s) | Grabación Twilio (s) | Frames MP3 (s) | Bytes |
| --- | --- | ---: | ---: | ---: | ---: |
| 11:39:16 | Entrante | 20 | 12 | 11.703 | 46811 |
| 11:40:05 | Entrante | 25 | 13 | 12.434 | 49737 |
| 11:41:24 | Saliente | 54 | 53 | 52.793 | 211174 |
| 11:42:43 | Entrante | 32 | 31 | 31.033 | 124134 |
| 12:42:47 | Entrante | 100 | 69 | 68.389 | 273554 |

La llamada de **12:42:47** registra un **Hold/Resume** manual de
aproximadamente 11,4 s antes del consentimiento y dos transferencias
**directas** completadas. Las dos terminaron entre el callback de
`in-progress` y el de `completed` del mismo Recording SID. El
operador vio la captura activa en el agente receptor. La grabación
de 69 s ocupa 273554 bytes y su SHA-256 es
`76600e5b8af36d4f8e5cb9c2dda016f06bfce02095981e6ac091c34c362b35d6`.
Las otras cuatro huellas constan en la sección R2 anterior.

La hora `startTime` de Twilio quedó 21,2–22,1 s después de la
recepción local de `in-progress` en los cinco casos. La lectura
del proveedor confirma identidad, estado terminal y duración.
La secuencia de transferencias se verificó con las marcas del CRM
y de recepción de callbacks. El desfase impide usar esas fuentes
como una única línea de tiempo de precisión sin reconciliar sus relojes.

En este corte no hubo transferencias asistidas, consultas privadas,
cancelaciones, rechazos ni llamadas sin consentimiento. Quedan
pendientes una asistida con finalización comprobada antes de admitir
la consulta, captura reanudada al volver a la conversación comercial,
cancelación y rechazo con reanudación según corresponda, y una
llamada sin consentimiento que termine sin segmentos en Twenty ni
en Twilio. Una prueba asistida deberá contrastar evento terminal,
inicio y fin de consulta y reanudación, además de escuchar cada
segmento para confirmar la ausencia de una frase privada de control.
Los estados persistidos no acreditan el contenido auditivo.

### Acceso y estado operativo

La sesión administrativa obtuvo el rango HTTP 206 de la quinta
grabación y sus bytes coincidieron con el archivo privado. Los
cuatro rangos iniciales y la prueba focalizada de reproducción con
el proveedor inaccesible conservan su evidencia anterior. El
operador confirmó la escucha también con el softphone Offline.
La descarga explícita devolvió 404. La ruta genérica y el acceso
sin sesión devolvieron 403.

Voice Test participó en la quinta llamada y quedó fuera de la
concesión de reproducción. Su sesión InPrivate mostró cero Leads.
La navegación al Lead directo fue bloqueada por el controlador del
navegador. Falta observar la respuesta del endpoint directo con esa
sesión. La política siguió en revisión 1 con una concesión de
reproducción y cero de descarga. Se preservaron los permisos y
Record Access.

El reproductor declara `controlsList="nodownload"`. La
denegación del endpoint de descarga cumple la política de permisos.
El menú nativo es una comprobación UX pendiente en los navegadores
del piloto. Si ofrece guardar los bytes ya recibidos al reproducir,
eso expone una opción del navegador y no constituye autorización
de Twenty para descargar. El alcance de la política debe seguir
distinguiendo ambos comportamientos.
[Control nativo de Chrome](https://googlechrome.github.io/samples/media/controlslist.html)

El entorno dedicado conservó Inbound, Outbound, Conference y
Recording activos. Las cinco salas estaban terminadas y sin
participantes activos. PostgreSQL mostró cero trabajos pendientes,
fallidos o con lease, cero llamadas activas, cero ofertas abiertas
y cero reservas. Redis dedicado respondió con AOF saludable. Nest,
Vite y el túnel respondieron HTTP 200. Se reutilizó la evidencia de
R2 para las pruebas de regresión y no se generaron nuevas llamadas.
PHYS-A0 permanece **NO-GO**. Evidencia privada en
`.cache/inconnect-voice-v4-r2-closure-20261201`.

[Tareas de UX, propuesta V5 y arranque de desarrollo](INCONNECT_PRODUCT_BACKLOG.md#voice-v5--decisión-de-alcance)

## R3 · Reproducción y captura automática

El operador reportó que las últimas pruebas manuales de V4 fueron
satisfactorias. El cierre de R2 sigue siendo la evidencia correlacionada
por escenario. Este reporte adicional no identifica nuevas llamadas o
segmentos concretos para atribuirle pruebas de consulta asistida,
cancelación, rechazo o ausencia de consentimiento.

### Reproducción y experiencia

Recents y Calls comparten controles de reproducción de Twenty y un
motor HTMLAudioElement sin interfaz nativa. La duración y la posición
provienen del archivo que se reproduce. Abrir el historial no carga
audio. La reproducción con cookies mantiene HTTP Range y la sesión
bearer mantiene la recuperación acotada a 32 MiB. Iniciar otra pista
pausa la anterior. Se vuelve a autorizar antes de reproducir o reanudar,
se liberan las URL Blob al desmontar y las rutas de reproducción y
descarga mantienen autorizaciones independientes. El audio entregado
a un usuario autorizado puede conservarse en su dispositivo.

Calls mantiene sus indicadores y presenta cada llamada en un bloque que
puede ajustarse al ancho disponible. Se distingue al iniciador o al
agente que contestó de los participantes y transferencias posteriores.
Los nombres actuales se consultan con el principal autenticado y los
permisos estándar del objeto y campo Workspace Member. Si no puede
leerse una identidad se muestra «Nombre del agente no disponible».
La autorización que acota las llamadas del Lead permanece en su consulta
original. La expiración de mensajes de transferencia aplica a resultados
terminales. Una conciliación pendiente conserva su estado visible.

### Autoridad de captura

El softphone y la ruta de comandos de Conference retiran la confirmación
manual de nuevos consentimientos. La captura automática nace en el
recuperador de Conference cuando cliente y agente están conectados,
fuera de Hold y de transiciones privadas. Sigue usando el tramo PSTN
estable. La revisión de política y los interruptores Inbound y Outbound
persisten por workspace en PostgreSQL. El modo automático requiere además
una autorización previa de piloto suministrada en la configuración
privada del proceso. El código valida workspace, revisión, número exacto,
los dos agentes autorizados, vigencia y admisión actual de Conference.
La llamada debe tener Lead vinculado. El permiso técnico de captura no
concede acceso de lectura al Lead o al audio.

El recuperador reserva un único segmento por época bajo el bloqueo de
la llamada. La evidencia y la referencia del segmento se guardan en el
JSON existente de Conference. Errores, reintentos y confirmación de
estado siguen en el flujo de R2. La interfaz sólo muestra captura activa
tras la confirmación efectiva. Un fallo de captura no cuelga la llamada.
La clausura confirmada del segmento sigue siendo obligatoria antes de
una consulta asistida. Sólo se permite reanudar cuando se confirma la
vuelta a comunicación comercial y sigue vigente la autorización aplicable.

La evidencia nueva se guarda como `pilot-preauthorized` con referencia
de autorización, fecha, revisión y fecha de aplicación. El aviso de
política almacenado es la plantilla configurada. No acredita que un
cliente escuchara el aviso en esa llamada ni representa una confirmación
manual. Los registros históricos conservan sus campos originales.

### Activación del piloto

R3 no requiere migración. La admisión automática empieza desactivada
si falta la variable privada `INCONNECT_VOICE_RECORDING_AUTO_PILOT_AUTHORIZATION`
o su contenido no coincide con las condiciones. Con esa variable ausente
la telefonía y la reproducción siguen disponibles. Las llamadas nuevas
no se graban. La desactivación administrativa impide iniciar nuevos
segmentos y las barreras de privacidad siguen vigentes para una captura
en curso.

Antes de habilitarla, INCONNECT debe confirmar la autorización previa
documentada del titular del número piloto y de ambos agentes, el aviso
y su mecanismo para el piloto, la revisión vigente y la vigencia de la
autorización. La operación solicitada será agregar al `app.env` privado
de DEV-LOCAL-R1 un JSON con las claves `reference`, `workspaceId`,
`number`, `agents`, `revision`, `authorizedAt` y `expiresAt`, y recargar
sólo Nest. La referencia es un UUID del expediente autorizado. Las fechas
son ISO 8601 con zona, y la fecha de autorización debe preceder la
conexión. Las dos identidades son UserWorkspace, cotejadas con el equipo
y la configuración dedicada. No guardar números, nombres ni consentimientos
en la documentación o los logs. Para desactivar, retirar la variable y
recargar Nest o deshabilitar la dirección correspondiente en la política
existente, bajo la autorización aplicable.

Después de la activación aprobada, llamar manualmente en ambas
direcciones con el Lead y los participantes del piloto. Confirmar que
aparezcan **Iniciando grabación** y luego **Grabación activa** sin pulsar
un control. Revisar la pista local y los controles desde Recents y Calls,
también Offline. Probar Hold, transferencia directa, y una asistida con
frases distintas para la conversación comercial y la consulta. Revisar
todos los segmentos, el cierre anterior a la consulta y la reanudación
al recuperar al cliente. Probar rechazo, cancelación, interrupción y
una llamada sin autorización previa con el modo automático desarmado.

### Aplicación y verificación en DEV-LOCAL-R1

Se aplicaron los módulos compilados de Voice y el frontend de Vite
sirve R3. Se recargó únicamente Nest. El Slow `1795791600000`,
la configuración persistente y las 53 llamadas del entorno
coincidieron antes y después del arranque. Inbound, Outbound y
Conference siguen habilitados. El recuperador de grabaciones sigue
activo. Durante la instalación inicial, la autorización privada del modo
automático estaba ausente.

El historial autorizado de la llamada transferida devolvió los roles
y tres nombres visibles conforme a los permisos del administrador.
El segmento existente respondió HTTP 206 y los bytes coincidieron
con el archivo local. La descarga explícita devolvió 404, el acceso
sin sesión devolvió 403 y el comando retirado de consentimiento
devolvió 400. Pasaron 93 pruebas focalizadas de backend, 31 de
frontend, typecheck, lint, formato y compilación de los dos paquetes.

Edge conservaba la pestaña de la sesión anterior en suspensión y el
controlador bloqueó su activación al no poder comprobar la URL. La
validación visual de R3 en ambas superficies, claro y oscuro, queda
para una pestaña recargada. Los controles y la autorización sí
quedaron cubiertos por las pruebas y la comprobación HTTP. No se
crearon llamadas ni se activó la grabación automática. Evidencia local
en `.cache/inconnect-voice-v4-r3`.

### Piloto automático activado el 1 de diciembre de 2026

El titular del celular autorizado y operador de Administrador DEV-LOCAL-R1
y Voice Test aceptó por escrito en la conversación que sus llamadas de
piloto se graben automáticamente y se almacenen de forma privada para
desarrollo, pruebas funcionales y evaluación técnica. El expediente
privado conserva un extracto, su SHA-256 y la referencia
`544c9877-14f2-48fa-8d97-abb406629763`. Se registró a las 14:39:49 CDMX.

La autorización cubre del 1 al 31 de diciembre de 2026 inclusive,
hora de Ciudad de México. La captura se habilitó al aplicar dicha
autorización. Caduca el 1 de enero de 2027 a las 00:00 CDMX.
El alcance permanece limitado a DEV-LOCAL-R1, el celular de pruebas,
las dos cuentas existentes y las llamadas con el Lead vinculado.
La política de ambas direcciones conserva su revisión 1.

Se añadió exclusivamente `INCONNECT_VOICE_RECORDING_AUTO_PILOT_AUTHORIZATION`
al `app.env` privado y se recargó Nest. Inbound, Outbound, Conference
y captura automática quedaron habilitados. Se comprobó que la autoridad
acepta el alcance vigente y rechaza un número distinto y una
autorización caducada. No se originaron llamadas durante la activación.

El recuperador arrancó sin errores relevantes, se verificaron los seis
webhooks públicos y las tres URLs de Twilio DEV coincidieron por lectura.
Los cinco MP3 históricos conservaron su SHA-256 y el inventario de llamadas
coincidió antes y después. La ruta autorizada respondió 206, la descarga
explícita quedó denegada con 404 y el comando manual retirado siguió
rechazado con 400. La evidencia operativa está en
`.cache/inconnect-voice-v4-r3-activation-20261201`. La escucha de nuevas
llamadas y la verificación física de privacidad siguen en el piloto.
En la activación, Edge mostró el historial R3 de Calls y nombres
autorizados. La pestaña suspendida impidió abrir las grabaciones desde
la herramienta. El reporte manual posterior del operador se recoge en
el checkpoint de R4. PHYS-A0 permanece **NO-GO**.

### Decisión pendiente para producción

La política productiva de aviso y consentimiento requiere aprobación
de INCONNECT. Una opción es que el canal de relación con el cliente
registre autorización verificable y revocable, ligada al titular,
versión de aviso, propósito y vigencia. La autoridad de captura podría
revalidar ese registro al conectar y al reanudar. Si se exige una
decisión por llamada habrá que aprobar una fuente verificable de esa
decisión fuera de los controles del softphone. El ejecutivo termina la
llamada si el cliente rechaza, según el procedimiento empresarial.
R3 no configura IVR, DTMF ni reconocimiento de voz. Para llamadas sin
Lead se requiere una asociación autorizada con la identidad y finalidad
comercial y una regla independiente de acceso al audio. Permanecen fuera
del piloto.

## R4 · Estado de Calls y Recents durante actualizaciones

El 1 de diciembre de 2026 el operador confirmó con capturas el
reproductor de R3 en Calls y Recents, el ajuste al ancho del softphone,
la reproducción histórica y los nombres autorizados de participantes y
transferencias. También reportó una llamada entrante con grabación
automática sin confirmación manual, ingestión y reproducción. Edge
mostró esa llamada de las 15:32 CDMX en Calls y Recents. Este reporte
manual complementa el cierre correlacionado de R2 y el expediente de
activación de R3.

El refetch al recuperar el foco cambiaba la clave de la respuesta
mostrada en Calls y Recents. La rama de carga reemplazaba el historial
ya montado, cerraba sus desplegables y disparaba la limpieza del
reproductor. La regresión se reprodujo en ambos componentes con la
respuesta del backend todavía pendiente.

R4 mantiene el historial montado durante las lecturas de la misma
página. El foco, el retorno a una pestaña visible y las revisiones de
llamada siguen disparando actualizaciones. El foco y el cambio de
visibilidad comparten la lectura en curso. Se conservan la conciliación
de llamadas de Calls y la consulta escalonada de grabaciones en
procesamiento. La identidad de llamada lógica y de segmento mantiene
las secciones y el audio existentes al actualizar o insertar filas. El
contenedor conserva su desplazamiento y el softphone conserva su
pestaña. Cambiar de Lead o sesión descarta el estado anterior. Si el
backend deniega acceso o retira un registro, el audio afectado se pausa
y libera.

El control de volumen tiene un máximo adaptable de 10 rem. El player
muestra la duración confirmada del segmento antes de abrir el archivo y
usa los metadatos del audio para navegar tras abrirlo. El indicador
activo usa un punto rojo de Twenty junto al texto traducible sólo
cuando el backend confirma la captura.

Las dos reproducciones del defecto fallaron antes de corregirlo.
Después pasaron 29 pruebas de interfaz en cuatro suites y 24 pruebas de
grabación del servidor. Pasaron typecheck de frontend, lint con tipos,
formato y build de Vite. Las pruebas de interfaz verificaron el mismo
nodo de audio, playback y pausa, progreso, velocidad, volumen, silencio,
duración provisional, inserción de llamadas, desplazamiento del
contenedor, separación de Leads y limpieza ante pérdida de acceso.
Edge mostró ambas superficies en la sesión administrativa, pero su
pestaña suspendida impidió verificar visualmente el ciclo completo de
expansión, reproducción y cambio de foco. La evidencia se conserva en
`.cache/inconnect-voice-v4-r4`.

Vite de DEV-LOCAL-R1 sirve R4 con su proceso existente. Nest y frontend
respondieron HTTP 200. Se comprobó el mismo Nest del checkpoint de R3,
los flags de Inbound, Outbound, Conference, admisión y recuperación de
grabación, la autorización vigente del piloto y el directorio privado
existente. Continúa el piloto automático con Lead vinculado hasta el
31 de diciembre de 2026 inclusive, CDMX. La política de descarga
explícita procede del checkpoint R3 y la interfaz sigue respetándola.
PHYS-A0 permanece **NO-GO**.

### Aceptación funcional del operador

El 1 de diciembre de 2026, el operador confirmó que Voice V4 R4
funcionó satisfactoriamente durante sus pruebas manuales en DEV-LOCAL-R1.
El reporte confirma la aceptación funcional general. Las pruebas técnicas
de R4 y el cierre correlacionado de R2 conservan el alcance registrado
arriba. La sesión técnica de Edge dejó el ciclo completo de cambio de foco
sin observar. La confirmación manual no aporta una nueva correlación por
llamada, tramo o grabación. PHYS-A0 permanece **NO-GO**.

Para reproducir el escenario de cambio de foco en Edge, abrir una grabación existente en
Leads → Calls → Show call details → Recordings. Reproducir unos
segundos, cambiar velocidad y volumen y alternar a otra ventana.
Al volver, comprobar que siguen abiertas las secciones y que se conserva
el audio, su progreso y sus controles. Repetir en Phone → Recents con
la grabación en pausa y el historial desplazado. No se necesita una
llamada nueva.
