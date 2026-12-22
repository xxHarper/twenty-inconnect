# REQ-LIR-001 · Lead Intake & Reentry Management
Fecha de revisión: 2026-12-22. Alcance exclusivo INCONNECT, DEV-LOCAL-R1.

**IMPLEMENTED / INSTALLED / COMMERCIAL ACCEPTED — PHYSICAL CONCURRENCY PENDING.**
Estado vigente al cierre comercial del 22 de diciembre de 2026 en DEV-LOCAL-R1.
Las autoridades de identidad/atribución y FHT están publicadas. El único cierre
indispensable pendiente es la concurrencia física PostgreSQL, BLOCKED.
Los recorridos autorizados de
identidad manual, FHT, dos transiciones CP-04 y Folio vinculado/independiente
se verificaron en el CRM real local. Baseline confirmado
`754374ca9e17ffa48d13a91aa6ae0ae290127ebc`, rama
`feature/inconnect-lead-management`. Índice vacío. El worktree contiene
cambios de staging y archivos locales previos ajenos a REQ-LIR-001.

## Baseline y autoridades

Meta y F13 ya coordinaban el lock transaccional
`[workspaceId, objectMetadataId, teléfonoCanónico]`. Meta buscaba en su
PHONES principal y F13 en PRIMARY/MATCH_ONLY. El índice físico de PRIMARY
era indispensable. No existía una reserva común del correo y las identidades
retiradas frente a CRUD y los dos participantes. El recibo LC-001 distingue
cada leadgenId, congela su revisión y conserva el resultado. REENTRY
correlacionaba el Lead sin actualizarlo. Las autoridades CREATE de Meta y
F13 carecen de autorización implícita de lectura y actualización. CI-01
valida el par inicial y CP-04 posee la autoridad sobre transiciones.

Contratos aplicables: [seguridad](INCONNECT_SECURITY_CONTRACT.md),
[F13 y Common ORM](INCONNECT_F13_AND_ORM_CONTRACT.md),
[Lead Capture](INCONNECT_LEAD_CAPTURE.md), [CI-01](INCONNECT_CREATE_INTEGRITY_CI_01.md),
[CP-04](INCONNECT_COMMERCIAL_PROCESS_CP_04.md),
[FHT](INCONNECT_FIELD_HISTORY_TRACKING.md),
[Messaging](INCONNECT_MESSAGING_AUTHORITY_CONTRACT.md) y
[operaciones](INCONNECT_OPERATIONS_AND_UPGRADES.md).

## Matriz comercial

| Caso | Comportamiento de fuente |
| --- | --- |
| Meta sin coincidencias | Alta con teléfono válido, Owner, Fecha IU, Nuevo, contador cero, defaults CI-01 y datos válidos |
| WhatsApp desconocido F13 READY | Alta inicial y link atómico, hora durable del Message |
| Identidad activa inequívoca de Meta | REENTRY del mismo Lead; contador una vez y perfil más reciente |
| Teléfono vigente y nuevo correo | REENTRY y actualización de correo válido |
| Correo vigente y nuevo teléfono | REENTRY y actualización de teléfono válido |
| Identidad inválida/ausente | Conserva el valor vigente; sólo correo sin match no autoriza alta |
| Teléfono A, correo B, varios candidatos, eliminado | REVIEW durable, sin fusión |
| Sólo identidad histórica | REVIEW; la otra identidad actual puede resolver al mismo Lead si no hay conflicto |
| REENTRY no concretado más reciente | Tipo Reingreso, contador, Fecha IU, retorno al par inicial publicado mediante CP-04 |
| REENTRY Concretado | Tipo, contador, Fecha IU y datos aplicables; preserva etapa, fase, Owner, Folios y relaciones; indicación en ficha |
| REENTRY tardío legítimo | Cuenta una vez, conserva cronología; respeta perfil, atribución y estado más recientes |
| Duplicado técnico | Recibo y resultado idempotentes, sin incrementar de nuevo |
| Interacción WhatsApp ordinaria | Link exacto cuando procede, sin efecto comercial |
| Folio con Lead al crear | Instantánea independiente coherente de atribución |
| Folio sin Lead al crear | Instantánea vacía, sin recomputarla ante enlace posterior |

Todos los reingresos conservan Owner, incluido inactivo cuya identidad sea
reconocible. Owner Integrity o contador no interpretables producen REVIEW.
Digital y Tradicional comparten identidad. Se preserva el binding de unidad
comercial LC-001. Los cambios no incorporan distribución, horarios ni reglas
específicas de Edenred.

## Metadata y activación

El binding LC-001 admite los IDs vigentes de `emailIdentityFieldId`,
`initialIntake.dateFieldId` (DATE_TIME), `typeFieldId` (SELECT),
`reentryCountFieldId` (NUMBER), `newOptionKey`, además de
`reentry.automationUserWorkspaceId`, `automationRoleId`, `reentryOptionKey`,
`profileFieldIds`, `attributionFieldIds` y `sourceFieldId`.
Los valores iniciales F13 de Fuente y unidad pueden definirse como
`reentry.whatsappSource` y `whatsappUnit` mediante TEXT/SELECT, y BOOLEAN para
unidad. Las claves de opciones son `id:<opción>` o `value:<valor>` derivadas de
metadata. Los campos de atribución forman parte del allowlist comercial.
El teléfono principal, MATCH_ONLY, relación Folio–Lead y defaults
iniciales se validan frente a las configuraciones publicadas.

La publicación autenticada `POST /auth/inconnect-lead-capture/identity/publish`
exige SECURITY, DATA_MODEL, permisos estándar sobre identidad, metadata,
índice físico y concordancia con la configuración de Messaging. Configuración,
conflictos e instalación de triggers se comprueban en la transacción.
Se requieren los IDs y capacidades reales de DEV-LOCAL-R1 para activar esta
configuración. Los campos Fecha IU, Tipo, contador, Fuente, PHONES, EMAILS,
Owner y publicitarios siguen sobre los objetos existentes.

## Identidad, recibos y transacciones

El parser CRM reutiliza el normalizador telefónico compartido de Twenty,
incluidas variantes mexicanas y números internacionales válidos. Conserva
la clave de lock F13. EMAILS usa coincidencia exacta validada, trim y minúsculas,
sin equivalencias de proveedores. La identidad de transporte conserva su
contrato separado.

El Fast `1797958800000` introduce configuración, MATCH_ONLY y reserva
`inconnectLeadIdentity`, resultado comercial `inconnectLeadIntakeEvent`,
revisión WhatsApp `inconnectLeadIntakeReview` y configuración/snapshot
`inconnectFolioAttribution`. Usa referencias compuestas al workspace, objeto
y campo. La reserva tiene clave única (workspace, objeto, kind, identidad).
Conserva valores retirados asociados al recordId, incluyendo eliminados.
Un valor presente en otro campo PHONES vigente del mismo registro sigue activo.
La publicación comprueba las identidades actualmente almacenadas, incluidas
eliminadas, rechaza conflictos y no inventa historia.

Con identidad publicada, Meta adquiere lock de teléfono y de correo según
disponibilidad, y las dos automatizaciones obtienen lock EXCLUSIVE de la
tabla Lead antes de resolver y escribir. El trigger físico cubre INSERT,
UPDATE y DELETE de CRUD, API e importaciones. Una colisión conserva la
semántica de conflicto CRUD. La autoridad común y la consulta de candidatos
deben concordar, inclusive PRIMARY/MATCH_ONLY. La serialización por tabla
es deliberadamente conservadora y requiere medición física de coste y orden
respecto a otros escritores.

La capacidad privada Meta de reingreso exige un principal distinto del
CREATE, Role vigente, permisos normales mínimos de objeto y campos, política
Record Access allRecords, sin CREATE, delete ni transferencia. La mutación
usa Common Update y CP-04 revalida estado, permisos, metadata, recibo y lease
en la misma transacción. El Owner queda excluido del payload. F13 conserva
su principal CREATE estrecho y el pipeline Message/Outbox, Common Create y
link autorizado. Los efectos existentes se publican después del commit.

El resultado común referencia el UUID durable del recibo Meta o Message y el
origen autenticado. Su clave única es (workspace, origen, UUID) y conserva
referencias de objeto y registro. El contador se modifica bajo lock de fila. El orden total
compara timestamps de origen y recepción, origen y UUID en PostgreSQL, con
microsegundos preservados en el ledger. La Fecha IU anterior protege los
Leads anteriores al ledger. Se usa el timestamp de origen validado y, en su
ausencia, la recepción durable con procedencia RECEIVED_AT. No hay ventana
temporal de deduplicación. Los recibos admitidos conservan los datos originales
y el ledger agrega sólo el resultado comercial y atribución pertinente.

## Atribución y Folio ISO

La atribución original queda en el evento NEW. Los ingresos legítimos conservan
el conjunto de atribución disponible y su aplicación al perfil. El grupo actual
se reemplaza coherentemente cuando la solicitud más reciente aporta datos
válidos. Los datos publicitarios ausentes legítimamente quedan vacíos.
El enriquecimiento incompleto conserva el grupo previo. IDs externos son strings.

El snapshot Folio congela valores actuales por ID de campo, Fecha IU observada
y fecha de captura. Si corresponde al grupo aplicado y se acredita igualdad
con éste, incluye la fecha e identidad del evento atribuido. El trigger AFTER
INSERT lee el Lead FOR SHARE en la misma transacción de creación, con rollback
conjunto. CP-04 y RC-01 envían la relación al crear. La UI evita la creación
genérica provisional desde esa relación durante la resolución de CP-04 y usa
la acción de Folio existente. La asociación posterior de un Folio sin Lead
no recalcula el snapshot. Se preservan Owner independiente y la transición
existente; no se agrega un workflow de Concretado a otros recorridos.

La consulta `inconnectFolioAttribution` exige permisos normales y Record Access
de Folio y Lead asociado, permisos de la relación y campos proyectados.
La ficha muestra únicamente la atribución autorizada. Los Folios anteriores
a publicación carecen de una atribución de conversión acreditada; no se
reconstruye a partir del perfil de hoy.

## Messaging, consulta y Field History Tracking

La Context API de Messaging presenta un aviso interno de número anterior y
actual, fecha y procedencia disponible, mediante la reserva retirada del Lead
enlazado y lectura autorizada de Conversation, Lead y PHONES. Preserva enlaces,
transporte, historial, adjuntos, sender, Unread y estado de atención.
Una nueva Conversation con identidad vigente se resuelve por F13.

Los conflictos Meta se conservan y consultan en el historial LC-001 con
reintento del recibo original. WhatsApp conserva la revisión por Message
durable en la transacción F13. `inconnectMessagingLeadIntakeReviews` consulta
pendientes por páginas de 100 y cursor de recepción/UUID, limitada al anchor
y workspace vigentes con autorización central de canal y TRIAGE en SQL antes
del límite. Devuelve UUID de evento/Conversation, motivo y fechas, sin
datos de otros Leads. La recuperación usa las capacidades F13 y humanas
existentes. `inconnectLeadIntakeHistory` proporciona páginas de 30 ingresos
autorizados. La ficha presenta ingresos recientes e indicación comercial
de cliente Concretado con nueva solicitud.

