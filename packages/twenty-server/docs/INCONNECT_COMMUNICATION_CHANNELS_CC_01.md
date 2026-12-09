# CC-01 · Communication Channels

Instalado en **DEV-LOCAL-R1** el 9 de diciembre de 2026, con comprobaciones
automatizadas en Chrome autenticado. La validación personal del operador y
la comprobación física de aislamiento entre workspaces siguen pendientes.

## Configuración desde Settings

**Settings → Communication Channels** requiere el permiso de configuración
**Security**. **New channel** abre el editor de nombre, descripción y estado
administrativo. El borrador empieza inactivo. Se pueden asociar varios equipos
comerciales y usuarios del workspace, retirar asignaciones y guardar todo
en una operación. Cada equipo y usuario puede figurar en varios canales.
Un canal inactivo conserva su identidad y configuración. Los nombres se
comparan sin distinción de mayúsculas dentro del workspace y el editor
requiere recargar si otra sesión cambió la configuración.

Las conexiones y la disponibilidad de Voice y WhatsApp se administrarán
en sus incrementos correspondientes. El estado de este editor describe la
configuración del canal.

## Modelo y HTTP

Los canales son configuración operativa en `core`, con UUID estable,
workspace, nombre, descripción opcional, estado, revisión bigint en decimal,
fechas y Workspace Members que crearon y actualizaron la configuración.
Las dos tablas de asignaciones tienen claves compuestas por canal, workspace
y destino. El equipo y el canal se enlazan con FKs compuestas.

Los Workspace Members viven en un esquema dinámico por workspace. Como en
Commercial Teams, su referencia es lógica: toda asignación individual se
valida en el esquema del workspace autenticado con el servicio de miembros
vigentes. El lector administrativo puede mostrar y retirar una asignación
histórica cuyo miembro ya no sea elegible. Si un miembro o equipo deja de
estar activo, el alcance configurado deja de aplicar para esa vía. Una
asignación individual válida puede seguir aplicando aunque cambie el equipo.

La API REST de Settings usa `GET /auth/inconnect-communication-channels`
para recuperar canales, asignaciones y candidatos autorizados, `POST` para
alta y `PUT /auth/inconnect-communication-channels/:id` para edición. Las
escrituras aceptan JSON con nombre, descripción, estado, IDs de equipos y
Workspace Members. La edición exige la revisión conocida. Los guards
autentican la petición y el servicio evalúa **Security** para el humano y
workspace vigentes. La ruta rechaza tokens de aplicación, API keys y sesiones
impersonadas. No se acepta identidad del actor, Role o workspace en el body.

La edición bloquea la fila del canal por UUID y workspace. El servicio
valida los destinos, reemplaza las asignaciones y publica la revisión en
la misma transacción. Los índices, FKs y claves compuestas protegen las
referencias y los duplicados. El API devuelve estados de error acotados y
el cliente adopta el estado confirmado desde el servidor.

## Autoridades y puntos de extensión

`CommunicationChannelAuthorizationService.resolveConfiguredChannelIds`
recibe contexto autenticado y revalida la identidad actual del humano.
Consulta en una transacción de solo lectura con snapshot y comprueba, en
SQL, workspace, estado del canal y al menos una vía de asignación válida.
La vía de equipo exige equipo y membresía activos. La vía individual exige
un Workspace Member vigente. La resolución carece de caché por Role y no
contiene una concesión automática para administradores o supervisores.

**Security** habilita la administración. El resultado de la resolución
expresa elegibilidad de canal en el momento de la consulta. Una operación
futura tendrá que componerla con autoridad propia de Voice o Messaging,
permisos estándar, política de operación, Record Access y Owner Integrity
cuando correspondan, y revalidar dentro de la frontera de lectura o escritura
aplicable. CC-01 no añade un endpoint público para autorizar tráfico ni
llamadores a esa resolución en Voice o Messaging.

