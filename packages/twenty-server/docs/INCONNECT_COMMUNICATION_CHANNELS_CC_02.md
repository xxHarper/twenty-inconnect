# CC-02 · Multi-line Voice

CC-02 y R1 quedaron instalados y aceptados funcionalmente por el operador
el **9 de diciembre de 2026** en **DEV-LOCAL-R1**. El operador aceptó CC-01 e
informó que creó **Canal Digital**, activo, con la descripción **Equipo
comercial de TPVs en digital**, el equipo **Voice V2.1 — DEV** y acceso
individual para **Admin DEV-LOCAL-R1** y **Voice Test**. CC-02 incorpora la
administración de líneas debajo de cada canal y conserva sus asignaciones.

[CC-01](INCONNECT_COMMUNICATION_CHANNELS_CC_01.md) ·
[Voice V2.1](INCONNECT_VOICE_V2_1.md) · [Voice V3](INCONNECT_VOICE_V3.md) ·
[Voice V4](INCONNECT_VOICE_V4.md) · [Operaciones](INCONNECT_OPERATIONS_AND_UPGRADES.md)

## Instalación del 9 de diciembre de 2026

El operador aceptó la fuente y autorizó el Fast exclusivo en el PostgreSQL
18.7 dedicado de DEV-LOCAL-R1. Antes del cambio se creó un respaldo lógico
en el directorio privado del entorno. El catálogo del archivo contiene los
datos de CC-01, Voice y
tracking. Se verificaron la identidad del clúster, la huella SHA-256 y la
lectura completa del archivo con `pg_restore` sin restaurar sobre una base.

A las **11:00:22 CDMX** se confirmó el Fast `1796839200000`. El cambio,
los grants y el tracking quedaron en la misma transacción. Una segunda
conexión de solo lectura comprobó dos filas `completed` en intento 1
(instancia y workspace), 18 restricciones de clave o CHECK y 7 índices.
Las huellas de llamadas, legs, grabaciones, política de grabación, las
tres relaciones de CC-01 y el tracking previo coincidieron antes y
después. Las cuatro columnas nuevas tenían valor nulo en todas las
llamadas históricas.

Los grants ejecutados fueron exactamente:

```sql
GRANT SELECT, INSERT ON TABLE core."inconnectVoiceConnection"
  TO "twenty_inconnect_dev_local_r1_app";
GRANT SELECT, INSERT, UPDATE ON TABLE core."inconnectVoiceLine"
  TO "twenty_inconnect_dev_local_r1_app";
```

Los permisos de tabla existentes de `inconnectVoiceCall` cubren la
lectura e inserción de las columnas nuevas. Las dos tablas nuevas
quedaron sin grant option. A las **11:02:13 CDMX** se instaló el build
focal de Nest (62 artefactos y mapas en total), se regeneró la caché de
Vite y ambos respondieron por sus puertos dedicados. Se conservaron
los artefactos anteriores y los procesos de datos. Nest confirmó
disponibilidad del recuperador de grabaciones.

### Línea de Canal Digital e ingress

Se guardó **Línea principal Digital** con la conexión `legacy` y el
número Twilio existente del piloto. Quedó **inactiva**, con capacidades
entrante y saliente configuradas y ambas preparaciones operativas
pendientes. Canal Digital conserva su descripción, estado activo,
equipo **Voice V2.1 — DEV** y ambos accesos individuales. El modo inicial de la instalación fue **legacy**. En la sesión autenticada de
comprobación, Voice devolvió estado `ready` para su configuración
legacy y la recepción reportó preferencia `available`, estado
efectivo `offline` y Device sin registro.

Las lecturas GET de Twilio confirmaron titularidad, capacidad Voice,
método POST y coincidencia de las tres URLs con la configuración local.
El Quick Tunnel dedicado estaba detenido y el hostname publicado
devolvió `EAI_NONAME`. El ingress público no pasó la comprobación y
el modo multicanal quedó pendiente. No se publicó una atestación de
readiness ni se editaron las referencias de secretos.

La recuperación del túnel DEV se autorizó por separado. Un cambio de
hostname requiere sincronizar estos campos:

| Recurso existente | Campo | Destino en el nuevo origen |
| --- | --- | --- |
| TwiML App **Twenty INCONNECT Voice DEV** | `VoiceUrl` | `/auth/inconnect-voice/twiml` |
| Número Voice del piloto | `VoiceUrl` | `/auth/inconnect-voice/inbound` |
| Número Voice del piloto | `StatusCallback` | `/auth/inconnect-voice/inbound-progress` |