El Fast `1797958800001` amplía el trigger FHT nativo y validación de configuración
para PHONES/EMAILS compuestos. Mantiene campos elegidos, OLD/NEW, actor real,
origen LEAD_CAPTURE o COMMERCIAL_RULE y atomicidad. La reserva de identidad
no depende de la selección opcional FHT. El operador reporta 19 campos activos
y revisión 7; la última evidencia versionada registraba 20 campos/revisión 5.
La selección viva quedó sin comprobar tras apagado. No se alteró configuración
FHT, Roles, miembros, Leads, Folios ni políticas del entorno.

## Validación y estado operativo

El repositorio se reconcilió mediante lecturas Git. HEAD y rama coinciden con
el baseline, el índice está vacío y las fuentes previas se conservaron.
Las 129 pruebas iniciales (9 suites) constan en conversación, pero la
evidencia temporal de /tmp no sobrevivió al reinicio Windows. La posterior
ejecución de 177 pruebas (15 suites, exit 0) tiene JSON, hashes, boot y recursos
persistidos bajo `.cache/inconnect-lir-20261222/`. Cuatro hashes ya habían
cambiado en la reanudación. Por los cambios del requerimiento posteriores se
ejecutó un alcance de 20 suites: **220 pruebas PASS**, exit 0
(`jest-resume.json`, log y recursos). Las pruebas nuevas de consulta y aviso,
y suites modificadas se ejecutaron selectivamente: **38 pruebas PASS en 5
suites** (`jest-delta.json` y exit 0). La suite F13 se amplió y aprobó sus
18 pruebas (`jest-f13-final.json`). Consolidando la última ejecución de cada
suite sin duplicar casos, el backend acredita **228 pruebas en 22 suites**.
Frontend: **27 pruebas PASS en 5 suites**
de CommercialPath, Folio adicional, modal CP-04, Context de Messaging y su
hook (`jest-front.json` y exit 0). Se conserva la evidencia adicional de
validaciones focalizadas con sus alcances, logs, salidas, hashes y recursos.

El typecheck backend acotado, con declaraciones ambientales, dos hilos y
GOMEMLIMIT 1400 MiB, terminó con exit 2 (`types-close-server.log`). Emitió 17 diagnósticos en archivos
ajenos al cambio, relativos a flags contables de Messaging y tipos de manejo
de excepciones. No emitió diagnósticos en los archivos REQ-LIR-001 de su
alcance. Se constató que `twenty-shared/src` define los flags ausentes en
`dist`. El typecheck frontend terminó con exit 2 (`types-resume-front.log`)
por cinco diagnósticos sobre `trapFocus` de Modal, incluido el llamado
preexistente de ContextPanel. La definición está en `twenty-ui/src` y falta
en el `.d.ts` compilado local. No se reconstruyeron dependencias ni se alteró
el checkout para silenciar los diagnósticos. El codegen frontend produjo el
documento tipado de la nueva superficie desde el SDL local explícito
(`codegen-resume.log`, exit 0), sin introspección en servidores.

El lint acotado de servidor y frontend inicialmente señaló imports duplicados
y convenciones preexistentes de estilo en archivos afectados. Se corrigieron
y el alcance corregido terminó con 0 avisos y 0 errores en ambos módulos
(`lint-server-delta.log`, `lint-front-delta.log`). Prettier verificó el alcance
y se corrigió el único archivo que requirió una pasada adicional. CommercialPath
aprobó nuevamente 2 pruebas tras ese ajuste de estilo y nombres.

**DEV-LOCAL-R1:** después de apagado no se encontraron listeners en los
puertos dedicados 55432, 56379, 33000 y 33001. Los directorios persistentes
siguen presentes. No se reiniciaron servicios; Fast y binding están sin
instalación/activación acreditadas. PG0/PG1, Stage C5 y exact-upgrade operativo
siguen bloqueados.

**PostgreSQL físico:** `lead-intake.postgres.spec.ts` contiene tres escenarios
con dos conexiones en una base vacía autónoma: unicidad de correo/reserva
histórica, Folio concurrente, rollback causal/replay. Alberto autorizó el
fixture físicamente independiente y sólo esta suite. La revisión automática
de permisos rechazó ejecutar `.cache/inconnect-lir-20261222/run-physical-01.sh`
al interpretar el aprovisionamiento y suite bajo el bloqueo PG0/PG1 de
AGENTS.md. No se inició clúster, ni se ejecutó la prueba ni se alteró DEV.
Se requiere evidencia física de esa suite y demás flujos integrados.
La suite de triggers y fuentes unitarias no acredita por sí sola la matriz
E2E completa de Common ORM.

## Cierre técnico del 22 de diciembre de 2026

Se reanudó el checkout anterior, preservando las validaciones acreditadas. El
directorio de evidencia de esta continuación es
`.cache/inconnect-lir-20261222/close-technical/`. Los checkpoints anteriores
describen el estado existente en aquel momento.

### Dependencias y validación de fuente

Se recompilaron primero twenty-shared (Vite, declaraciones con tsgo y
resolución de aliases) y luego twenty-ui (Vite). Todos los pasos terminaron
con exit 0. Las declaraciones actualizadas contienen los flags de Messaging
Costs/Pricing y `trapFocus`. Se conservaron los artefactos previos y sus hashes.
Se corrigieron los dos consumidores de la definición de Folio adicional que
faltaban en los widgets de relación. El typecheck completo del frontend con
la última interfaz de publicación aprobó con exit 0
(`identity-ui-full-front-types.exit`). El backend completo terminó con exit 2,
con tres diagnósticos en las siguientes fuentes idénticas a HEAD:

- `manual-pool/lead-pool-storage-layout.ts:134` y
  `inconnect-messaging-download-filename.ts:11` (`Object.hasOwn` y lib ES).
- `inconnect-messaging-attachment.controller.spec.ts:75` (mock de Express
  Request incompleto respecto a stream).

`baseline-type-proof.txt` acredita coincidencia SHA-256 de los tres archivos,
los tsconfig y el lockfile; `final-full-server-types.log` acredita el alcance
completo. No se observaron diagnósticos atribuibles a REQ-LIR-001. No se
alteró configuración TypeScript ni se suprimieron errores.

Se conserva el checkpoint de 255 pruebas (228 backend, 27 frontend). Las
regresiones justificadas posteriores aprobaron 120 pruebas backend en 6
suites, 6 frontend en 2 suites, la suite de hook de 2 pruebas tras su traslado
al directorio convencional y 2 pruebas de la solicitud autenticada de
publicación. Los JSON y los exit 0 están en `delta-jest`, `delta-front-jest`,
`delta-front-hook-final` e `identity-ui-jest`. Por última ejecución de cada
suite, contando el hook trasladado una sola vez, 297 pruebas backend en 24
suites y 31 frontend en 7 suites; total 328. Lint y formato del delta y de la
nueva UI de publicación aprobaron. No se repitieron las suites acreditadas
sin causa específica.

### Instalación y recuperación normal autorizadas

Se recuperaron los clústeres existentes PostgreSQL 55432 (identificador
7709558439011452493, base `twenty_inconnect_dev_local_r1`) y Redis 56379.
Se esperó la carga del AOF y se comprobó la identidad, manteniendo DB 15
para las colas. API y Vite del release anterior se recuperaron inicialmente
con su overlay privado real. Los consumidores, cron y recuperaciones de
proveedores permanecieron detenidos durante la ventana. Se comprobó que no
había efectos Voice, Messaging o Lead Capture en curso.

El catálogo de migraciones compilado acreditó las 182 legacy ya aplicadas,
el registro de los nuevos Fast y exactamente dos Fast pendientes. Se
revisaron DDL, índices, restricciones, identidad, atribución, elegibilidad de
FHT y compatibilidad de los comandos. En la ventana autorizada se obtuvo
`pg_dump -Fc` de la base dedicada, archivo
`install-window/dev-local-r1-before-lir.dump`, SHA-256
`d3e632563cb60bdfc0d4f8f05208710f68d49fc4eae5604a580fac8c6ae935d8`,
1,401,998 bytes; `pg_restore --list` aprobó (catálogo del respaldo, sin
restauración física). Tras verificar el destino se ejecutó exclusivamente:

```bash
node <release-lir-001>/server-dist/command/command.js run-instance-commands
```

Sin `--force` ni `--include-slow`. Exit 0. Tracking 210 → 214, ambos Fast
1797958800000 y 1797958800001 completos a nivel instancia y workspace,
intento 1. Ocho tablas nuevas vacías, catálogo y funciones verificados,
digest CRM previo idéntico y legacy sin cambios. Se otorgó SELECT/INSERT
en las ocho tablas y UPDATE limitado a `active`, `lastRetiredAt`,
`lastRetiredSource` de reserva y `resolvedAt` de revisión. Las comprobaciones
constan en `install-window/schema-verified.json`, `tracking-delta.json`,
`runtime-grants.*` y `official-fast-exit.json`. No hubo reset, borrado,
backfill arbitrario, migración de staging o ejecución de gates históricos.

Se publicó el release privado compilado `release-lir-001`, con API 33000 y
Vite 33001, salud 200 en `/healthz` y `/client-config` directa y por proxy.
El release anterior permanece disponible. La existencia de los Fast y el
release en ejecución acredita instalación normal de DEV-LOCAL-R1.

### Metadata, autoridad y configuración real

Se cotejaron los campos reales de Lead y Folio ISO, incluyendo PHONES,
EMAILS, DATE_TIME `fechaUi`, SELECT `tipo` Nuevo/Reingreso, NUMBER
`reingresos`, Owner, unidad, fuente Meta/WhatsApp/Externo, 17 mapeos vigentes
del formulario y atribución publicitaria. CP-04 tiene el par inicial
Pendiente de contactar / En la cola. Se encontraron 16 Leads (15 activos,
14 activos con contador nulo), 12 Folios (9 vinculados y 3 independientes),
sin grupos de identidad canónica duplicada ni contadores inválidos. El
contador nulo inicia en 1 en el primer reingreso LIR acreditado y produce
revisión si ya existe ledger que contradice esa ausencia. No se hizo backfill.
Las instantáneas nuevas se congelan al crear, sin recomputar Folios previos.

La selección FHT real revision 7 tiene 19 campos activos: adId, adName,
adSetId, adSetName, campaignId, campaignName, etapa, fase, fechaDeEntrada,
fechaUi, formId, formName, fuenteDeLeads, metaId, owner, pageId, pageName,
reingresos y tipo. Se propone añadir exclusivamente phone, correo, name y
giroDeLeadCapture por su relevancia al cambio de identidad y perfil. La
instalación del Fast agrega elegibilidad de los campos compuestos. La
selección y la captura real por Common ORM requieren evidencia posterior.

Con autorización específica se ampliaron sólo tres campos del principal
CREATE anterior (fechaUi, tipo y reingresos). Se creó el principal privado
credentialless INCONNECT Lead Reentry Automation y su Role distinto, sólo
READ/UPDATE Lead, 23 campos escribibles y Owner/unidad sólo legibles,
`allRecords` limitado a ese Role y sin CREATE/DELETE/transferencia. Se
reconciliaron los resultados de los primeros intentos sin duplicar el Role.
Se preservó el modo de autoridad DB `transition`, y se denegaron
explícitamente los permisos por defecto de 19 objetos de sistema en ese
Role. Se verificó que las demás políticas, permisos y targets se conservaron,
y se regeneró la caché con fencing de generación. `crm.assertReady` alcanzó
`LEAD_IDENTITY_AUTHORITY_NOT_READY` tras pasar las autoridades CREATE y
REENTRY. Se recargó sólo la API con un binding privado nuevo, F13 desactivado,
sin consumidores. Evidencias `activation/principal-provision-verified.json`
y `activation/runtime-with-binding.json`.

