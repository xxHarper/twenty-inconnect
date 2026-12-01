# Voice V3 · Conference, Hold y transferencias

Instalado y habilitado en DEV-LOCAL-R1 el 30 de noviembre de 2026. La base del piloto es
`e5b8d5bcbc440a37c02c9ec64671adb59eaad487`. El cierre documentó 41
llamadas, 14 ofertas, 74 tramos y 504 s confirmados, cero reservas
activas u obsoletas, cero ofertas abiertas y el teléfono del Lead
sintético restaurado. Inbound y Outbound quedaron habilitados de forma
persistente. Siguen las verificaciones físicas pendientes de concurrencia
telefónica real, conversación atendida desde el pool general y recepción
remota de DTMF. [Cierre de Voice V2.1](INCONNECT_VOICE_V2_1.md#cierre-del-piloto-en-dev-local-r1)

## Topología y autoridad

- **Entrante.** El webhook original valida firma, número, origen y
  distribución V2.1. Reserva y guarda el Conference en la misma
  transacción de la oferta. En el piloto el celular entra primero y
  espera con música. La recuperación de servidor origina un leg REST
  independiente al Device registrado. La aceptación en Twenty y el
  screening de la sesión vigente preceden al TwiML que lo incorpora.
  El reintento de la oferta inicial usa el mismo presupuesto, cursor,
  ámbito de CRM y pool de V2.1, acotado además al equipo V3.
- **Saliente.** El TwiML de la aplicación valida el Device, consume el
  intent y vuelve a comprobar el permiso, el registro y el destino.
  Al reclamar la reserva del piloto, el navegador entra primero y la
  recuperación de servidor origina un leg al destino exacto autorizado.
  La lógica anterior se sigue usando para llamadas fuera del piloto.
- El Conference usa un nombre derivado del ID de la llamada y etiquetas
  UUID de participante. Los callbacks validan firma, URL canónica,
  cuenta y correlación persistida. Los legs REST se vinculan por la
  ruta específica, el destino calculado en servidor y el CallSid
  único por cuenta. El cliente es el único participante que termina
  la sala al salir. Las salidas anticipadas de agentes siguen una
  transición persistida. La grabación se configura como deshabilitada
  en TwiML y Calls. [Conference](https://www.twilio.com/docs/voice/conference) ·
  [TwiML Conference](https://www.twilio.com/docs/voice/twiml/conference) ·
  [Twilio Call resource](https://www.twilio.com/docs/voice/api/call-resource)
- Hold usa `hold` y `holdUrl` del participante PSTN y comprueba la
  respuesta del recurso exacto de Twilio. La reserva original continúa.
  En una consulta, el cliente permanece en Hold con su música y la
  recuperación controla cuándo puede volver a escuchar la sala. Al
  completar, confirma al receptor, pone al agente original en Hold,
  recupera al cliente y retira al agente original. La reserva del
  original se libera al confirmar su salida. Al cancelar, verifica la
  retirada del receptor antes de recuperar al cliente. Si el cliente
  cuelga, termina la sala y concilia los legs antes de finalizar.
  [Twilio Conference Participants](https://www.twilio.com/docs/voice/api/conference-participant-resource)
- Se conserva la exclusión V2.1. Un índice en PostgreSQL reserva al receptor
  en la misma transacción que el intento y el trigger coordina esa reserva
  con el índice de llamadas activas. La preferencia manual permanece
  independiente. Sólo cuentan identidades Voice autorizadas, con
  membresía activa Executive o Coordinator en el Commercial Team
  configurado. La reserva y el screening usan lecturas vigentes.
- La conciliación durable de la API procesa operaciones pendientes aunque
  se cierren las pestañas. Un envío a Calls REST que quedó sin confirmación
  se marca antes de emitir y carece de reenvío automático. Los callbacks y
  los recursos exactos del proveedor confirman los legs conocidos. Si se
  perdió el SID del leg REST y nunca quedó admitido, el flujo cierra su
  autorización de entrada tras el presupuesto de señalización y recupera
  el cliente. Un webhook de respuesta tardía termina el leg sin incorporarlo.
  Una lectura de proveedor fallida de un leg conocido conserva la reserva
  pendiente de evidencia. La supervisión de fallos y el diagnóstico de
  proveedores se limitan al piloto.
- Cada llamada lógica conserva el ID y registra ConferenceSid, CallSid,
  agentes, ofertas y transferencias en orden. Los intervalos de conversación,
  Hold y consulta son disjuntos. Calls contabiliza una vez el tiempo
  conectado observado, incluidos Hold y consulta. El detalle por agente
  mide su tiempo de conversación con el cliente y mantiene timestamps de
  participación para métricas posteriores. Los tiempos de V3 se basan en
  confirmaciones observadas por el backend. Los registros anteriores
  conservan su interpretación.
- Calls exige permiso y Record Access vigente del Lead. Recents presenta
  una fila por llamada lógica para su agente inicial o un receptor que
  llegó a incorporarse, bajo las reglas existentes de acceso al Lead,
  teléfono visible e historial sin vínculo. Los intentos sin incorporación
  de transferencia figuran en el detalle de Calls. La transferencia jamás
  modifica Owner. La oferta muestra el número y entrega el nombre e ID
  del Lead sólo si pasan la consulta CRM acotada con la autoridad del receptor.
  Los cambios de propietario, acceso o teléfono se aplican al leer CRM.

## Preparación de DEV-LOCAL-R1

Usar las identidades verificadas del Administrador original y Voice Test,
su Commercial Team **Voice V2.1 — DEV**, el número contratado **+525588972140**
y el único origen y destino autorizado **+525514552571**. Conservar app,
cuenta, credenciales y modo persistente de V2.1. Completar privadamente
el siguiente bloque en el entorno dedicado tras autorizar el cambio.

```dotenv
INCONNECT_VOICE_ENABLE_V3=false
INCONNECT_VOICE_V3_ENABLE_RECOVERY=false
INCONNECT_VOICE_V3_ENABLE_HOLD=false
INCONNECT_VOICE_V3_ENABLE_TRANSFER=false
INCONNECT_VOICE_V3_TEAM_ID=<UUID del Commercial Team existente>
INCONNECT_VOICE_V3_USER_WORKSPACE_IDS=<UUID UserWorkspace Administrador>,<UUID UserWorkspace Voice Test>
INCONNECT_VOICE_V3_HOLD_URL=<URL HTTPS aprobada de música de espera>
```

- **PostgreSQL y build.** El Slow exacto `1795784400000` agrega las
  columnas, el índice de reserva y el trigger. El instalador dedicado
  `dist/database/scripts/inconnect-voice-v3/install.js` ofrece `--plan`,
  `--inspect` y `--install 1795784400000`. Antes de instalar, respaldar
  el build y los flags persistentes de V2.1. En la ventana autorizada,
  drenar llamadas, persistir los flags de Voice en falso y detener la
  API dedicada. El instalador verifica el clúster dedicado, los
  cursores previos, la ausencia de clientes, llamadas y ofertas abiertas,
  el respaldo y las huellas de historial, grants y tracking. La
  transacción aplica el DDL y los dos registros del Slow. Si hay
  historial V3, el down rechaza una reversión de esquema. Mantener el
  esquema en una desactivación de admisión.
- **Redis.** Supone la ACL dedicada de V2.1 para intents, preferencias
  y leases. V3 reutiliza `GET` en los prefijos de sesión y preferencia
  existentes. Los Device existentes siguen usando `SET`, `DEL` y
  `EVAL` en los mismos prefijos. No se agrega una clave ni un comando
  Redis para Conference. [Instalación de V2](INCONNECT_VOICE_V2_DEV_LOCAL_INSTALL.md)
- **Nginx.** Agregar [el bloque exacto del callback](INCONNECT_VOICE_V3_NGINX.conf)
  al server dedicado de 34080, con destino Nest 33000. Conservar los
  cuatro webhooks y el 404 general. El único webhook adicional público
  es `POST /auth/inconnect-voice/conference-hook`, con query canónico.
  El CRM usa sus rutas autenticadas por la conexión habitual, sin
  exponerlas en el túnel. Validar método, query y rechazo sin firma antes
  de probar. Mantener el mismo hostname HTTPS para la URL entrante y
  los callbacks derivados.
- **Twilio.** Conservar la TwiML App Voice DEV y las tres URLs de V2.1
  si su hostname sigue vigente. La aplicación emite las URLs nuevas
  en TwiML y Calls REST para cada leg. Confirmar permisos de la clave
  DEV para crear, leer y finalizar Calls, consultar y finalizar
  Conferences y listar, leer y actualizar sus participantes.
  Conservar el Auth Token de la cuenta para las firmas. Aprobar un
  recurso de música servido por HTTPS con respuesta compatible con
  `holdUrl`; comprobar que se reproduce mientras dura la espera.
  Evitar registrar parámetros de identidad y secretos en el túnel o logs.
  Conference añade un cargo por participante/minuto al de Voice, desde
  USD 0.0018 según la tarifa publicada para México. Una consulta puede
  acumular tres participantes. Confirmar las tarifas de la cuenta antes
  del piloto. [Precios Voice México](https://www.twilio.com/en-us/voice/pricing/mx)
- **Activación y desactivación.** Restaurar primero los flags persistentes
  de Inbound y Outbound. Habilitar recuperación sólo en la API dedicada
  con autorización. Después habilitar admisión, Hold y Transfer para
  ambos integrantes del piloto. Si se detiene la admisión, conservar
  recuperación, credenciales, lista y callback hasta que las conferencias
  activas concluyan. La API admite recuperación sin crear llamadas nuevas
  de tipo Conference cuando admisión está desactivada.

## R1 · despacho de la oferta entrante

La llamada investigada del 30 de noviembre llegó a Twilio y el cliente
entró a la sala. El webhook devolvió TwiML válido y el administrador
quedó reservado. El estado persistido del agente seguía en `pending`,
sin marca de despacho ni CallSid de navegador. La sala
`CF…1f6e89` terminó cuando salió su último participante. La llamada lógica
quedó cancelada y la oferta cerró como fallida, sin duración atendida.
Los 57 s del tramo PSTN corresponden al tiempo conectado al proveedor,
incluida la espera, y no se sumaron al tiempo de conversación.

El proceso de despacho consultaba la elegibilidad con una transacción
que ya tenía `FOR SHARE` sobre las filas del agente. La autoridad de
membresía intentaba `FOR UPDATE` sobre las mismas filas usando otra
conexión. Los logs registraron el timeout de esa consulta antes de
`Calls.create`. El flujo V2.1 entrega el `<Dial><Client>` desde el
webhook inicial y no pasa por este despacho.

R1 conserva el manager de la transacción de Conference durante la
validación de membresía, en despacho, screening y transferencias.
La autoridad sólo admite un manager del Core activo. La lectura de
CRM de la oferta de transferencia reautoriza el alcance tras liberar
los locks de la decisión. El softphone exige el evento `incoming` del
Device y una oferta cuyo ID coincida antes de mostrar Accept y Decline.
El estado de disponibilidad Ringing puede observarse antes de esa
invitación.

Pasaron 61 pruebas focalizadas de servidor y 26 de frontend, typecheck
de ambos paquetes, lint y formato. En PostgreSQL dedicado se reprodujo
la espera de la conexión separada con `55P03` y se verificó que la
validación pasa en la misma transacción. Ambas transacciones revirtieron
sin escribir datos. Nest se recompiló y reinició con los seis flags
Voice en `true`. Vite sirvió la comprobación de correlación de R1.
La evidencia privada está en `voice-v3-r1.AmtPVg3U` bajo el runtime.
La prueba posterior desde los dos navegadores y el celular autorizado
consta en el cierre funcional y operativo.

## Cierre funcional y operativo de R1 en DEV-LOCAL-R1

El 30 de noviembre de 2026 el operador confirmó ofertas recibidas y
aceptadas en navegador, audio bidireccional en llamadas entrantes y
salientes, Hold con música, transferencia directa, consulta asistida
privada, finalización y cancelación de la consulta, rechazo directo y
transferencia de una llamada saliente. Usó los dos agentes del piloto
y el celular autorizado. El audio y los pasos en navegador proceden
de su validación manual.

La lectura de PostgreSQL dedicado 55432 tomó como inicio el despliegue
de R1 a las 11:08:32, hora de Ciudad de México. Se cotejaron los
recursos correspondientes en Twilio mediante GET autenticado.

| Inicio local | Dirección | Segundos en Calls | Transferencias persistidas |
| --- | --- | ---: | --- |
| 11:36:06 | Entrante | 227 | Tres directas completadas, con traspaso en ambos sentidos |
| 11:48:56 | Entrante | 109 | Dos asistidas completadas, con consulta y traspaso en ambos sentidos |
| 11:54:51 | Saliente | 61 | Una asistida rechazada y una asistida completada |

- Las tres llamadas terminaron como `finished/answered`, cada una con un
  único ID lógico y una conferencia. Los 13 tramos corresponden al cliente
  y a los dos agentes, incluidas las reincorporaciones. Twilio devolvió
  tres conferencias `completed`, tres listas de participantes activos
  vacías y 13 Calls terminales, 12 `completed` y uno `busy`, con 0 s
  para el rechazo antes de incorporarse. Las tres salas devolvieron
  cero grabaciones. Las dos ofertas de distribución entrante terminaron
  como `answered`. Su duración corresponde a la atención inicial
  hasta la salida del primer agente.
- Los 397 s coinciden con la suma truncada por llamada de los intervalos
  cerrados y disjuntos de conversación, Hold y consulta. La conversación
  atribuida a cada agente excluye Hold y consulta. Twilio mide el tiempo
  de conexión de cada tramo por separado.
- Los tres registros apuntan al mismo Lead autorizado del piloto. La
  política administrada en PostgreSQL concede lectura estándar a ambos
  agentes y aplica `allRecords` al administrador, propietario del Lead,
  y `ownRecords` a Voice Test. Pertenecer al mismo equipo no concede
  acceso al Lead bajo esa política. La omisión del nombre en la oferta de
  Voice Test es coherente con la redacción por Record Access.
- El corte dejó 46 llamadas, 18 ofertas, 89 tramos y 901 s acumulados.
  Los 43 registros previos a desplegar R1 siguen contando 504 s. Cero
  llamadas activas, ofertas abiertas, reservas de transferencia,
  conciliaciones programadas, transferencias abiertas o comandos Hold
  pendientes en la muestra. En Redis dedicado ambos agentes conservaban
  la preferencia Available y la sesión de recepción había expirado o se
  había cerrado al consultar. Su estado efectivo en ese momento era
  Offline, sin bloqueo en Ringing ni Busy.
- Nest y el túnel dedicado respondieron 200. Inbound, Outbound, Conference,
  recuperación, Hold y Transfer seguían activos en disco y en el proceso.
  El log del Nest que sirvió R1 no registró recurrencias del bloqueo
  transaccional ni errores o advertencias de Voice. Las 87 pruebas
  focalizadas corresponden a la validación previa de R1.

La cancelación asistida y el rechazo **directo** quedan acreditados por
el reporte manual. En las tres llamadas correlacionadas no figuró un
resultado `canceled` ni una transferencia directa `declined`. El
rechazo observado en Twilio corresponde a la asistida registrada. La
evidencia disponible no permite explicar la diferencia ni acreditar esas
dos variantes en el historial. Sus intentos siguen pendientes de
correlación operativa, con las tres llamadas y todos sus recursos cerrados.

**Experiencia de usuario pendiente.** Completar traducciones al español y
definir cuándo retirar `Transfer completed`, que permanece mientras el
softphone conserva el último resultado. Revisar `Pending confirmation`:
el softphone puede mostrarlo al desconectarse mientras espera el estado
terminal y Calls lo muestra cuando aún falta resultado o duración. Las
tres llamadas tenían resultado, duración y cierre de Conference conciliados
en el corte. Falta la traza de la interfaz en el momento del mensaje para
determinar si fue transitorio o persistió con el backend ya finalizado.
Conservar la redacción CRM por permisos.

**Veredicto.** R1 validado funcionalmente por el operador y cerrado de
forma operativa en DEV-LOCAL-R1 para las tres llamadas observadas. Quedan
la correlación de las dos variantes reportadas, los puntos de UX,
concurrencia telefónica real, recuperación bajo pérdida de callbacks y
DTMF remoto en Conference. El alcance corresponde al entorno de
desarrollo. PHYS-A0 sigue NO-GO y no hay despliegue productivo.

## Prueba manual de dos agentes

1. Abrir el CRM con el Administrador original en un navegador y Voice Test
   en el otro. En Phone seleccionar Available y comprobar que el backend
   confirme ambas sesiones. Usar el celular autorizado. Ejecutar
   directamente, sin observadores ni READY y sin llamadas automáticas.
2. Llamar desde el celular al número Twilio y aceptar en Twenty. Probar
   Mute y después Hold. Confirmar música en el celular y reserva Busy
   del agente. Pulsar Resume, esperar confirmación y hablar en ambos
   sentidos. Repetir iniciando la llamada desde Twenty al mismo celular.
3. Con A al habla, seleccionar transferencia directa a B. Confirmar
   Hold durante el timbrado, aceptar en B y comprobar que A salga,
   vuelva a su preferencia efectiva y que B continúe con el cliente.
   Transferir de vuelta para comprobar otra transición de la misma
   llamada. Repetir en la dirección telefónica opuesta.
4. Hacer una consulta asistida. Mientras A y B hablan, verificar desde
   el celular que se oye sólo música y que los agentes no oyen al
   cliente. Cancelar y verificar que sólo A queda con el cliente.
   Repetir y completar desde A. Probar rechazo, timeout, salida de B
   y colgado del celular durante Hold. Verificar el resultado y la
   disponibilidad en los dos navegadores después de cada paso.
5. Revisar Calls con un lector autorizado y Recents de cada participante.
   Verificar que una transferencia genere sólo una fila lógica, que
   los intervalos y tramos concuerden y que el Lead fuera de alcance
   no se muestre al receptor. Verificar que el teléfono y el Owner
   del Lead siguen iguales y que no quedan ofertas ni reservas abiertas.

## Instalación física y habilitación del 30 de noviembre de 2026

- Se verificó el clúster dedicado en `127.0.0.1:55432` y se confirmó
  cero llamadas y ofertas activas en PostgreSQL y cero llamadas y
  Conference activos en Twilio DEV. Se respaldaron en privado el
  build V2.1, `app.env` y Nginx y se verificaron sus hashes.
- El primer intento del Slow se revirtió por un nombre incorrecto del
  constraint de topología de legs. Tras verificar `ready`, se
  corrigió el nombre en el comando V3 y se ejecutó exclusivamente
  `1795784400000`. El respaldo PostgreSQL
  `voice-v3-backup.vWfK1j` pasó la validación del archivo y su SHA-256.
  Los cursores de instancia y workspace apuntan a
  `2.32.0_AddInconnectVoiceConferenceSlowInstanceCommand_1795784400000`
  con `completed`, intento 1 y versión ejecutora 2.32.0.
- PostgreSQL confirmó seis constraints, seis índices válidos y el
  trigger habilitado. Las pruebas en transacciones revertidas
  comprobaron el alcance por participante y workspace, la reserva
  atómica y exclusión entre conexiones, la cancelación de consulta,
  la transferencia directa, los callbacks firmados y el cierre al
  salir el cliente. Las huellas de llamadas, tramos y ofertas
  coincidieron después del rollback. Al activar se conservaron
  41 llamadas, 14 ofertas, 74 tramos y 504 s, con cero reservas
  activas u obsoletas, ofertas abiertas, reservas de transferencia
  y filas de Conference.
- Nginx dedicado se respaldó, validó con `nginx -t` y recargó.
  El quinto webhook es `POST /auth/inconnect-voice/conference-hook`.
  Sus variantes canónicas `room`, `root`, `join` y `progress`
  devolvieron 403 sin firma y 405 para GET en Nginx y por el túnel.
  Las rutas privadas y el query no autorizado devolvieron 404.
  Los cuatro webhooks anteriores conservaron sus comprobaciones.
  Se mantuvo `reveal-bear-resist-mathematics.trycloudflare.com`,
  con las tres URLs de Twilio DEV ya sincronizadas.
- La clave REST existente pudo listar Calls y Conferences y consultar
  por SID un tramo DEV completado. La prueba física de incorporación,
  listado de participantes de una sala
  activa, Hold, Resume y retirada queda para las llamadas manuales.
  La música de espera usa el [TwiML clásico oficial de Twilio](https://s3.amazonaws.com/com.twilio.sounds.music/index.xml)
  por HTTPS. Se validó el documento con cinco pistas y una respuesta
  MP3. En el piloto se comprobará que el celular oye música y que
  la consulta de los agentes queda aislada.
- Los dos integrantes autorizados siguen como Executive en
  **Voice V2.1 — DEV**. Se configuró la habilitación funcional de
  Voice por el equipo y la lista cerrada de los dos UserWorkspace.
  Los permisos de CRM y los grants existentes conservaron sus
  huellas. Redis validó con `ACL DRYRUN` los comandos existentes,
  sin ampliar su ACL.
- Inbound, Outbound, Conference, recuperación, Hold y Transfer
  quedaron persistentes y efectivos en Nest con migraciones y cron
  deshabilitados. Para volver a la admisión V2.1, drenar las salas y
  deshabilitar `INCONNECT_VOICE_ENABLE_V3` conservando Inbound y
  Outbound y el esquema. Mantener recuperación hasta comprobar
  que no queden salas pendientes. La evidencia privada de
  instalación está en `voice-v3-install-20261130.LvN3FwIH` bajo
  el runtime dedicado.

La ejecución posterior del piloto se documenta en el cierre de R1.
Una prueba de concurrencia telefónica real con otro origen o destino
requiere autorización separada.

PHYS-A0 permanece NO-GO. Phone en ambos temas, convergencia entre
procesos y la conciliación Twilio con pérdida de callbacks quedan
pendientes. La marcación DTMF de
V2.1 se conserva. Voice V3 Conference mantiene el keypad deshabilitado
durante medios de Conference hasta verificar entrega remota. Un resultado
incierto sobre un leg conocido conserva un caso pendiente de conciliación
y puede necesitar comprobación operativa.

## Voice V4 · Call Recording

El diseño implementado en fuente y el alcance vigente están en
[Voice V4 · Grabación y almacenamiento privado](INCONNECT_VOICE_V4.md).
Exigen almacenamiento definitivo en infraestructura de INCONNECT y
reproducción local. La propuesta histórica de abajo conserva la decisión
previa al nuevo requisito empresarial.

El siguiente alcance de grabación figuraba como Voice V3.1. Supervisión
y métricas de agentes siguen como alcance separado en el backlog.
V3 mantiene la grabación deshabilitada y ya vincula llamada lógica,
Conference, tramos e intervalos. Propuesta para iniciar el siguiente
alcance tras aprobar aviso, consentimiento, finalidad, retención y costos:

1. Agregar una política configurable y deshabilitada por defecto para
   grabación entrante y saliente. Asociar cada grabación a la llamada
   lógica a través de la sala, incluso tras una transferencia. Definir
   si Hold se conserva o se omite y tratar la consulta privada como
   excluida por defecto.
2. Validar en piloto la pausa de grabación antes de admitir al receptor
   a una consulta. Ante resultado incierto, mantener bloqueada la
   admisión hasta confirmar la pausa. Reanudar al cerrar el tramo
   privado. Twilio ofrece `skip` y `silence` al pausar. Consultar
   [Recording API](https://www.twilio.com/docs/voice/api/recording).
3. Añadir un callback exacto con firma Twilio y reconciliación idempotente
   por cuenta, `ConferenceSid` y `RecordingSid`. Persistir disponibilidad,
   duración, condiciones de consentimiento y vencimiento. Correlacionar
   estados en progreso, completo o ausente con la llamada.
   [Callback de grabación](https://www.twilio.com/docs/voice/twiml/conference#recordingstatuscallback)
4. Reproducir y descargar desde Twenty con autorización vigente de
   Voice, permisos estándar y Record Access. Evaluar primero lectura
   autenticada desde backend sobre Twilio. Comparar con una copia privada
   en el almacenamiento local o S3 de Twenty, que ya dispone de lectura
   por flujo y borrado, considerando cifrado, auditoría, retención,
   eliminación en ambas ubicaciones y costos de grabación,
   almacenamiento y transferencia.

## Validación de fuente

La sesión del 27 de noviembre registró 142 pruebas focalizadas de servidor
y 45 de frontend. La revisión de cierre quedó interrumpida antes de volver
a comprobar la corrección del test de recuperación. WSL eliminó los logs
temporales al apagar el equipo y el resultado de frontend se conserva en
el registro anterior de la conversación.

El 30 de noviembre pasaron las **22 pruebas focalizadas de Conference**
sobre la fuente recuperada, incluido el caso en que Twilio todavía no
confirma la incorporación del receptor. También pasaron `tsgo` de servidor,
Oxlint con tipos en los cuatro archivos ajustados, Oxfmt en los 33 archivos
TypeScript del alcance y `git diff --check`. Los logs, JSON, hashes y estados
de salida se conservan en
`.cache/inconnect-voice-v3-validation-20261130.rJbwn4g5/`.

Las pruebas de fuente usaron dobles de Twilio y PostgreSQL. La
instalación y las pruebas transaccionales posteriores constan arriba.
El cierre de R1 incorpora la prueba manual de audio del operador.
La concurrencia telefónica real sigue pendiente.

## Inventario de fuente

[Lista exacta de archivos de Voice V3 y R1](INCONNECT_VOICE_V3_FILES.txt).

- Servidor en `packages/twenty-server/src/modules/inconnect-voice`.
  Los archivos `inconnect-voice-conference*` contienen configuración,
  proveedor, workflows, persistencia, callbacks, autorización y pruebas.
  Los servicios Voice existentes integran admisión, disponibilidad,
  distribución, Calls y Recents.
- Instalación en `src/database/scripts/inconnect-voice-v3`, el runtime
  de instalación compartido, el registro de comandos y el Slow
  `1795784400000`.
- Frontend en `packages/twenty-front/src/modules/inconnect-voice`.
  Controles, seguimiento del SDK y de Conference, clientes REST,
  historial y Recents. Textos de interfaz en Lingui.
- Este procedimiento, el snippet Nginx, estado canónico y backlog.