Conservar POST y alinear localmente `INCONNECT_VOICE_URL` e
`INCONNECT_VOICE_INBOUND_URL`. Revalidar las firmas, el ingress y los
recursos por GET, registrar la atestación y activar la línea y el
modelo multicanal durante una ventana sin llamadas, ofertas o reservas.
El procedimiento de reversión permanece documentado abajo.

### Comprobaciones funcionales de instalación

Edge autenticado mostró el canal, la línea inactiva y el estado de
preparación pendiente en Settings. Chrome autenticado completó seis
comprobaciones focales. Consultó la administración, las capacidades,
el estado y las asignaciones reales de Canal Digital. Abrió el marcador
en modo legacy y mostró el historial existente en Recents. Con mocks
locales comprobó la selección explícita entre dos líneas, el registro
y heartbeat del Device por conexión, la selección automática en el
recorrido contextual desde Lead y el bloqueo del marcador sin una
línea elegible. Las llamadas y mutaciones reales de Voice quedaron
bloqueadas durante esa prueba. Los contextos sintéticos se cerraron
sin insertar muestras en PostgreSQL ni crear leases reales.

La lectura de cierre confirmó una sola línea y una sola conexión
persistidas, cero llamadas, ofertas y reservas activas y las mismas
huellas de las ocho relaciones protegidas. La evidencia del respaldo,
la migración, la instalación y el navegador se conserva en el registro
privado de DEV-LOCAL-R1.

## Activación multicanal del 9 de diciembre de 2026

Se recuperó el Quick Tunnel dedicado. Con el nuevo hostname HTTPS se
sincronizaron exclusivamente la Voice URL de la TwiML App existente y la
Voice URL y el Status Callback del número del piloto. La
lectura GET posterior confirmó las tres rutas y sus métodos POST.
La configuración privada de Nest coincide con el proveedor. Se comprobó
el ingress con seis webhooks sin firma rechazados, tres rutas privadas
inaccesibles y trece URLs canónicas verificadas con firmas sintéticas.
Los secretos y las referencias de cuenta, aplicación y número se
conservaron.

A las **11:32:16 CDMX** quedó efectivo el modo `channels` en
DEV-LOCAL-R1. **Línea principal Digital** quedó **Active**, **Inbound
ready** y **Outbound ready**. Conserva el perfil de la conexión existente
y la atribución a **Canal Digital**. Se registró la verificación operativa
de ambos sentidos en el perfil privado. Sólo Nest se reinició. Vite,
Nginx, PostgreSQL y Redis conservaron sus procesos. Nest confirmó
disponibilidad del recuperador de grabaciones.

Settings autenticado mostró la línea activa y lista en ambas direcciones.
El marcador global y la consulta desde un Lead autorizado devolvieron
la misma línea única. La recepción devolvió una conexión elegible y la
ruta legacy de recepción denegó el acceso. Chrome registró un Device
real en esa conexión con preferencia **Unavailable**, sin ofertas ni
llamadas, y liberó la sesión temporal. El operador puede elegir
**Available** desde Phone para su prueba personal.

La lectura de cierre confirmó una línea y una conexión persistidas,
cero llamadas, ofertas y reservas activas, y las mismas huellas de las
ocho relaciones protegidas. El operador realizó las llamadas de
aceptación descritas abajo. PHYS-A0 continúa en **NO-GO**.
La evidencia de la activación se conserva en el registro privado.

### Guía de prueba real del operador

1. Abrir **Settings → Communication Channels → Canal Digital → Voice lines**.
   Confirmar **Línea principal Digital**, **Active**, **Inbound ready**
   y **Outbound ready**.
2. Abrir **Phone**, elegir **Available** para la conexión de Voice y
   confirmar **Connected**. Comprobar que el marcador y **Call** desde
   un Lead autorizado seleccionan **Línea principal Digital**.
3. Hacer una llamada saliente al destino autorizado del piloto y una
   entrante al número DEV desde el origen autorizado. Confirmar que la
   oferta llega al agente elegible y que **Recents** y **Calls** muestran
   una llamada lógica por recorrido. Comprobar la grabación si la
   política y la autorización V4 vigentes la admiten.