Con autorización específica se publicó la interfaz validada en el Vite
privado y se utilizó la sesión autenticada del CRM de Alberto. En Settings
Lead Capture se confirmó y ejecutó la solicitud oficial de publicación;
la UI indicó `Commercial intake identity authority published.`. La
inspección PostgreSQL estrictamente de lectura constató una configuración
de identidad, dos correos y siete teléfonos activos reservados, una
configuración de atribución Folio con 14 campos seleccionados y trigger
de identidad Lead y de atribución Folio habilitados. No se generaron
instantáneas retroactivas, eventos comerciales o revisiones de LIR.

También se guardó desde Settings > Data model > Leads > Field History la
selección aditiva autorizada, revisión 7 → 8, con los 19 campos originales
idénticos y los cuatro nuevos `correo`, `giroDeLeadCapture`, `name` y
`phone`; total 23 activos. La evidencia
`activation/authenticated-publication-verified.json` y su exit 0 comprueban
ambas operaciones y digest idéntico de Leads, Folios, recibos, Outbox,
conversaciones, mensajes, configuración de Messaging e historial FHT previo.
La captura real posterior por Common ORM debe acreditarse con registros
locales de prueba autorizados. F13 y consumidores permanecieron inactivos
durante las publicaciones.

### Seguridad y concurrencia física

La protección histórica de Messaging aplica el predicado SQL bajo la
autorización central de conversación y Record Access. Un mensaje inbound
posterior al retiro del teléfono o una reserva activa de otro Lead impide
lectura, envío y actividad de la conversación vinculada original. La revisión
explícita muestra datos de revisión sujetos a TRIAGE, permisos estándar y
Record Access, sin contenido de mensajes. F13 verifica bajo el lock común
antes de registrar revisión y conserva el vínculo y las conversaciones.
Las pruebas focalizadas acreditan la lógica; su ejecución física y el
historial real de Common ORM siguen pendientes.

La suite `lead-intake.postgres.spec.ts` fue ampliada a siete escenarios:
unicidad concurrente de correo y reserva histórica; instantánea Folio;
rollback y replay causal; aislamiento de conversación histórica antes y
después de revisión; dos recibos y replay concurrente con incremento;
lock compartido de Meta y WhatsApp; conflicto cruzado de teléfono/correo.
Estas pruebas físicas de fronteras SQL no cubren por sí solas toda la ruta
real Meta/F13/Common ORM. El fixture independiente `physical-01`, puerto
56543, base `inconnect_lir_fixture_req001`, emplearía dos conexiones propias
y ejecutaría sólo esa suite. La operación exacta rechazada fue iniciar el
script `.cache/inconnect-lir-20261222/run-physical-01.sh` que inicializa y
arranca el clúster aislado y ejecuta Jest. El aprobador automático indicó
que interpretaba AGENTS.md como prohibición de provisionar PostgreSQL
desechable y de ejecución física PG0/PG1. La autorización específica de
Alberto no despejó esa restricción efectiva. Se requiere revisión que
autorice expresamente el fixture y la suite REQ-LIR-001 diferenciándolos de
PG0/PG1, Stage C5 y exact-upgrade. No se ejecutará mientras subsista el
rechazo. No se ha acreditado concurrencia física.

Las operaciones normales de DEV-LOCAL-R1 anteriormente autorizadas y el
runner oficial de instalación tienen evidencia propia. Los gates históricos
siguen cerrados. Workers, cron, Voice outbound, recuperación de proveedores,
Messaging y Lead Capture asíncronos, y conectividad HTTPS externa requieren
verificación operacional específica. Las pruebas comerciales reales dependen
de la publicación, FHT, consumidores pertinentes y datos/acciones de prueba
autorizados.

### Verificación comercial controlada del 22 de diciembre (11:35 CDMX)

Alberto autorizó exactamente un Lead sintético y dos Folios, conservación
de las tres filas y recuperación sólo de los proxies locales. La sesión
humana autenticada del CRM creó `REQ-LIR-001 Prueba local`
(`506ff7fa-2c9f-4579-9364-d935ac51b7c9`), con fuente Externo - Referido,
Owner Admin DEV-LOCAL-R1 y teléfono reservado de ejemplo +1 202-555-0171.
Por la edición normal de la ficha añadió `lir-001-a@example.invalid`,
lo reemplazó por `lir-001-b@example.invalid` y reemplazó el teléfono
por +1 202-555-0172. La interfaz mostró historial de ambos cambios,
valores compuestos antes/después y actor humano.

Al abrir el proceso comercial apareció el error real de TypeORM
`Cannot get entity metadata for the given alias "intake"` en el orden de
la consulta raw del ledger. Se corrigieron exclusivamente los cuatro
identificadores SQL de ORDER BY en `lead-intake-reader.service.ts` y se
añadió una regresión con QueryBuilder real sin inicializar PostgreSQL. Se
conservaron las condiciones de permisos, workspace y Record Access, el
orden causal, la precisión de cursor y paginación. Tres pruebas del lector
PASS, lint 0, typecheck backend completo exit 2 con los tres diagnósticos
idénticos del baseline. El consolidado actualizado por última ejecución
de suite es 298 backend, 31 frontend, total 329. El frontend previo sigue
acreditado porque esta corrección sólo modificó el lector de servidor.

Con autorización específica se compiló sólo ese archivo mediante el
builder SWC de Nest y configuración del release. El diff del JS generado
acreditó exclusivamente el cambio revisado. Se guardaron JS/map previos
con hashes, recargó sólo API con el binding preservado, y salud directa y
por Vite 200. Evidencias `reader-real-builder-jest.json`,
`reader-hotfix-types.log`, `reader-hotfix-build.log` y
`reader-hotfix-runtime.json`. La ficha corrigió la indisponibilidad de
CP-04 y permitió ambas transiciones normales.

| Recorrido | Evidencia física local |
| --- | --- |
| Identidad manual | Dos reservas vigentes y dos retiradas del mismo UUID, teléfono y correo, con marcas de retiro |
| Historial FHT | 14 filas nuevas, fuentes MANUAL y COMMERCIAL_RULE, actor MEMBER y Owner inicial preservado |
| CP-04 | Pendiente de contactar / En la cola → Intento de contacto / En espera de respuesta → Concretado / Con Folio ISO, con dos transiciones aplicadas |
| Folio vinculado | ISO-900171, `b3d9faa1-3589-4780-a8b1-bcb1b30a67ad`, creado en la segunda transición; vínculo al Lead y snapshot con fuente EXTERNO_REFERIDO visible en CRM |
| Folio sin Lead | ISO-900172, `18d2cb95-aed9-4819-b10b-ea84732f24cb`, alta ordinaria sin enlace; snapshot vacío, UI `No attribution available.` |
| Conservación | Digests idénticos de todas las filas preexistentes de Lead/Folio, historial, recibos, outbox, configuración y conversaciones/mensajes de Messaging, excluyendo sólo las tres filas sintéticas y su historial autorizado |

La inspección `synthetic-crm/verified.json` acredita exit 0, revisión FHT 8
con 23 campos, dos snapshots, cero eventos o revisiones LIR. La metadata
real de Folio no tiene campo Owner; el Lead conserva su Owner y la prueba
no acredita una asignación independiente de Owner en Folio hasta que esa
configuración exista y se autorice. La creación manual del Lead conserva
Fecha IU y contador nulos: las obligaciones de Fecha IU real, contador,
reingreso y atribución de campaña corresponden a eventos comerciales Meta
o WhatsApp admitidos, aún pendientes. No se fabricó evento ni conversión de
campaña ni se envió comunicación alguna.

Se recuperaron los tres Nginx existentes, Voice 34080, Messaging 34081 y
Lead Capture 34083, todos loopback, usando los filtros preservados. Se
reconciliaron el PID vacío de `nginx -t` y el primer comprobador de HTTP,
con evidencia separada. Dieciséis checks locales PASS, incluidos métodos,
query/sufijos/host no permitidos, firma/challenge inválidos y denegación de
exposición de rutas privadas; API y Vite HTTP 200. Evidencia
`local-proxy-recovery/checks.json` y `local-proxy-recovery.exit`. No se
levantaron túneles HTTPS, consumidores, cron o recuperaciones de proveedor;
conectividad pública permanece pendiente según autorización. La prueba
controlada es una comprobación operacional puntual de CRM y Common ORM.
No acredita las carreras físicas REQ-LIR-001 ni la aceptación comercial
completa de reingreso de Meta, F13 o Messaging.

## Recorridos pendientes de aceptación

Guion histórico definido antes de la aceptación comercial del 22 de diciembre.
El estado vigente y el único cierre indispensable se documentan en la
resolución focal al final de este contrato.

Una vez autorizado e instalado DEV-LOCAL-R1 y confirmada la configuración real:

- Meta A/B/redelivery B/C; Fecha IU, contador, perfil, datos inválidos,
  evento tardío, Owner activo/inactivo y Concretado.
- Teléfonos MX/internacionales, cambios de teléfono y correo, identidad histórica,
  conflicto A/B, eliminado y denegaciones de workspace/actor/campo.
- Meta/F13 simultáneos, ambos órdenes, receipt duplicado/concurrente, correo
  exclusivo, cambios cruzados, CRUD/import concurrente, rollback y recuperación.
- Folios campañas B y C, Getnet sin publicidad, Folio sin Lead, folio concurrente
  con reingreso, Owner independiente e inmutabilidad.
- Messaging con histórico intacto y aviso, vínculo autorizado de nuevo número,
  sin efecto ficticio de transporte y atención.
- Cotejar selección FHT real y proponer campos concretos que falten.

### Guion comercial en el CRM

Estos recorridos se ejecutan con registros de prueba identificados por el
operador en DEV-LOCAL-R1, una vez publicada la autoridad, comprobados sus
gates de activación y habilitados únicamente los consumidores autorizados.
Las solicitudes Meta reales las genera Alberto con el formulario de prueba
activo. Las interacciones WhatsApp reales las inicia Alberto desde números
controlados; Codex no envía comunicaciones ni inventa recepción de proveedor.