La extensión común es el identificador compuesto `(channelId, workspaceId)`.
Voice podrá añadir una asociación de línea y Messaging reutilizará su
`ProviderConnection` con el workspace verificado. El canal conserva su
identidad aunque cambie la configuración de una línea. La asociación
en ejecución, el enrutamiento y la evidencia histórica de cada operación
corresponden a sus fases propias.
[Seguridad](INCONNECT_SECURITY_CONTRACT.md) ·
[Autoridad de Messaging](INCONNECT_MESSAGING_AUTHORITY_CONTRACT.md) ·
[CRM context](INCONNECT_MESSAGING_CRM_CONTEXT_CONTRACT.md) ·
[Backlog de canales](INCONNECT_PRODUCT_BACKLOG.md#cc--communication-channels--multi-line-voice--multi-sender-messaging)

### Incorporación futura de la línea existente

En CC-02, una vez autorizada la fase, identificar la línea existente y sus
rutas por sus referencias canónicas y comprobar su workspace. Configurar la
asociación administrativamente antes de cambiar la selección activa. Verificar
en lectura la elegibilidad de la línea, la validación de firmas y los callbacks
antes de activar la ruta por canal. Mantener la ruta vigente durante esa
validación y conservarla como destino de reversión del cambio controlado.
Al activar el mecanismo futuro, registrar la línea y el canal efectivos en
las nuevas operaciones y conservar la correlación original de llamadas y
conferencias preexistentes. El historial previo conserva sus referencias y
se sigue leyendo con las autorizaciones aplicables. Las configuraciones
definitivas y el momento de la activación los decide el operador.
[Voice y transferencias](INCONNECT_VOICE_V3.md)

## Instance Command y permisos

Fast **1796752800000**, versión **2.32.0**,
`CreateInconnectCommunicationChannelsFastInstanceCommand`. Está registrado en
[instance-commands.constant.ts](../src/database/commands/upgrade-version-command/instance-commands.constant.ts).
[Fuente del comando](../src/database/commands/upgrade-version-command/2-32/2-32-instance-command-fast-1796752800000-create-inconnect-communication-channels.ts).

| Tabla en core | Integridad |
| --- | --- |
| `inconnectCommunicationChannel` | PK por UUID, FK al workspace, unicidad de UUID + workspace y workspace + nombre normalizado. Checks de nombre, descripción y revisión positiva. |
| `inconnectCommunicationChannelTeam` | PK canal + workspace + equipo, FKs compuestas al canal y Commercial Team e índice por workspace y equipo. |
| `inconnectCommunicationChannelMember` | PK canal + workspace + Workspace Member, FK compuesta al canal e índice por workspace y miembro. El destino en el esquema del workspace se comprueba en el servicio. |

`up` crea las tres tablas vacías, restricciones e índices. Depende de
`core.workspace`, la clave única compuesta de `core.inconnectCommercialTeam`
y la función UUID ya usada por el entorno. Las FKs requieren locks de DDL
sobre las tablas referenciadas. No hay semillas ni cambios de filas en
tablas existentes. `down` exige ejecución transaccional, bloquea las tres
tablas, se detiene si existe un canal y, solo cuando están vacías, elimina
las tablas dependientes antes del canal. La desactivación habitual usa
el estado administrativo.

El principal de migración necesita los permisos de creación en `core` y
de referencia sobre las claves existentes. El principal dedicado de la app
requiere `SELECT, INSERT, UPDATE` en canal y
`SELECT, INSERT, DELETE` en ambas asignaciones. El lector utiliza también
el acceso existente a workspace, UserWorkspace, User, Workspace Member,
Commercial Teams y membresías. Revisar grants efectivos y privilegios
por defecto del propietario antes de conceder el mínimo necesario a un
principal distinto. No se incluyen grants en el Fast.

## Instalación posterior en DEV-LOCAL-R1

1. Con autorización de instalación, confirmar la identidad del entorno,
   comprobar la recuperabilidad del respaldo y cotejar entidades, DDL,
   runtime role y tracking. Identificar un mecanismo autorizado para
   la ejecución exclusiva del Fast indicado.
2. Aplicar y registrar el único Fast del checkpoint. Comprobar tablas,
   índices, FKs, permisos efectivos y ausencia de semillas antes de
   exponer la interfaz.
3. Compilar e instalar el backend, shared y frontend del mismo checkout en
   el entorno dedicado. Validar componentes y rutas existentes conforme
   a la operación autorizada, con el worker y cron fuera del arranque.
4. El operador crea un canal sintético, verifica edición, dos equipos,
   asignación directa, retirada y desactivación. Repetir con una sesión
   sin Security, un administrador sin asignaciones y dos workspaces
   aislados para comprobar las referencias y la elegibilidad. Verificar
   continuidad de Softphone y Messaging bajo las autorizaciones de sus
   propios recorridos. Retirar la configuración de prueba según el
   procedimiento que se autorice.

[Operación dedicada](INCONNECT_OPERATIONS_AND_UPGRADES.md#dev-local-r1--operación-del-crm-real)
· [Upgrade Commands](UPGRADE_COMMANDS.md)

## Instalación del 8 y 9 de diciembre de 2026

El **8 de diciembre a las 17:34:38 CDMX** se confirmó el Fast
`1796752800000` en el PostgreSQL 18.7 dedicado. Se usó la ruta dedicada
de instalación de un solo comando, con el `up` registrado y el tracking
en la misma transacción. El respaldo lógico del checkpoint comercial pasó
la comprobación de huella, identidad, relaciones y tracking. Un primer
intento se revirtió al cotejar el catálogo de PostgreSQL 18. La ejecución
confirmada quedó en intento 1, con una fila de instancia y una del
workspace. Se cotejaron las huellas de 142 relaciones preexistentes,
excluyendo del cotejo las dos filas nuevas de tracking. Se verificaron
12 constraints de clave o CHECK y 7 índices de CC-01.

Los únicos grants aplicados al principal dedicado de la aplicación fueron
`SELECT, INSERT, UPDATE` en el canal y `SELECT, INSERT, DELETE` en cada
tabla de asignaciones. La lectura independiente y la comprobación después
del reinicio del equipo confirmaron el tracking y esos privilegios
efectivos, sin grant option en las tres tablas.

El **9 de diciembre** se instalaron los 26 artefactos de Nest, incluidos
sus mapas, y la compilación de `twenty-shared`. Se conservaron los builds
anteriores. Se reinició Nest y se regeneró la caché del Vite dedicado para
servir la nueva ruta de Settings. Nest y el proxy de Vite devolvieron
`200` a `/healthz`. PostgreSQL y Redis conservaron sus procesos durante
la instalación.

Chrome autenticado completó ocho comprobaciones. El recorrido cubrió
Settings, alta, edición de nombre y descripción, asignación a dos
Commercial Teams, asignación individual, recarga, retirada de asignaciones,
activación, desactivación y rechazo de nombre duplicado. El predicado
instalado confirmó elegibilidad individual y por membresía vigente,
revocación sin asignaciones aun para un administrador, y denegación al
desactivar. El catálogo de Commercial Teams coincidió antes y después.
La muestra y sus asignaciones se retiraron, y se verificaron las tres
tablas vacías al cierre.

Voice respondió `200` en su consulta autenticada de estado. Messaging
respondió `NOT_FOUND` en la consulta de configuración CRM, coherente con
la ausencia de configuración y anclaje en el entorno. Estas comprobaciones
fueron de lectura. La validación personal, una sesión limitada, el
aislamiento físico entre workspaces y las pruebas operativas de llamadas
y envíos tienen alcance propio.

## Validación y decisiones pendientes

La prueba de fuente cubre validación de entradas, permisos separados de
administración y uso, creación, edición y asignaciones, ámbito en SQL,
revocación y deactivación, y el contrato del Fast con un QueryRunner
simulado. El cliente de Settings verifica el contrato REST y la revisión
decimal. Pasaron 12 pruebas de servidor de CC-01, 58 regresiones unitarias de
Commercial Teams, Voice y Messaging, y 3 pruebas del cliente de Settings.
Pasaron tipos, lint, formato y comprobación de espacios en el alcance
modificado. La instalación acreditó DDL, permisos, el recorrido autenticado
con la sesión administrativa y consultas de compatibilidad de solo lectura.
La sesión limitada y la prueba de aislamiento físico requieren evidencia
separada.

Quedan por definir los canales productivos, equipos, personas, líneas,
remitentes, cuentas o subcuentas, reglas de enrutamiento y estrategia de
activación por canal. PHYS-A0 continúa en **NO-GO**.