## CC-02 R1 · entrega de llamadas entrantes

El operador confirmó la salida real del **9 de diciembre a las 13:19 CDMX**
desde un Lead del piloto. Hubo respuesta, grabación e historial correctos.
Con la llamada histórica de 12 s y los 8 s nuevos, Toques mostró dos
salidas, 20 s confirmados, una llamada de al menos 10 s y otra inferior.

| Intento (CDMX) | Resultado de la oferta |
| --- | --- |
| 13:23:20 | La oferta falló a las 13:23:24 sin leg de agente. |
| 13:24:46 | La oferta falló a las 13:24:47 sin leg de agente. |

Los dos intentos resolvieron Canal Digital, Línea principal Digital,
la conexión del piloto y el propietario del Lead asociado.
Twilio registró HTTP 200 para inbound, Conference y progreso.
El cliente entró a la sala con música. El agente quedó en
`dispatch=pending`, sin hora de despacho, Call SID, decisión ni
entrada a Conference. El Ringing correspondía a la reserva y el
navegador nunca recibió la invitación. La recuperación cerró ambas
salas por API. Los 17 s y 14 s del cliente incluyen la espera y no
se registraron como conversación. Ambos intentos quedaron Failed,
sin ofertas ni reservas pendientes.

CC-02 comprobaba la sesión en la transacción de Conference, y
preparaba la consulta exacta del Lead antes de aplicarle ese mismo
QueryRunner. La preparación de permisos y alcance volvía a intentar
`FOR UPDATE` de la membresía por otra conexión. El timeout se convertía
en denegación del despacho. Para ambos intentos se reprodujo `55P03`
en la otra conexión y se obtuvo una fila válida al repetir la lectura
en la transacción que ya tenía el lock. Ambas pruebas se revirtieron.

R1 conserva el mismo manager y QueryRunner para revalidar membresía,
permisos, Record Access y la consulta del Lead. Una oferta autorizada
muestra canal y línea. El softphone vincula la invitación con el
Device y la sesión que la recibieron e ignora duplicados del mismo
objeto de llamada. Mantiene los controles de Conference existentes.

Pasaron 81 pruebas de servidor y 33 de frontend con mocks. Se
instalaron seis módulos de Nest con sus mapas a las **13:39:56 CDMX**.
Pasaron los tipos del servidor y el lint y formato de los 13 archivos
TypeScript de R1. La comprobación independiente con mocks en Chrome
quedó sin validar porque el CRM dejó de responder en Settings.

A las **13:53:45 CDMX** se comprobó el ingress de reemplazo, Nest en
modo `channels` y el recuperador de grabaciones. La lectura posterior
de Twilio confirmó las tres URLs autorizadas con `POST`. Tras esa
lectura, WSL volvió a fallar con `Wsl/Service/E_UNEXPECTED`, el CRM dejó
de responder y el ingreso devolvió HTTP 530. Un nuevo intento de
reemplazo se detuvo en el sondeo HTTPS de `inbound-progress` antes de
modificar Twilio. La evidencia se conserva en el registro privado.

### Incidente de ingreso de las 15:38 CDMX

El intento del operador del 9 de diciembre a las **15:38:16 CDMX**
quedó `busy`, en 0 s y sin legs secundarios. Request Inspector registró
`POST /inbound` con HTTP 502 y el error **11200**. Su cuerpo indicó
`Unknown host` para el hostname anterior. El `POST /inbound-progress`
también quedó en HTTP 502, con el aviso **15003**. Los 502 corresponden al
fallo de resolución registrado por Twilio. Nest estaba disponible en
local y su bitácora no contiene el Call SID ni una excepción asociada.

El nuevo arranque local se había detenido al comprobar Nginx. El
archivo PID del proxy dedicado apuntaba a un PID reutilizado por
PostgreSQL. Se archivó el archivo obsoleto bajo los locks del entorno,
tras verificar la identidad del proceso, la ausencia del proxy y
`nginx -t`. Se recuperaron Nginx y el Quick Tunnel sin señalizar ese
proceso de PostgreSQL.

A las **15:44:18 CDMX** se completó la lectura posterior de las tres
URLs Voice autorizadas con `POST`. La TwiML App, el número del piloto
y Nest coincidieron en el origen del túnel de reemplazo. La comprobación
acreditó resolución DNS, Nest y conector en HTTP 200, y los tres
webhooks en HTTP 403 ante solicitudes sin firma. Settings confirmó
**Línea principal Digital** activa y lista para ambos sentidos en
**Canal Digital**. Se mantuvo `channels` y el build R1. La evidencia se
conserva en el registro privado.