| Paso | Modalidad | Comprobación observable |
| --- | --- | --- |
| 1. Lead nuevo desde Meta | Alberto, Meta | Teléfono sin reserva, alta única, Tipo Nuevo, contador 0, Fuente Meta, Owner y par inicial |
| 2. Reingreso por mismo teléfono | Alberto, Meta | Mismo UUID, Tipo Reingreso, otro recibo, contador +1 |
| 3. Actualización de correo | Alberto, Meta | Mismo teléfono con correo válido nuevo, reserva histórica anterior, perfil e historial autorizados |
| 4. Actualización de teléfono por correo | Alberto, Meta | Correo vigente, teléfono nuevo, mismo Lead, número anterior retirado |
| 5. Conservación de Owner | Local + Meta | Owner antes/después idéntico, sin transferir Folios o relaciones |
| 6. Pendiente de contactar / En la cola | Local + Meta | Cambiar únicamente el Lead de prueba a etapa no final; el reingreso más reciente aplica CP-04 |
| 7. Cliente concretado | Local + Meta | Concretado conserva etapa/fase, Owner y Folios tras la nueva solicitud |
| 8. Fecha IU real | Alberto, Meta | Compara timestamp firmado/Graph con `fechaUi` y procedencia del evento |
| 9. Contador | Local + Meta | Primer y siguientes reingresos; redelivery de la misma solicitud no incrementa; legacy nulo inicia en 1 al primer evento LIR |
| 10. FHT | Local + Meta | Selección aprobada, cambios reales de teléfono/correo, perfil, etapa/fase y actor/origen vía Common ORM |
| 11. Historial comercial | Local | Ficha e historial paginado con clasificación y orden causal de cada solicitud, sin revelar otras filas |
| 12. Primer Folio ISO | Local | Creación desde la acción dedicada, snapshot de atribución vigente y Owner independiente |
| 13. Segundo Folio tras nueva campaña | Local + Meta | El segundo snapshot corresponde a la nueva atribución y el primero sigue intacto |
| 14. Folio sin Lead | Local | Se crea con atribución vacía, sin enlazarse por búsqueda automática ni recalcular al editar relación |
| 15. Conversación histórica | Alberto, Meta/WhatsApp | Aviso de teléfono retirado mientras no llega tráfico posterior; una nueva entrada en el número retirado queda sujeta a revisión y protección SQL sin modificar mensajes ni vínculo histórico |
| 16. WhatsApp ordinario | Alberto, WhatsApp | Comunicación sobre número vigente de Lead existente, sin alterar Fecha IU, Tipo, contador o etapa/fase |
| 17. Conflictos | Local + Meta/WhatsApp | Dos Leads de prueba con identidades distintas; combinación conflictiva o fuente histórica sola produce revisión, sin fusión ni modificación cruzada |

Los recorridos locales de Folio, historial, permisos y cambio manual de
identidad son posibles con datos sintéticos expresamente autorizados. La
clasificación de solicitudes comerciales auténticas requiere admisión de un
evento de origen y el tratamiento autorizado del worker. Las pruebas
concurrentes físicas del ledger/triggers y los recorridos integrados con
Common ORM, Meta y F13 conservan su propia obligación de evidencia.

Archivos principales: `engine/core-modules/inconnect-lead-intake/`, los dos
Fast nuevos en `database/commands/upgrade-version-command/2-32/`, util de
identidad telefónica, módulos Lead Capture, CP-04, FHT y Messaging con
sus pruebas, superficies frontend comerciales y de context, y codegen
local. Los cambios de terceros permanecen en el worktree. Alberto realiza
toda escritura Git después de revisar la entrega y sus límites.

El inventario del checkpoint anterior de REQ-LIR-001 contiene 61 archivos (42 versionados
modificados y 19 nuevos) en `.cache/inconnect-lir-20261222/git-paths-req-lir-001.txt`,
con hashes `source-close.sha256`. Las salidas `git-close-status.txt`,
`git-close-diff-stat.txt`, `git-close-index-stat.txt` y `git-close-identity.txt`
conservan el estado real. `git diff --check` y la comprobación de links e
integridad de los 61 archivos cerraron con exit 0. A las 16:13:35 UTC del
22 de diciembre tampoco existía directorio `physical-01` ni listeners en los
cuatro puertos dedicados y el puerto previsto del fixture.

El inventario actualizado del cierre técnico contiene 69 archivos (48
versionados modificados y 21 nuevos), bajo `close-technical/` con los mismos
nombres de inventario, hashes y salidas Git. `validation-inventory.json`
conserva la procedencia de cada suite consolidada. El índice está vacío,
HEAD y rama son los esperados y no se hicieron escrituras Git.

## Cierre de aceptación integrada · 22 de diciembre de 2026

Alberto aceptó los 329 tests unitarios (298 backend, 31 frontend), los 14
registros FHT, dos transiciones CP-04, los dos Folios sintéticos y los 16
checks locales anteriores. Se conservan las evidencias de fuente y ejecución.
Frontend typecheck completo exit 0; backend exit 2 con tres diagnósticos
preexistentes acreditados en archivos idénticos a HEAD. No se repitieron
suites ni compilaciones durante esta reconciliación. REQ-LIR-001 continúa
pendiente de aceptación integral y autorización de versionado.

### Propiedad independiente de Folio ISO