[Twilio 11200](https://www.twilio.com/docs/api/errors/11200) ·
[Twilio 15003](https://www.twilio.com/docs/api/errors/15003)

### Aceptación funcional del operador

El **9 de diciembre de 2026**, tras recuperar el Quick Tunnel y
sincronizar los endpoints Voice autorizados, el operador repitió
personalmente la llamada entrante real y confirmó que funcionó.
También confirmó la prueba saliente previa, con historial, grabación
y actualización de **Toques**. La aceptación cubre **CC-02 + R1**,
en modo multicanal con **Línea principal Digital** en **Canal Digital**
de **DEV-LOCAL-R1**.

### Validación y operación pendientes

- Probar llamadas reales con múltiples líneas y cuentas de Twilio.
- Validar el recorrido con usuarios de permisos limitados.
- Comprobar físicamente el aislamiento entre workspaces.
- Sustituir el Quick Tunnel temporal por un ingress persistente.
- Investigar las interrupciones recurrentes de WSL.
- Mejorar la detección de disponibilidad real del ingress de Voice.

Los pendientes se mantienen para una intervención futura. PHYS-A0
continúa en **NO-GO**.

## Modelo y autoridad

- Cada línea tiene UUID, workspace, canal, nombre administrativo, conexión
  Twilio, número E.164, estado activo, capacidades inbound/outbound y revisión
  decimal. El número es único por cuenta, incluso si la cuenta tiene varias
  TwiML Apps. Una cuenta/subcuenta utiliza su propio Account SID. Cada par
  cuenta + aplicación identifica una única conexión en la instalación.
- La conexión persistida identifica el perfil privado mediante su clave,
  workspace, Account SID y TwiML App SID. Las credenciales siguen en la
  configuración privada de Voice y el perfil `legacy` reutiliza las ya
  instaladas. Las respuestas de Settings exponen los nombres y claves
  administrativas de las conexiones. Los SID y secretos quedan en el servidor.
  El catálogo de Voice está separado de las conexiones de Messaging, que
  tienen autoridad y ciclo de vida propios.
- **Settings → Communication Channels → Voice lines** requiere la misma
  autorización humana y el mismo permiso **Security** de CC-01. Permite
  consultar, crear, editar, asociar una conexión y habilitar o deshabilitar
  la línea y sus capacidades. La configuración debe ser confirmada con la
  revisión vigente. La primera asociación con cada conexión registra su
  identidad sin semillas ni consultas a Twilio. El estado operativo se
  calcula con la configuración privada y el número verificado para la
  dirección. Una línea guardada sin esa comprobación aparece con
  configuración pendiente.
- El número, canal, cuenta y aplicación que ya figuran en el historial
  permanecen vinculados por FK. Cambiar el recurso de una línea utilizada
  requiere otra identidad de línea cuando la restricción de número lo permite.
  El traslado a otro canal de un número ya utilizado requiere una decisión
  posterior sobre el ciclo de vida de ese número. Se pueden cambiar el
  nombre y el estado de una línea utilizada.

## Recorridos de Voice

El modo `channels` intersecta canal activo, elegibilidad de CC-01, línea
activa y preparada, capacidad y autoridad de Voice. La lectura de
elegibilidad deriva workspace y miembro de la sesión autenticada. La
configuración atraviesa los predicados SQL de CC-01 junto con la reserva y la
admisión de la llamada. Para el Lead se mantienen los permisos de objeto y
campo, el teléfono exacto y Record Access. Los recorridos conservan el destino
saliente, el origen entrante y el universo de operadores autorizados por el
piloto. La activación de CC-02 no amplía esos ámbitos.

### Salida

El marcador y la acción contextual muestran la línea única automáticamente
y permiten elegir cuando hay varias. Sin una opción elegible el botón queda
deshabilitado. El backend exige la línea exacta, firma el token de la aplicación
correspondiente y reserva la llamada con el número de origen resuelto en
servidor. El webhook TwiML valida URL, firma, cuenta, identidad del Device y
el intent de un solo uso. Revalida la línea y el acceso antes de reclamar la
reserva. Una denegación no deriva la operación a otra línea.

El SDK crea un Device saliente con un token de su cuenta y de la TwiML App
apropiada. Para cada conexión receptora disponible el operador puede mantener
otro Device registrado. Varias líneas de la misma conexión comparten un Device
receptor. Dos aplicaciones de una misma cuenta pueden tener registros
independientes. El navegador conserva esos registros mientras se mueve por el
CRM y cuando cambia la selección de salida. La sesión del Device receptor usa
la concesión de 35 s de Voice y la renueva mediante heartbeat. El token se
renueva para la misma conexión e identidad. La preferencia se guarda por
conexión. Las reservas de llamadas y transferencias conservan la exclusión
por workspace y agente, aunque el navegador tenga varios Devices registrados.
El softphone maneja una llamada a la vez.
[Tokens de Twilio](https://www.twilio.com/docs/iam/access-tokens) ·
[Device.register y Device.updateToken](https://www.twilio.com/docs/voice/sdks/javascript/twiliodevice)

### Entrada, Conference y grabación

El receptor se resuelve por Account SID y número normalizado. Estos datos
crudos únicamente seleccionan una configuración candidata. La firma, la URL
canónica y la cuenta autentican la petición antes de enrutar. Una línea
desconocida, ambigua o no operativa se rechaza. Si no hay agentes, Voice
registra un resultado sin puente y devuelve rechazo. Los replays del root
resuelven la llamada ya registrada. Se conserva la exclusión del Call SID
por cuenta y el algoritmo Voice de propietario o equipo y pool configurado.
Se añade elegibilidad del canal, membresía comercial vigente, sesión de esa
conexión y el alcance del agente en SQL para un Lead contextual. El cursor de
distribución queda acotado al canal. No hay overflow entre canales, cambios
de Owner ni altas de Lead.

Conference conserva el ID de llamada y los legs, la cuenta, aplicación,
canal y línea originales. Los callbacks y reconciliación resuelven sus
credenciales por esa referencia. Cambiar la selección, quitar disponibilidad
o desactivar una línea impide operaciones nuevas. La señalización y la
recuperación de la llamada admitida conservan su origen. Los destinatarios
de transferencia requieren autoridad vigente de Voice, membresía comercial,
elegibilidad para el canal original, registro en la conexión de la llamada
y acceso al Lead cuando existe un vínculo. Las transferencias conservan
Conference dentro del canal y conexión originales. Queda pendiente la
política de transferencia entre canales, conexiones y cuentas.

La grabación conserva el recurso y la cuenta del tramo PSTN original. La
captura automática sigue sujeta a la política y autorización previa V4
para el workspace, número, revisión, agentes y vigencia. Una aprobación
histórica cubre el perfil `legacy`. Para ampliar la captura a otra conexión,
la autorización privada debe nombrar sus claves en `connectionKeys`.
La reproducción y descarga conservan sus propias autorizaciones.

### Historial y actividad comercial

Las llamadas nuevas conservan dirección, CRM cuando aplica, cuenta,
aplicación, línea, canal, conexión y número de línea. Las llamadas
históricas conservan sus propias referencias y tienen atribución CC-02
nula. Calls y Recents siguen sujetos a su autorización vigente. Toques
(CP-05) y CP-06 siguen consultando la llamada lógica, con la duración y
los estados del contrato vigente, independientemente de legs,
Conference o transferencias. Los filtros comerciales por canal quedan
para CC-04.
[CP-05](INCONNECT_COMMERCIAL_PROCESS_CP_05.md) · [CP-06](INCONNECT_COMMERCIAL_PROCESS_CP_06.md)

## Fast Instance Command

**1796839200000 · 2.32.0 · `CreateInconnectVoiceLinesFastInstanceCommand`**.
Depende del Fast CC-01 `1796752800000` y de la cadena Voice instalada en
DEV-LOCAL-R1.
[Comando registrado](../src/database/commands/upgrade-version-command/instance-commands.constant.ts) ·
[Fuente DDL](../src/database/commands/upgrade-version-command/2-32/2-32-instance-command-fast-1796839200000-create-inconnect-voice-lines.ts)

| Relación en `core` | Columnas y reglas |
| --- | --- |
| `inconnectVoiceConnection` | `workspaceId`, `connectionKey`, `provider`, `accountSid`, `applicationSid`. PK workspace + clave, FK a workspace, unicidad global cuenta + aplicación, unicidad compuesta para referenciar la identidad, y checks de proveedor, SID y clave. |
| `inconnectVoiceLine` | `id`, `workspaceId`, `channelId`, `connectionKey`, `accountSid`, `applicationSid`, `name`, `number`, `isActive`, `inbound`, `outbound`, `revision`, `updatedAt`, `updatedByWorkspaceMemberId`. FKs compuestas a canal y conexión, unicidad de cuenta + número, clave compuesta referenciable por llamadas, e índice workspace + canal. |
| `inconnectVoiceCall` | `lineId`, `channelId`, `connectionKey`, `lineNumber` anulables. FK compuesta a la línea exacta con el workspace y los SID existentes. CHECK de atribución íntegra y número coherente con la dirección. |

`up` crea tablas vacías y agrega columnas sin default a las llamadas
existentes. El CHECK y la FK de llamadas se agregan con `NOT VALID` para
evitar el escaneo inicial del historial. PostgreSQL los aplica a nuevas
escrituras. La instalación requiere locks de DDL y una ventana autorizada.
`down` bloquea las tres tablas y se detiene si hay líneas, conexiones o
atribuciones. En una instalación vacía elimina los constraints y columnas
añadidos y las dos tablas nuevas en orden inverso. El cambio de modo operativo
es la reversión habitual de una instalación con historial.

El principal de instalación requiere `CREATE` en `core`, privilegios
`REFERENCES` sobre las claves existentes y capacidad de dueño para alterar
`core.inconnectVoiceCall`, con la función de UUID existente disponible.
El principal de Nest requiere `SELECT, INSERT`
en conexión y `SELECT, INSERT, UPDATE` en línea. Reutiliza los accesos de
CC-01, Commercial Teams, Workspace Members, y los accesos de Voice a
llamadas y sus tablas relacionadas. Si los grants de llamadas son por
columna, incluir lectura y escritura de las cuatro columnas añadidas.
Verificar privilegios efectivos del principal dedicado. El Fast carece de
grants y no genera credenciales.

## Instalación y activación posterior en DEV-LOCAL-R1

1. Con autorización para la instalación, identificar el clúster dedicado y
   confirmar la recuperabilidad de un respaldo. Verificar tracking, cadena
   Voice y CC-01, runtime role y catálogo esperado. Usar el mecanismo
   autorizado de ejecución de un solo Fast empleado para CC-01. Aplicar y
   registrar exclusivamente `1796839200000` en la misma transacción y
   comprobar tablas, FKs, índices y permisos con el principal dedicado.
2. Compilar el backend y desplegar backend y frontend del mismo checkout con
   el procedimiento dedicado. Usar `INCONNECT_VOICE_LINE_MODE=legacy`
   (también es el valor cuando falta la variable). Mantener el ingress y
   la configuración remota vigente. Verificar Settings y el comportamiento
   del modo legacy con los casos de desarrollo autorizados.
3. En **Canal Digital → Voice lines**, elegir **Existing Voice connection**
   y **Use existing Voice number** si saliente y entrante usan el mismo
   número. Guardar deliberadamente la línea con sus capacidades. Hasta
   verificar las rutas puede quedar inactiva. Si se usan números distintos,
   configurar la línea de cada número y su capacidad correspondiente.
4. Cotejar el Account SID, API Key, TwiML App y sus URLs, el número y las
   URLs de entrada y estado en lectura autorizada. Las dos rutas entrantes
   canónicas son `/auth/inconnect-voice/inbound` e `/auth/inconnect-voice/inbound-progress`.
   Las URLs de callbacks de progreso, Conference y
   grabación siguen el mismo ingress. Para una conexión adicional, la
   Voice URL de su TwiML App debe ser `/auth/inconnect-voice/twiml?connection=<key>`
   en el host configurado. El perfil `legacy` conserva su URL original.
   Cambiar recursos remotos exige autorización separada.
5. Registrar la comprobación de cada dirección en la configuración
   privada. `INCONNECT_VOICE_CC02_CONNECTIONS` recibe JSON con un perfil
   por conexión. Ejemplo sintético de inventario, sin secretos:

   ```json
   [
     {"key":"legacy","name":"Existing Voice connection","verifiedNumbers":[{"number":"+12015550124","inbound":true,"outbound":true}]},
     {"key":"second","name":"Second Twilio account","credentialsPrefix":"INCONNECT_VOICE_CC02_SECOND","verifiedNumbers":[{"number":"+12015550125","inbound":true,"outbound":true}]}
   ]
   ```

   Para un perfil adicional se leen las variables del prefijo con los
   sufijos `_ACCOUNT_SID`, `_API_KEY_SID`, `_API_KEY_SECRET`,
   `_AUTH_TOKEN` y `_TWIML_APP_SID`. El perfil `legacy` reutiliza las
   variables actuales de Voice. Las aplicaciones de la misma cuenta
   pueden declarar `"accountCredentialsPrefix": "legacy"` o el prefijo
   privado de otra conexión para reutilizar sus credenciales de cuenta.
   Cada una conserva su propio `_TWIML_APP_SID`. Las aplicaciones de una
   misma cuenta comparten el Auth Token para validar webhooks. Las cuentas
   distintas usan su propio Auth Token. El catálogo se interpreta de forma
   íntegra y una identidad ambigua deniega su uso. Tras confirmar el estado
   operativo, activar administrativamente las líneas previstas.
6. En una ventana sin reservas, llamadas, ofertas o transferencias activas,
   activar expresamente `INCONNECT_VOICE_LINE_MODE=channels` y reiniciar
   únicamente Nest autorizado con la configuración privada. Recargar los
   softphones para que registren las conexiones elegibles. El operador
   comprueba primero **Canal Digital** y su línea actual. Las pruebas
   físicas con dos cuentas o subcuentas, registros simultáneos y grabación
   requieren autorización y evidencia aparte.
7. Para volver al recorrido anterior, drenar llamadas y ofertas, guardar la
   configuración CC-02 y volver a `INCONNECT_VOICE_LINE_MODE=legacy` en
   una ventana autorizada. Conservar perfiles y secretos mientras existan
   callbacks, grabaciones o recuperación pendientes. Si durante la
   activación se cambiaron rutas del proveedor para el perfil original,
   restaurar únicamente las rutas aprobadas. Retener el DDL, la
   configuración y el historial atribuido.

La autorización Voice del piloto sigue configurada por proceso para el
workspace de DEV-LOCAL-R1. CC-02 admite varios canales y conexiones
dentro de ese workspace, con referencias aisladas frente a otros
workspaces. Una operación simultánea de múltiples workspaces y las
políticas productivas de destinos, nuevos equipos, overflow, grabación y
transferencias entre canales requieren una fase y una validación propias.

## Validación de fuente

| Comprobación | Resultado |
| --- | --- |
| Jest de servidor, in-band | **185 pruebas en 22 suites**. CC-02, regresiones de Voice y CC-01, Toques y transición CP-06. |
| Jest de frontend, in-band | **60 pruebas en 8 suites**. Selección automática y explícita, ausencia de línea, dos registros de recepción independientes durante una salida, softphone legacy y cliente de Settings. |
| Tipos | `tsgo --noEmit --incremental false` de servidor y frontend, aprobados. |
| Lint, formato e integridad | Oxlint con tipos y oxfmt del alcance TypeScript de CC-02, enlaces relevantes y whitespace, aprobados. |

Se usaron cuentas, números, usuarios y secretos sintéticos. Las pruebas de
fuente simularon PostgreSQL, Redis y Twilio. La suite REST anterior de
Voice que abre un listener efímero quedó fuera de la batería sin
servidores. La instalación dedicada verificó el DDL. La activación posterior
verificó el ingress, la selección real de una línea y la señalización
de un Device. El operador aceptó las llamadas entrante y saliente en
la línea del piloto. Las pruebas físicas adicionales siguen pendientes.

Los comandos, bitácoras, resultados JSON, identidad de fuente y
snapshots de recursos se conservan como evidencia privada.

## Commit de CC-02 + R1

El inventario definitivo contiene **57 rutas** y conserva las **19
exclusiones** de los checkpoints anteriores. El operador puede ejecutar
estos comandos desde la raíz del checkout para preparar y revisar el índice.

```bash
git --literal-pathspecs add --pathspec-from-file=packages/twenty-server/docs/INCONNECT_COMMUNICATION_CHANNELS_CC_02_COMMIT_FILES.txt
git diff --cached --name-status
```

[Inventario definitivo para el commit](INCONNECT_COMMUNICATION_CHANNELS_CC_02_COMMIT_FILES.txt)