El [contrato de seguridad](INCONNECT_SECURITY_CONTRACT.md#folio-iso) exigía
Owner independiente, Mandatory Owner, default `self` y Record Access por Role.
La metadata real carecía de relación Owner. Los campos `createdBy` y
`updatedBy` eran Actor de auditoría, sin autoridad de propiedad. La revisión
7 de Record Access gestionaba Lead solamente. Ejecutivo y Coordinador tenían
permisos estándar de lectura y actualización de Folio, sujetos a sus permisos
de campo, pero sin los predicados adicionales por propiedad/equipo. En este
workspace ninguno de esos dos Roles tenía usuario asignado; Supervisor y
Admin sí. El riesgo de acceso al asignar usuarios era real.

Con autorización explícita se creó el respaldo dedicado
`integrated-acceptance/dev-local-r1-before-folio-owner.dump` (formato custom,
1.465.193 bytes, 1.760 entradas verificadas con `pg_restore --list`, SHA256
`3667cff39d4d5d2534525151c76bf9ec8f634835b9498e951a91cb047e6a388c`). La
acción oficial de metadata creó una sola relación Many-to-One `owner` de
Folio a Workspace Member, con inversa `ownedFolios`. La columna física
`ownerId` existe, el rechazo de nulo corresponde a Owner Integrity mediante
Common ORM. Por decisión comercial explícita de Alberto se asignaron los
13 Folios activos al Admin activo y asignable que figuraba como creador
histórico. El Folio eliminado lógicamente mantuvo íntegra su fila anterior e
`ownerId` nulo; su eventual recuperación requiere revisión de Owner. La
comparación del respaldo con SELECT confirma que las columnas de negocio de
los 14 Folios se conservaron, aparte del Owner nuevo y la auditoría de edición
de los activos.

El servicio oficial publicó Record Access revisión 8, dos objetos gestionados
y 11 policies, preservando las siete de Lead y los digests de Roles y permisos
estándar. La caché fue recomputada con la generación vigente en modo
`transition`. Las cuatro policies Folio son las siguientes, con Owner
obligatorio y default `self` en todos los casos.

| Role | Scope | Create | Transfer |
| --- | --- | --- | --- |
| Ejecutivo INCONNECT | `ownRecords` | `defaultOwner` | Denegada |
| Coordinador INCONNECT | `ownAndTeamRecords` | `defaultOwner` | Denegada |
| Supervisor INCONNECT | `allRecords` | Estándar | Estándar |
| Admin | `allRecords` | Estándar | Estándar |

Los permisos estándar de objeto y campo siguen siendo vinculantes. CP-04
omite Owner al crear el Folio. Con una autorización adicional específica se
creó exactamente un Folio sintético desde la acción habitual del CRM,
ISO-900173 (`ae04524c-4e98-44a2-a7f6-304e0615d5d8`), omitiendo Lead y Owner.
La ficha mostró Admin DEV-LOCAL-R1 como Owner y PostgreSQL confirmó el Owner
igual a createdByWorkspaceMemberId, procedencia MANUAL, Lead nulo e
instantánea de atribución vacía. 15 Folios físicos (14 activos con Owner,
uno eliminado lógico preservado), 17 Leads, tres snapshots y cero entradas
o revisiones LIR. Los dos snapshots anteriores son exactamente iguales y
los 14 Folios anteriores conservan sus columnas de negocio según el respaldo.
La configuración, permisos estándar, generación y default real Admin están
acreditados. Las sesiones autenticadas de Ejecutivo/Coordinador requieren
identidades de prueba autorizadas por separado. No se asignaron Roles ni se
transfirió el Owner de Lead. La verificación contra evidencia anterior conserva
exactamente el Lead sintético, cuatro reservas, 14 entradas FHT y dos
transiciones; FHT revisión 8 con 23 campos. Evidencias
`folio-self-default-verified.json`, `folio-owner-before-metadata.json`,
`folio-owner-assignment-verified.json`, `folio-owner-policy-verified.json`
y `preservation-after-owner/exact-comparison.json` bajo
`close-technical/integrated-acceptance/`.

### Recuperación operativa autorizada

PostgreSQL 55432, Redis 56379 DB15, API 33000 y Vite 33001 dedicados;
proxies anteriores Voice 34080, Messaging 34081 y Lead Capture 34083.
Se autorizó exclusivamente webhook y el Named Tunnel habitual `twenty-dev`.
Se revalidaron cuatro trabajos de webhook (313 `folio.created`, 314–316
metadata de la relación, índice y vista) con cero destinos webhook activos.
Los cuatro terminaron correctamente. La primera comprobación del contador
acumulado falló debido a la retención normal de seis completados antiguos;
se reconciliaron los cuatro por ID/log, sin reenviarlos, y se recuperó el único
worker `webhook-queue` del release financiero previo en Redis DB15. Cero
fallidos y pendientes; el cron y Lead Capture conservan sus colas previas.

El launcher oficial `inconnect-dev-local-start.py --meta` restauró el mismo
Named Tunnel. El primer intento terminó con error y la comprobación inmediata
del segundo encontró una discrepancia transitoria de identidad de proceso.
Se verificaron después PID 108625, binario, argumentos y directorio exactos,
`/ready` de métricas loopback 34082 y challenge vacío HTTPS de Messaging
HTTP 403 con el launcher `--meta --verificar`, exit 0. Seis comprobaciones
HTTPS adicionales exit 0, Voice 403 en callback sin firma y 404 en health
privado, Lead Capture 403 challenge vacío/400 POST sin firma válida y 404
para health y GraphQL. Sin cambios de Cloudflare ni comunicaciones de prueba.

Después del restablecimiento se recibió un inbound normal a las 12:13:21
hora local: una Conversation nueva no vinculada, un Message INBOUND y un
recibo procesado. La comparación con el respaldo demuestra que todas las
filas preexistentes de las tres tablas de Messaging son idénticas. No hubo
ningún ingreso comercial LIR ni cambio a los Leads/Folios, FHT o reservas
sintéticos. Es evidencia puntual del receptor normal con F13 deshabilitado;
los recorridos de teléfono reasignado y Lead existente siguen pendientes.

Quedan diferidos por decisión expresa del operador los consumidores
`cron-queue` e `inconnect-lead-capture-queue`. Los jobs recurrentes vencidos
son recuperación Outbox de Messaging (cada minuto), costos financieros
(cada hora), y recuperación de Meta Lead Capture (cada minuto). Se conservaron
los trabajos/planes BullMQ: 2 delayed y 2 repeat en cron, 1 delayed y 1 repeat
en Lead Capture, cero consumidores en ambas colas. La recuperación ordinaria
de éstos requiere autorización para su efecto: consultas de costos Twilio y
actualización del ledger financiero, eventual conciliación de recibos y
consultas Graph de formularios Meta con posibles altas/reingresos por Common
ORM. Previo a iniciar cada worker se debe revalidar la cola y efectos en
curso, usar el release financiero instalado para cron cuando se autorice y
release LIR para Lead Capture, DB15 exclusivamente, preservar la programación
existente y mantener carga histórica, cron registration, Voice outbound,
grabación/recovery y F13 deshabilitados según alcance. No se autoriza activar
F13 ni ejecutar comunicaciones externas. Evidencia bajo
`integrated-acceptance/`: `webhook-only-preflight-first.json`,
`webhook-only-worker.log`, `webhook-only-verified.json`, `tunnel-meta-verify.log`,
`https-public-checks.json`, `messaging-normal-ingress-reconciliation.json`.

### Concurrencia física y revisión necesaria

La autorización específica de Alberto al fixture aislado quedó sin ejecución
por rechazo de la revisión automática. AGENTS.md obliga a autorización por
acción de PostgreSQL y mantiene bloqueados PG0/PG1, Stage C5 y exact-upgrade.
El aprobador interpretó el arranque del fixture específico como alcance
bloqueado; conservar literalmente su rechazo en `physical-review-blocked.md`.
La siguiente operación concreta requiere revisión legítima favorable de la
herramienta para el fixture LIR, además de la autorización de Alberto ya
otorgada. No se debe reintentar por una ruta alternativa.

- Destino `physical-01/pgdata` y socket privado en
  `.cache/inconnect-lir-20261222/`, loopback 56543, base
  `inconnect_lir_fixture_req001`, admin exclusivo; datos sintéticos, clúster
  PostgreSQL 18 con `system_identifier` distinto y comprobación de directorio,
  puerto y base. El script sometido emplea `initdb --auth=trust` en ese clúster
  loopback; todo ajuste de autenticación o aislamiento que el revisor exija
  debe quedar explícitamente revisado antes de ejecutar.
- Comando exacto rechazado `bash .cache/inconnect-lir-20261222/run-physical-01.sh`.
  Preflight y hashes, `initdb`, `pg_ctl ... -w start`, `createdb` privado,
  variable `INCONNECT_LIR_PHYSICAL_FIXTURE_URL` para la suite, Jest
  `--runInBand --runTestsByPath src/engine/core-modules/inconnect-lead-intake/lead-intake.postgres.spec.ts`
  con resultado JSON, límite 120 s, heap 768 MiB, buffers 64 MiB y 12 conexiones.
  `trap` detiene únicamente ese clúster al terminar y conserva logs, hashes,
  resultados JSON y almacenamiento para recuperación. Nunca usar DEV-LOCAL-R1 como
  fixture ni tocar otros clústeres. La instalación normal de DEV-LOCAL-R1 es
  independiente de la revisión específicamente bloqueada.
- Los siete casos de SQL real de la suite ejercitan DDL, locks, triggers,
  reservas e identidad histórica, ledger, incremento/rollback y atribución.
  La matriz completa requiere además dos formularios simultáneos, mismo
  formulario concurrente, Meta/WhatsApp, correo concurrente, cambios cruzados
  teléfono/correo, conflictos de Leads, rollback/reintento e instantánea de
  Folio concurrente mediante las autoridades y transacciones reales del
  pipeline y Common ORM. No existe un PASS físico en este checkpoint.

### Aceptación del pipeline automatizado

Los recorridos previos de Common ORM están acreditados y se conservan. La
aceptación automatizada requiere un evento Meta/WhatsApp válido procesado por
el pipeline y sus efectos verificables, con datos expresamente autorizados.
El formulario Meta de prueba activo tiene 17 mapeos; Alberto puede generar
solicitudes reales allí, cuando autorice recuperar el worker de Lead Capture.
Usar sólo identidades sintéticas reservadas para Meta y un número propio de
Alberto para los mensajes reales WhatsApp. Los casos de reenvío autenticado
de una notificación existente requieren autorización separada, secreto de
firma privado y `leadgenId` real de prueba; el worker debe consultar el evento
real y su timestamp de origen. No insertar artificialmente ledger o recibos.

| Evento controlado | Modalidad y oráculo de aceptación |
| --- | --- |
| Meta A, identidad nueva | Alberto genera formulario de prueba, UUID nuevo único, Tipo Nuevo, contador 0, Fecha IU de Graph, atribución y Owner de alta |
| Meta B, mismo teléfono, correo nuevo | `leadgenId` distinto; mismo Lead/Owner, contador +1, Tipo Reingreso, reserva de correo anterior retirada y FHT |
| Meta C, correo vigente, teléfono nuevo | Mismo Lead, reserva anterior retirada, CP-04 Pendiente/En la cola si procede; conversación histórica conservada, aviso al propietario autorizado |
| Meta D sobre cliente concretado sintético | Nueva solicitud sobre Lead autorizado; Concretado/Con Folio ISO y Owner permanecen, contador y Fecha IU avanzan, aviso comercial `A converted customer submitted a new commercial request.` en ficha sólo para usuarios con acceso |
| Redelivery de B | Replay de notificación real autenticada o herramienta Meta de Alberto; mismo idempotency key y resultado, sin segundo incremento ni Folio mutable |
| Evento tardío / fuera de orden | Fixture permitido o dos solicitudes reales con recepción controlada; ledger conserva las dos procedencias, la proyección más reciente no retrocede, incrementos sin pérdida |
| Meta y WhatsApp simultáneos | Fixture PostgreSQL del pipeline autorizado, además de integración real dirigida por Alberto; serialización misma identidad, un Lead y atribución correcta en ambos órdenes. F13 requiere autorización y readiness específicos |
| WhatsApp ordinario | Alberto inicia mensajes desde número controlado vigente; conversación y recibo se conservan, sin efecto LIR comercial. El inbound espontáneo acreditado fue no vinculado con F13 deshabilitado |
| Número retirado/conflicto | Dos Leads sintéticos previamente autorizados y evento/WhatsApp real controlado; tráfico posterior no se expone por vínculo histórico, revisión autorizada, sin reasignación automática |
| Folios históricos | Crear Folio tras campaña inicial y otro tras campaña nueva mediante la acción CRM autorizada; snapshots respectivos e independientes, Owner por creador, Folio anterior idéntico |

La recuperación de webhook/HTTPS permite comprobar receptor y rutas con
rechazos inocuos. La autorización para activar el worker de Meta y los datos
de aceptación nuevos, para autenticar redeliveries y para probar F13/WhatsApp
queda pendiente; cron y Lead Capture se difirieron expresamente. No se
ejecutó el pipeline automatizado de reingreso en esta ventana. Tampoco se
habilitó F13 ni se levantaron gates históricos. El requisito sigue instalado,
con autoridad publicada y recuperación operacional parcial; su aceptación
integrada y la concurrencia física siguen abiertas.

## Continuación de aceptación · 22 de diciembre de 2026

Alberto aceptó la remediación de Owner, revisiones Record Access/FHT 8 y las
329 pruebas acreditadas. La revisión automática del fixture sigue bloqueada;
no hay mecanismo independiente de apelación de ejecución disponible en esta
sesión. Se preserva el rechazo y el comando original, sin reintento. La
operación concreta y el escenario mínimo de usuarios de Folio están en
`close-technical/final-acceptance/review-and-human-acceptance.md`. Se requieren
dos identidades humanas activas separadas (Roles Ejecutivo y Coordinador
existentes), equipo de prueba con sus dos membresías, Folio propio por
identidad y el sintético Admin como registro fuera de equipo. No se modificó
ninguna configuración de Roles/membresías. Los Roles actuales de Admin y
Supervisor del equipo Voice V2.1 — DEV son independientes de sus memberships
COORDINATOR y EXECUTIVE; no acreditan las policies de los Roles comerciales.

### Recuperación Lead Capture y primer ingreso automatizado real

Al inicio había tres recibos finalizados, cero pendientes o leases, un único
formulario activo/suscrito (revisión 5, 17 mapeos, unidad NORMAL y Owner
fijo Admin) con recuperación vencida desde 21/12 17:30:01 CDMX. Alberto
autorizó explícitamente el worker `inconnect-lead-capture-queue` DB15 y la
conciliación Graph de este formulario, además de las pruebas Meta sintéticas.
Se verificó la misma configuración y custodia que la API y se arrancó el
release LIR existente, PID 111354. La primera conciliación avanzó a 22/12
12:28:48 sin descubrir recibos nuevos, página SUBSCRIBED, sin error. Cron,
carga histórica, F13 y Voice outbound permanecen desactivados. Se respetó el
único job recurrente existente. Alberto generó manualmente desde Meta la
solicitud A `Prueba LIR A`, teléfono `+12025550147`, correo `lir.a@example.com`,
giro Abarrotes, comprobadas identidades libres antes del envío. La recuperación
real admitió Meta ID `2348213682625916` con tiempo de origen 12:39:04 CDMX y
recibo `60ff2f95-6c9c-4e83-8c44-10cbc7276841` a las 12:40:00.

El primer intento quedó ERROR `META_RESPONSE_INVALID`. Con autorización se
consultó exclusivamente A por Graph mediante el lector real. HTTP 200 y las
cuatro respuestas válidas coincidían con el envío; el marcador adicional
`{ "name": "inbox_url" }` carecía de `values`. Se corrigió únicamente el
esquema Graph para admitir y retirar ese marcador específico, manteniendo la
validación estricta de las respuestas comerciales y de las entradas con
valores. Se añadió la regresión a `lead-capture.spec.ts`; 14/14 en la suite
focalizada (antes 13), consolidado 330 (299 backend, 31 frontend), manteniendo
la evidencia aceptada de las 329 anteriores. Prettier y typecheck focalizado
del lector y su contrato `LeadCaptureAnswers` exit 0. Typecheck completo
backend reintentado con recursos acotados: timeout exit 124, sin diagnósticos;
no es PASS. Los tres diagnósticos preexistentes del último typecheck completo
que terminó (exit 2) siguen documentados. Se compiló SWC sólo el lector, se
verificó el diff de JS y, con nueva autorización, se respaldaron JS/sourcemap,
se detuvo sólo Lead Capture y se publicó/reinició el worker PID 114304.
API, Vite y webhook conservaron sus procesos. Cron/F13 permanecen diferidos.

Mediante Settings → Lead Capture → History se reintentó únicamente A sin
cambiar la revisión 5. A las 12:49:00 CDMX el worker real concluyó CREATED,
dos intentos en el mismo recibo y un único Outbox CREATED. Se creó el UUID
`e3f39e0b-ce28-471d-ab62-3c4c23b278d9`, Tipo Nuevo, contador 0, Fecha IU
12:39:04 de origen Meta, Owner Admin, Pendiente de contactar / En la cola,
fuente META, giro Abarrotes, teléfono/correo y dos reservas activas. El
ledger tiene un evento NEW con `SUBMITTED_AT`, `profileApplied=true`,
atribución AVAILABLE y aplicada, Meta orgánico sin campaña/ad set/ad
disponibles, IDs de página/formulario/lead y tiempo reales. FHT registró 16
entradas del alta, origen LEAD_CAPTURE. La evidencia real está en
`final-acceptance/observations/20261222T184915227654Z/`, diagnóstico
`meta-test-slot-diagnose-A.json`, prueba `meta-a-regression.json`, tipo
`meta-a-scoped-types.exit`/`meta-a-types.exit`, publicación
`meta-a-hotfix-published.json`. Meta A acredita ingreso NEW real; la aceptación
de reingresos, duplicados, orden fuera de orden, conflictos, aviso a
concretados y WhatsApp/F13 continúa pendiente de sus recorridos autorizados.

Con autorización específica se reprodujo dos veces la notificación auténtica
de A mediante HMAC en memoria y proxy local 34083, sin llamada externa.
Ambos POST devolvieron HTTP 200; duplicados 0→2, dos intentos de procesamiento
sin cambio, mismo recibo, Lead (digest de fila íntegro), ledger, FHT y
Outbox idénticos. Evidencia `final-acceptance/meta-a-duplicate-verified.json`.
El primer ingreso y los duplicados técnicos están acreditados. La acción
CP-04 de A, fuente Meta, exige una llamada de al menos 10 s o dos cortas
desde la etapa inicial. No se encontraron llamadas y el guardado permaneció
deshabilitado. Se canceló el diálogo. B deberá reusar el teléfono A y correo
libre `lir.b@example.com`; C deberá reusar el correo B y teléfono distinto
libre `+12025550148`. Para probar la transición automatizada desde un par
distinto sin llamadas, Alberto autorizó un Lead de control creado por el
CRM como Externo–Referido, con su exención CP-04 vigente y Owner Supervisor
distinto del Owner de alta del formulario. `Prueba LIR CP04`
(`af745c2e-e91e-44a8-8259-ad9fcd0ad66c`), +12025550149,
`lir.cp04@example.com`, unidad NORMAL, Source EXTERNO_REFERIDO, Owner
Supervisor `Voice Test`, Tipo Nuevo, contador y Fecha IU aún nulos. Se aplicó
la transición manual real `81240f08-b876-4d7f-ac99-2020a2b44828` a Intento de
contacto / En espera de respuesta (13:01:28 CDMX). Confirmado físicamente en
`final-acceptance/cp04-test-control-before-meta.json`. Se completó Normal en
la celda del mismo Lead tras constatar que el formulario rápido dejaba unidad
nula. No se cambiaron reglas, gates ni datos de A. El control está preparado
para su reingreso Meta auténtico, cuya evidencia de reset y preservación de
Owner Supervisor sigue pendiente.

El control concretado `REQ-LIR-001 Prueba local` también quedó preparado,
por autorización específica, completando exclusivamente unidad NORMAL en
su celda CRM. Se acreditó en lectura su teléfono +12025550172, correo
`lir-001-b@example.invalid`, Owner Admin, fuente EXTERNO_REFERIDO,
Concretado / Con Folio ISO, contador y Fecha IU nulos aún, y el snapshot de
ISO-900171 idéntico al anterior. Evidencia
`final-acceptance/converted-test-control-before-meta.json`. Próxima solicitud
Meta auténtica sobre esta identidad permitirá observar el aviso comercial,
contador, timestamp y atribución manteniendo el estado final. El Folio
posterior requerirá autorización específica y distinguirá las dos
instantáneas del mismo Lead por su momento de creación. La herramienta de
prueba Meta envía solicitudes orgánicas; una prueba publicitaria con IDs de
campañas distintas requiere eventos que Meta realmente atribuya a anuncios.

### Meta B · reingreso por teléfono y cambio de correo

Alberto envió manualmente B, Meta ID `29559575120373478`, tiempo de origen
13:17:31 CDMX. Recuperado y procesado por el worker real a las 13:21:01,
recibo `639dc93a-e2f4-4834-acc1-9ac35fd0b4fd`, primer intento REENTRY,
un Outbox REENTRY y mismo UUID del Lead A. Owner Admin conservado, Tipo
Reingreso, contador de 0 a 1, Fecha IU 13:17:31, nombre Prueba LIR B, giro
Restaurante, nuevo correo `lir.b@example.com`; teléfono vigente idéntico
`+12025550147`. La reserva anterior `lir.a@example.com` se retiró y permanece
asociada históricamente al mismo Lead. El par inicial se mantuvo y el nuevo
ledger REENTRY tiene `profileApplied=true`, atribución orgánica AVAILABLE.
Las siete entradas nuevas de FHT son contador, Meta ID, correo, Fecha IU,
Tipo, nombre y giro, todas con origen LEAD_CAPTURE. La evidencia persistente
está en `final-acceptance/observations/20261222T192102894220Z/`. Se acredita
el reingreso automático por teléfono y cambio de correo, contador, Owner,
historial y atribución de solicitud. C deberá conservar el correo B y
usar teléfono nuevo `+12025550148` para comprobar la otra vía de identidad.

### Meta C · reingreso por correo y actualización de teléfono

Solicitud C enviada manualmente por Alberto, Meta ID `2237141120348646`,
origen 13:28:24 CDMX, admitida por recuperación a 13:33:00 y aplicada a
13:33:02. Recibo `f081602f-f057-472f-bdf9-f347a180e6cb`, REENTRY/Outbox REENTRY
en un intento. A/B/C conservan un solo Lead físico, UUID
`e3f39e0b-ce28-471d-ab62-3c4c23b278d9` (comparación de todas las identidades
primarias, incluyendo eliminados), misma fecha de creación y Owner Admin.
Nombre Prueba LIR C, giro Papelería, teléfono +12025550148, correo
`lir.b@example.com`, Tipo Reingreso, contador 2, Fecha IU 13:28:24, etapa/fase
iniciales. Las cuatro reservas pertenecen al mismo UUID: correo A y teléfono
A históricos retirados (`LEAD_CAPTURE`), correo B y teléfono C vigentes.
El ledger auténtico contiene NEW, REENTRY, REENTRY, tres IDs Meta diferentes
y proyecciones aplicadas. FHT tiene 29 filas acumuladas del Lead, con
teléfono anterior/nuevo, historial de contador 0→1→2 y una sola entrada Owner
del alta. Evidencia `final-acceptance/meta-c-chain-verified.json`, exit 0 y
`observations/20261222T193326428790Z/`. La prueba de reingreso por correo,
actualización de teléfono, reserva persistente y ausencia de duplicación
queda acreditada. Continúa pendiente el reingreso del control CP04 desde
Intento de contacto, después el concretado y conflictos/Messaging.

### Meta CP04 · retorno comercial y Owner diferente

Alberto envió la solicitud sobre el control Externo–Referido, Meta ID
`1478693003812641`, origen 13:41:07 CDMX. El worker la recuperó a 13:45:00
y concluyó REENTRY, primer intento, recibo
`515dc8b9-71da-4949-bea2-7f3721c42d30` y un Outbox REENTRY. Sobre el mismo
UUID `af745c2e-e91e-44a8-8259-ad9fcd0ad66c` se aplicó la transición
automática Intento de contacto / En espera de respuesta → Pendiente de
contactar / En la cola. FHT registra ambos cambios reales LEAD_CAPTURE
a 13:45:01. Contador de nulo a 1, Tipo Reingreso, Fecha IU 13:41:07, fuente
META y unidad NORMAL. El Owner Supervisor `Voice Test` permaneció
`b63d41b5-73e7-4191-928d-d2ba2b69602c` pese al Owner fijo Admin del formulario;
FHT de Owner registra únicamente la asignación inicial. El resultado
confirma la ejecución real de CP-04 en reingreso y la conservación de Owner
diferente, sin comunicaciones de prueba ni cambios de reglas. Evidencia
`final-acceptance/cp04-auto-reentry-verified.json`, exit 0 y
`observations/20261222T194535067704Z/`. Pendiente reingreso de concretado.

### Automatización de los tests restantes mediante Graph

El operador autorizó pruebas sintéticas consecutivas sobre el único
formulario DEV, y retirar en Meta exclusivamente tests sintéticos cuya
evidencia y procesamiento local estén completos cuando se requiera liberar
la plaza. Exigió verificar previamente que Salesforce no reciba registros
indeseados. La consulta autenticada a `subscribed_apps` devolvió sólo la app
Twenty DEV con `leadgen`. Sin embargo, el diagnóstico de Meta Lead Ads
Testing Tool para la misma página muestra también Salesforce Lead Capture
(`189098191448990`), con el estado «Esta app no tiene problemas.». El
contrato Lead Capture del 18/12 acredita su suscripción preexistente. No se
encontró evidencia de una exclusión efectiva del formulario DEV para
Salesforce. El GET `test_leads` confirmó la plaza ocupada por el test
sintético anterior `2586147438538272` (18/12, recibo REENTRY finalizado).
Se conservaron la plaza y los registros. No se ejecutaron nuevas creaciones
ni eliminaciones en Meta, ni se cambió su configuración. Para reanudar se
requiere evidencia específica de exclusión o comportamiento seguro con esos
tests, conforme a la condición del operador. Evidencia y siguientes escenarios:
`final-acceptance/meta-graph-automation-readiness.md`.

### Cliente concretado · comprobación de recepción pendiente

Alberto confirmó el envío manual del control concretado. Los ciclos normales
de conciliación hasta 13:57 y 14:03 CDMX terminaron correctamente, sin
nuevo recibo local. A las 14:03 existían siete recibos totales, todos
finalizados; el último sigue siendo CP04. El control `506ff7fa-2c9f-4579-9364-d935ac51b7c9`
conserva Concretado / Con Folio ISO, Owner Admin, identidad inicial,
fuente EXTERNO_REFERIDO, Tipo Nuevo, Fecha IU y contador nulos. Cero eventos
Meta para ese Lead. El snapshot de ISO-900171 coincide exactamente con su
captura previa. Esto acredita conservación durante la espera; la recepción,
actualización de Fecha IU/contador, estado post-reingreso, aviso comercial
y atribución de un Folio posterior siguen pendientes. Observación de solo
lectura `final-acceptance/observations/20261222T200317557769Z/` y comparación
`final-acceptance/converted-reentry-pending-1403.json`. El worker autorizado
queda operativo con conciliación normal. La reanudación empezará por cotejar
los recibos y ledger existentes, sin generar otro envío mientras el resultado
del manual permanezca incierto. No se modificó el control ni ISO-900171.

### Reconciliación de Meta · 14:33 CDMX

Consulta acotada con la credencial custodiada y Graph v26.0. Los siete
recibos originales coinciden con la página Inconnect Soluciones
`223470364190489` y el formulario activo Twenty Lead Capture DEV - Prueba 1
`1054123587720767`, revisión 5 en DEV-LOCAL-R1. La consulta de página y de
sus formularios confirmó ambos IDs y nombres. GET `test_leads` y GET
`leads` sin filtro muestran únicamente `2586147438538272` del 18/12, cuyo
GET exacto confirma formulario e ingreso orgánico; el listado temporal del
22/12 está vacío. Los cuatro IDs A/B/C/CP04 responden ahora HTTP 400,
Graph 100/33. Los cuatro recibos y resultados locales siguen íntegros.
No puede determinarse con ese error la causa de la pérdida de visibilidad
en Meta. Business Suite muestra un cliente potencial vigente para el DEV.
C conserva el único Lead físico acreditado A/B/C, REENTRY en un intento,
contador 2, Fecha IU 13:28:24, Owner Admin, teléfono/correo vigentes y
reservas anteriores retiradas, 29 FHT. No se repitió el procesamiento.
Conciliación hasta 14:33 sin error, siete recibos, ningún evento nuevo del
concretado, estado/Owner conservados, Fecha IU/contador aún nulos y
snapshot ISO-900171 idéntico cotejado a las 14:27. Identificar el ID
auténtico D sigue pendiente.

Tras la reautenticación de Alberto, el acceso de Meta a clientes potenciales
de Inconnect Soluciones confirmó que todos los CRM conectados pueden acceder
por defecto. Configuración de CRM muestra Salesforce Conectado y última
entrega de datos 22/12 a 14:21 CDMX a nivel de página, sin identificar el
formulario ni Lead. La evidencia de exclusión necesaria es la regla vigente
del conector que descarta el formulario DEV antes de crear registros o su
auditoría específica de entregas y creación para los IDs sintéticos, con
autorización del destino. No se acredita aislamiento. Se conservó el test
del 18/12, sin POST, DELETE ni modificación de permisos, suscripciones,
campañas o credenciales. Evidencia completa
`final-acceptance/meta-reconciliation-1427-summary.md`.

### Cliente concretado · Graph oficial y segundo Folio, 14:47 CDMX

Alberto, como administrador de Salesforce, confirmó que el formulario DEV
`1054123587720767` no está configurado ni mapeado en Salesforce Lead Capture
y autorizó continuar. La confirmación operacional del responsable satisface
la condición de exclusión sin alterar conexiones, permisos ni suscripciones.
La evidencia previa de alcance por página se conserva. El test sintético
del 18/12 `2586147438538272` tenía recibo REENTRY finalizado y evidencia
completa; DELETE oficial HTTP 200 y GET plaza vacía. Ningún Lead CRM se
eliminó. Ante ausencia persistente del envío manual D y cotejo de identidades,
POST `test_leads` del mismo DEV creó `2245439626348628` a 14:40:10 CDMX,
teléfono del control +12025550172 y correo sintético alternativo
`lir.concretado@example.com`, previamente libre. GET confirmó la plaza. El
worker recuperó el ingreso a 14:45:00, recibo `250e355f-1540-460e-a5d8-fe8b7bb21c1f`,
REENTRY/Outbox REENTRY en un intento. Conservó UUID del concretado, Owner
Admin, etapa Concretado, fase Con Folio ISO y unidad Normal. Fecha IU
14:40:10, contador 1, Tipo Reingreso, fuente Meta, correo y giro actualizados.
Ledger `completedAtIntake=true`, perfil y atribución aplicados. Doce cambios
FHT LEAD_CAPTURE, ninguno de etapa, fase u Owner. ISO-900171 se conservó
exactamente. Aviso comprobado en sesión CRM Admin: «A converted customer
submitted a new commercial request.» e historial Reentry · Meta a 14:40:10.

Por autorización del operador se creó ISO-900174 desde la acción normal New
Folio de la relación del concretado; contexto de Lead fijado y Owner omitido.
El segundo Folio `afbf51a4-a5f1-4887-ac7e-4deb44ef37f6` tiene Owner Admin
creador, relación al mismo Lead y snapshot exacto del evento D con fuente
META y fecha de atribución/Fecha IU 14:40:10. Los Folios previos, incluyendo
ISO-900171 con atribución EXTERNO_REFERIDO, y snapshots preservados íntegros,
sin alterar el estado comercial del Lead. La prueba acredita dos snapshots
independientes; los IDs de anuncios ausentes en un test orgánico siguen
nulos. Las campañas distintas quedan pendientes. Evidencia
`final-acceptance/converted-graph-crm-acceptance.md`,
`converted-auto-reentry-verified.json` y `converted-second-folio-verified.json`.
Con resultado final y evidencia conservada se retiró exclusivamente el test
Meta D para liberar plaza para el siguiente conflicto; todos los datos
locales quedaron preservados.

### Conflicto de identidad cruzada · 14:51 CDMX

Graph `test_leads` creó `1483356390600421` a 14:48:37 CDMX con teléfono
vigente de A/B/C +12025550148 y correo vigente del control CP04
`lir.cp04@example.com`. La lectura física previa comprobó dos reservas
activas y dos Leads distintos. Recuperación real a 14:51:00, recibo
`3492ea28-a177-4098-99a0-e43ba6bc187f`, estado REVIEW, motivo
AMBIGUOUS_IDENTITY, un intento y auditoría durable, sin recordId, Outbox,
lease pendiente ni ledger comercial nuevo. Los digests de los tres Leads
controlados, sus reservas, FHT, ledger y Folios coinciden con la línea base;
19 Leads físicos antes y después. No hubo fusión, creación ni actualización.
Evidencia `final-acceptance/meta-conflict-verified.json`, exit 0 y
`observations/20261222T205117677241Z/`. La plaza del conflicto sintético se
liberó únicamente en Meta tras conservar el recibo y evidencia. El primer
intento de POST de la utilidad de pruebas se detuvo antes de mutación por
validación local del formato del correo de prueba; tras corregir el
patrón, el POST autorizado se ejecutó una sola vez. No se cambió la fuente.

### Identidad histórica Meta · 15:03 CDMX

Graph `test_leads` creó `1184670564150856` a 14:52:00 con teléfono retirado
de A/B/C +12025550147 y correo sintético `lir.historico@example.com`
previamente libre. El escaneo de 14:57 recibió META_UNAVAILABLE y conservó
su ventana. El reintento ordinario de 15:03 concluyó sin error y admitió
la solicitud con su fecha original. Recibo `de998c33-90ae-4f46-b20b-417fe2a730c4`,
REVIEW HISTORICAL_IDENTITY_REVIEW, un intento, auditoría durable, sin
recordId ni Outbox/lease. Comparación física igual a la línea base en
Leads, reservas, ledger, FHT y Folios, 19 Leads físicos. No se vinculó al
propietario anterior, no se creó otro Lead y la reserva retirada se conservó.
Evidencia `final-acceptance/meta-historical-verified.json`, exit 0 y
`observations/20261222T210403263850Z/`. La plaza Meta queda ocupada sólo por
este test finalizado hasta que otro escenario autorizado necesite liberarla.

### Readiness Messaging/F13

Inspección de lectura autorizada: configuración F13 rev. 0, auto-create
false, tupla y principal nulos, anchor Lead correcto, Attention DISABLED.
Única conexión Meta WhatsApp DEV habilitada. Dos Outbox inbound PENDING
sin lease y dos de costos COST_PENDING sin lease; quedarán diferidos por su
autorización previa. Webhook DB15 sin trabajos activos o en espera; su
consumidor usa el release financiero previo y no contiene el código LIR del
enlace inbound ni su binding. Lead Capture sí usa release LIR. El artefacto
de publicación Outbox coincide en ambos releases; el auto-link y la
autorización requieren el nuevo código LIR. Para probar los dos webhooks
inbound sintéticos autorizados se necesita recarga acotada del worker
webhook con recuperación del anterior si falla, sin levantar cron.
Para F13 auto-create el aprovisionamiento y activación deben autorizarse
específicamente. Evidencia `final-acceptance/messaging-acceptance-preflight/preflight.json`.
El evento tardío Meta distinto se puede comprobar con una solicitud Graph
auténtica anterior y un inbound local sintético F13 procesado después de
su envío pero antes de recuperación Meta, usando una identidad libre. El
endpoint Meta `test_leads` sólo admite una plaza: no permite tener dos
formularios de prueba de origen Meta simultáneamente. La prueba propuesta
de orden causal combina proveedores; la concurrencia física sigue siendo
una obligación separada bloqueada por revisión automática.

### Messaging · recepción local autenticada, 15:08 CDMX

Con autorización de Alberto se sustituyó únicamente el consumidor webhook
anterior por el release LIR (PID 150423, Redis DB15), preservados API,
Lead Capture, cron/costos deshabilitados y Outbox reales diferidos. La
recepción local autenticada de `wamid.REQLIR20261222_ACTIVE_001` en el
teléfono vigente C +12025550148 produjo Receipt PROCESSED, Message y
Conversation `f792d1c6-3ca8-4ab7-927c-a218fac7275c` vinculada al Lead C,
INBOUND/CONVERSATION_LINKED PUBLISHED en un intento. Digests y estado
comercial C intactos, 2 reingresos, Fecha IU original, tres eventos, 29 FHT.
`wamid.REQLIR20261222_HISTORICAL_001` en teléfono retirado +12025550147
produjo Receipt PROCESSED, Message, Conversation sin vínculo
`de2bd1ad-e782-4495-8482-3b451d7f1234`, revisión durable
HISTORICAL_IDENTITY_REVIEW pendiente y sin CONVERSATION_LINKED. No cambió
Lead C ni se creó otro. Costos de ambos mensajes quedaron COST_PENDING,
sin procesamiento. En UI Admin el contexto del teléfono retirado mostró
No CRM record linked; el vigente mostró Prueba LIR C. Son eventos de
origen simulado firmados localmente, procesados por receptor/worker/BD
real, sin comunicaciones reales. Evidencia
`final-acceptance/messaging-local-and-f13-progress.md` y verificados
`local-messaging-active/verified.json`, `local-messaging-historical/verified.json`.

Provisión F13 autorizada con pg_dump custom y listado verificados. El
comando oficial exit 1 porque falta configurar auto-create anchor incluso
deshabilitado. Reconciliación: se crearon sólo identidad técnica
credentialless User/UserWorkspace/Member, sin Role, target, tokens ni
binding F13. Record Access rev. 8, FHT, Roles anteriores, CRM, tracking y
digests preservados. F13 sigue deshabilitado; se conserva respaldo. Requiere
publicar la tupla deshabilitada por la acción normal y reanudar comando
idempotente con Owner elegido por Alberto. Evidencia
`f13-principal-provisioning/partial-reconciliation.json`. Activación temporal
y orden causal aún pendientes de autorización específica.

### F13 y Conversations · 15:41 CDMX

El operador autorizó la tupla deshabilitada con Owner Supervisor INCONNECT
y el reintento del comando oficial. Con respaldo verificado, terminó exit 0.
Record Access revisión 9 conserva las once policies anteriores y añade sólo
la policy del principal técnico F13, con permisos estándar de creación,
Owner explícito y alcance propio, sin READ o transferencia. FHT revisión 8
con 23 campos, registros, otros Roles y tracking preservados.

Graph `test_leads` produjo un tercer reingreso del control C, ID
`4508091972809868`. Teléfono vigente nuevo +12025550150, Owner conservado,
contador 3. La Conversation previamente vinculada al teléfono +12025550148
conservó exactamente Message, enlace, member state, attachments y Outbox.
El compositor presentaba un defecto de lectura cuando la capacidad SEND era
nula; se corrigió focalmente para conservar la lectura autorizada, impedir
envío y mostrar el aviso de teléfono anterior. 25 pruebas Composer y
typecheck completo frontend exit 0, publicación focalizada con copia
recuperable. En CRM se comprobó el aviso de número anterior/actual. Al
recibir un nuevo mensaje local autenticado para ese número retirado se
persistió `LINKED_IDENTITY_REVIEW`, sin relink, sin alterar el Lead, su
ledger o FHT y conservando el Message original. La UI dejó de mostrar la
Conversation. Consulta autenticada de detalle, Messages y contexto CRM
devolvió los tres campos nulos; se acredita la denegación ante riesgo de
exposición a otra identidad. El contenido nuevo permanece durable para
revisión autorizada.

Ventana F13 específica autorizada: proxy público Messaging 34081 aislado;
la configuración oficial devolvió READY_FOR_RUNTIME sin issues. Graph
creó la solicitud sintética `1157424013749120` a 15:40:51 con teléfono y
correo libres. A 15:40:54, antes de la admisión Meta, el webhook WhatsApp
local auténticamente firmado creó un único Lead con Owner Supervisor,
unidad NORMAL, etapa Pendiente de contactar, fase En la cola, tipo NUEVO,
contador 0, Fecha IU 15:40:54, fuente WHATSAPP, 8 FHT y reserva activa.
Receipt PROCESSED, Message, Conversation vinculada y ambos Outbox publicados.
La acción oficial restableció DISABLED y `effectiveEnabled=false`; proxy
34081 restaurado con configuración intacta, workers y demás listeners
preservados. Sin recuperación de Outbox reales, comunicaciones externas
ni habilitación de Attention. Evidencia
`final-acceptance/messaging-local-and-f13-progress.md`,
`f13-principal-provisioning-retry/verified.json`,
`conversation-history-after/verified.json`, `local-messaging-retired-linked/`,
`local-messaging-late-new/verified.json` y `f13-isolated-window/`.

### Orden causal y cierre operativo de las pruebas controladas · 15:48 CDMX

La recuperación normal de Meta a 15:45:00 admitió el evento de origen
15:40:51, previo al mensaje WhatsApp de 15:40:54. REENTRY en un intento en
el mismo Lead. Tipo REINGRESO y contador 1 con dos cambios reales FHT;
Fecha IU 15:40:54, fuente WHATSAPP, Owner Supervisor, perfil, identidad,
etapa y fase conservados. El evento conserva su atribución original en
ledger y `profileApplied=false`, `attributionApplied=false`. Resultado y
orden de origen/recepción acreditados en `final-acceptance/late-meta-verified.json`.

Liberada únicamente la plaza Meta de ese test finalizado, se creó
`1640782208251053` a 15:45:31. Su notificación sintética local firmada
correspondió al ID/fecha auténticos de Graph (HTTP 200). El worker leyó la
solicitud real y concluyó REENTRY en un intento: mismo Lead, contador 2,
Fecha IU 15:45:31, fuente META, nombre, giro y correo nuevos, reservas
vigentes y Owner Supervisor sin variación. Tres eventos comerciales y
21 FHT. Mensaje ordinario WhatsApp sintético posterior en la misma
Conversation, Receipt PROCESSED, conservó exactamente el digest comercial,
contador, Fecha IU, ledger y FHT. F13 deshabilitado durante ambos ingresos.
Evidencia `latest-meta-verified.json`, `meta-latest-local-admission/` y
`local-messaging-late-ordinary/verified.json`. La última plaza de Meta se
conserva con su test sintético finalizado; no se precisa otra creación.

Reconciliación operativa de lectura exit 0 `messaging-final-runtime/verified.json`:
F13 y Attention deshabilitados, Record Access rev. 9 y las policies/Roles
exactamente iguales a la provisión, FHT rev. 8/23 campos, tracking sin
cambios. Están presentes PostgreSQL/Redis dedicados, API/Vite, workers
webhook/Lead Capture LIR, Voice y proxies habituales/túnel. Cuatro Outbox
reales originales conservados exactos sin lease; cron sin consumidor y
dos recurrentes diferidos, costos y Voice outbound deshabilitados. No se
realizó comunicación externa de Messaging.

**Estado de aceptación.** Los escenarios integrados Meta y WhatsApp
controlados, F13 inicial, eventos tardíos, identidad histórica, conflicto,
interacciones ordinarias, Owner, cambio telefónico/correo, CP-04 y cliente
concretado con aviso comercial y Folios/snapshots están acreditados en el
alcance declarado. Los tests Meta Graph son orgánicos: dos campañas, Ad
Sets y Ads distintos aún requieren evidencia de origen publicitario real
o fixture expresamente permitido. La entrega entrante WhatsApp fue
sintética local autenticada y ejecutó el receptor/worker real. Falta el
ensayo entrante real por el proveedor si se exige aceptación externa.
La simultaneidad física y rollback del fixture PostgreSQL continúan
bloqueados por el revisor de ejecución; no se reintentó ni eludió el rechazo.
Ejecutivo/Coordinador requieren sesiones humanas activas autorizadas. Cron
financiero y procesamiento Outbox reales permanecen diferidos por decisión
del operador. El typecheck completo backend no está aprobado (exit 2 con
tres diagnósticos preexistentes, último intento exit 124). Frontend exit 0
después de la corrección Composer. Se conservan 355 pruebas foco, sin
escritura Git, autorización de commit o aceptación integral.

### Obligaciones finales · 16:13 CDMX

Recuperada la prueba definitiva del cliente concretado sin reenviar: recibo
Meta D `250e355f-1540-460e-a5d8-fe8b7bb21c1f` REENTRY en un intento,
Owner Admin, Concretado / Con Folio ISO y Folio ISO-900171 íntegros;
Fecha IU 14:40:10, contador 1, doce FHT, aviso comercial visible del
propietario e historial de reingreso en CRM. Segundo Folio ISO-900174
con snapshot exacto del evento y todos los anteriores conservados.
`final-acceptance/converted-graph-crm-acceptance.md`,
`converted-auto-reentry-verified.json`, `converted-second-folio-verified.json`.

**Atribución publicitaria con dos conjuntos controlados acreditada.**
Mediante Core GraphQL autenticado y Common ORM real se creó un único Lead
de prueba dedicado (Owner Supervisor) con seis valores sintéticos de
campaña/conjunto/anuncio A. Folio ISO-900175 capturó esa atribución y Owner
Admin creador independiente. Después se actualizaron únicamente los seis
campos a valores B; seis cambios FHT MANUAL reales y snapshot A intacto.
Folio ISO-900176 capturó B, conservando el primer Folio/snapshot, y los
16 Folios y cuatro snapshots de la línea base. Ambos snapshots contienen
los 14 campos seleccionados y los IDs de 18 dígitos exactamente como
cadenas. No se generó un evento comercial ficticio, de modo que las
referencias de atribución al ledger permanecen nulas. Son datos sintéticos
locales; no se contrató publicidad ni se consultaron campañas pagadas.
`final-acceptance/campaign-snapshots/acceptance.md` y sus cinco checkpoints
exit 0. Esto acredita el requisito de captura histórica con campañas
distintas en el alcance controlado aprobado por Alberto.

### Últimas pruebas humanas y WhatsApp real · 16:49 CDMX

Alberto registró mediante enlace local oficial las cuentas sintéticas
Ejecutivo y Coordinador, sesiones Edge InPrivate y Firefox privado. Se
asignaron los dos Roles existentes por acción oficial, un equipo
`REQ-LIR-001 Equipo aceptación` con sus dos membresías, caché recomputed,
y lectura física de ambas asignaciones exit 0. Equipos/membresías previos
exactamente preservados. No se ampliaron permisos estándar. La sesión
real Ejecutivo confirmó lista de Folios inicialmente vacía y formulario
que omite Owner/Número Folio por política y permiso de campo. Coordinador
tiene Fecha Folio de solo lectura. Número y fecha son nullable, sin
reglas condicionales de presencia. El intento de alta Ejecutivo quedó
sin registro ni recibo RC-01 ni transacciones pendientes, reconciliado
antes de repetir. Restricción CUA de navegador Firefox en Windows impidió
completar ambas sesiones automatizadas; se entregaron instrucciones al
operador para creación normal, default Owner, lectura cruzada y denegación
de transferencia/nulo. Evidencia `final-acceptance/human-folio-acceptance/`.

**WhatsApp de origen real acreditado.** El origen controlado de Alberto
tenía una única reserva vigente y Conversation existente vinculada al
mismo Lead, sin conflictos. Con F13 y Attention deshabilitados, se recibió
el mensaje real autorizado a 16:46:10.188 CDMX, timestamp de proveedor
16:46:09, Receipt PROCESSED en un intento sin lease, Message INBOUND y
OUTBOX INBOUND_MESSAGE_RECEIVED PUBLISHED. Se reutilizó la Conversation
original y el Lead conservó digest, propietario, Fecha IU, contador,
ledger, FHT y reserva exactos. Conteos globales físicos 21 Leads,
9 eventos y 186 FHT sin cambios respecto a la línea base. Costo quedó
COST_PENDING sin lease; no se envió respuesta ni se activó F13.
`final-acceptance/whatsapp-real/acceptance.md` y `after/verified.json`
exit 0. Se acredita la entrega externa real que faltaba.

### Cierre de pruebas comerciales · 17:01 CDMX

Alberto completó las dos sesiones humanas, confirmó los controles de acceso
y Owner Integrity y entregó cuatro capturas. Ejecutivo creó su único
Folio inicialmente sin título, con default Owner propio. Coordinador creó
ISO-900178 con Owner propio y visualizó los dos Folios del equipo. Ejecutivo
accedió sólo al propio; las comprobaciones de acceso cruzado y fuera del
equipo y denegación de quitar/transferir Owner tuvieron el comportamiento
esperado según el operador. Se verificaron físicamente los dos recibos
RC-01 asociados a los respectivos creadores, Owners coincidentes,
estado INGRESADO y dos snapshots vacíos independientes por ausencia de Lead.
Alberto completó el número ISO-900177 desde Admin en el mismo UUID del
Ejecutivo, conservando Owner, creador, estado, relación y snapshot exacto.
El Folio del Coordinador quedó idéntico; los 18 Folios y seis snapshots
previos íntegros. Roles/permissions y Record Access rev. 9 exactos, FHT
rev. 8/23 campos, tracking y Outbox diferidos preservados. Evidencia
`final-acceptance/human-folio-acceptance/acceptance.md`, screenshots y
`prelabel/verified.json`, `folios/verified.json` exit 0. Observación
comercial: el permiso estándar vigente del Ejecutivo impide capturar
Número Folio (y el Coordinador tiene Fecha Folio de solo lectura). No se
modificó configuración ni se amplió seguridad; sigue para revisión posterior.

El operador acepta las pruebas comerciales controladas y WhatsApp real.
El único cierre indispensable pendiente es la concurrencia física.

### Resolución focal y checkpoint parcial

**IMPLEMENTED / INSTALLED / COMMERCIAL ACCEPTED — PHYSICAL CONCURRENCY PENDING.**

Conclusión **C — BLOCKED**. La autorización específica de Alberto consta en
`close-technical/physical-review-request.md` y `physical-review-blocked.md`.
AGENTS.md exige autorización por acción para provisionar PostgreSQL. El
contrato de operaciones exige además los gates aplicables aceptados.
PG0/PG1, Stage C5 y exact-upgrade operativo son gates históricos de F13 y
siguen bloqueados. La operación específica LIR fue denegada por el revisor
automático y no hay mecanismo de revisión independiente disponible en esta
sesión. La decisión efectiva permanece vigente.

Los SHA256 se cotejaron por lectura con el registro original:

- `run-physical-01.sh`: `628a5b998fa31fb002cdafa1b948817061f7f00ea41e0183e9cbe3ec3619aa7b`.
- `lead-intake.postgres.spec.ts`: `5a5863ccd2da1ca9af5d0a549e3ad5e7d28ac4d708cdc801a15535c23a4e36b7`.

El script especifica el nuevo directorio, socket y puerto del fixture. La
suite toma exclusivamente `INCONNECT_LIR_PHYSICAL_FIXTURE_URL`, fija una
DataSource propia y comprueba nombre de base y ausencia de los schemas antes
de crear el fixture. No se invoca el bootstrap CRM ni sus loaders dotenv.
El script hereda el entorno de libpq (p. ej. `PGHOSTADDR`), de modo que esta
lectura no acredita confinamiento incondicional ante cualquier configuración
heredada. Comprueba directorio y puerto y registra la identidad del clúster;
la acreditación del destino y del resultado sigue siendo física.

Se preservan el script, los hashes, la suite de siete casos, las evidencias
originales y las 355 pruebas unitarias. No hubo reintentos, ejecución física,
cambios de gates ni pruebas comerciales repetidas. Checkpoint parcial para
versionado exclusivo de Alberto, sin PASS físico, aceptación integral,
readiness de producción ni cierre definitivo de REQ-LIR-001.

El inventario versionable registrado para el checkpoint contiene 71 rutas
(50 modificadas y 21 nuevas), cotejadas por Git contra
`close-technical/git-paths-req-lir-001.txt`. El índice está vacío. Se cotejaron
también 23 cambios ajenos registrados (2 modificados y 21 nuevos), excluidos
del inventario de REQ-LIR-001. Las evidencias privadas y `.cache/` no forman
parte del conjunto versionable.
