# INCONNECT — backlog y límites no implementados

Contrato vigente preservado del AGENTS original; reorganización documental del 2026-10-27.
Consultar [estado canónico](INCONNECT_PROJECT_STATUS.md) para aceptación, instalación y activación.
Este contrato no autoriza infraestructura, inspección PostgreSQL ni cambios Git.
Las rutas en código se expresan desde la raíz del repositorio. Las evidencias de
validación citadas son históricas, no ejecuciones de esta reorganización.

Fecha de reconciliación: 2026-10-27. Requisitos y exclusiones, no autorización
para iniciar producto. [Estado canónico](INCONNECT_PROJECT_STATUS.md) rige los
avances; las capacidades listadas como implementadas en el checkpoint histórico
son contratos de fuente, no disponibilidad por entorno. El inbound tracked R4
existe SOURCE-ONLY; la falta de integración automática significa falta de cutover
operativo y de integración completa outbound/manual, no falta de ese código.

## REQ-LIR-001 · Lead Intake & Reentry Management

**IMPLEMENTED / INSTALLED / COMMERCIAL ACCEPTED — PHYSICAL CONCURRENCY PENDING.**
Estado al cierre comercial del 22 de diciembre de 2026 en DEV-LOCAL-R1.
La única obligación indispensable pendiente es la concurrencia física
PostgreSQL, BLOCKED por rechazo efectivo del entorno.

Cronología desde la autorización del 2026-12-21. Implementación en fuente de la autoridad privada de
reingreso con CP-04, identidad histórica y unicidad común, orden causal y
contador, atribución de conversión de Folio, historial, revisión y avisos
internos autorizados. Validaciones focalizadas de fuente disponibles.
Instalación normal de los Fast 1797958800000 y 1797958800001 y release privado
verificados en DEV-LOCAL-R1. Metadata existente cotejada y principal privado
de reingreso aprovisionado. Autoridad de identidad y atribución publicada y
FHT ampliado de revisión 7 (19 campos) a revisión 8 (23 campos). Pendientes
activación integral y aceptación comercial. Verificados Common ORM manual,
FHT, reservas históricas, dos transiciones CP-04, dos Folios sintéticos y
proxies locales. El operador aceptó estas comprobaciones y las 329 pruebas
unitarias. Remediada la metadata de Owner Folio mediante una sola relación
oficial, 13 Folios activos asignados por decisión explícita del operador y
Record Access rev. 8 con cuatro policies independientes Folio, siete Lead
preservadas. Default `self` acreditado en el tercer Folio sintético ISO-900173
creado mediante CRM con Owner omitido, atribución vacía y Owner Admin creador.
Pendientes pruebas de visibilidad con usuarios Ejecutivo/Coordinador autorizados. Recuperados
webhook DB15 y Named Tunnel/HTTPS, con ingreso normal de Messaging sin
vínculo y sin efectos LIR. Cron y Lead Capture diferidos expresamente;
F13 deshabilitado. Pendiente reingreso real de Meta, redelivery, eventos fuera
de orden, F13/Messaging histórico, conflicto, snapshot de campañas y aviso
comercial integrado. La prueba física aislada autorizada por el operador se
mantiene sin ejecutar por rechazo del aprobador automático; requiere revisión
específica favorable, además de la prueba concurrente del pipeline completo.
Typecheck frontend exit 0, backend exit 2 (tres diagnósticos preexistentes).
Recuperado el worker Lead Capture exclusivamente con autorización; primer
ingreso Meta A real, corregido `inbox_url` sin valores en lector Graph y
reintento rev. 5 exitoso, ledger NEW, Fecha IU de origen, contador 0, Owner,
reservas/FHT verificados y dos reenvíos autenticados idempotentes. Control
sintético Externo–Referido con Owner Supervisor, Normal y transición CP-04
preparado para reingreso Meta real. 330 pruebas consolidadas (329 previas conservadas),
typecheck focalizado correcto y último backend completo timeout exit 124,
sin sustituir el resultado anterior exit 2 por un PASS. Pendientes pruebas
automáticas de cliente concretado y demás obligaciones. Reingreso por mismo teléfono Meta B
acreditado con Owner idéntico, contador 1, Fecha IU y correo nuevo, anterior
reservado históricamente y siete FHT LEAD_CAPTURE. Meta C acreditó el reingreso
por correo y cambio de teléfono, reserva anterior retirada, contador 2, un
único Lead físico, Owner invariable y 29 FHT acumuladas. CP04 automatizado real
retornó el control Externo–Referido al par inicial con FHT de etapa y fase,
contador 1 y Owner Supervisor conservado pese al Owner fijo Admin. Sin aceptación integral ni
autorización de commit.
Automatización de los tests restantes autorizada condicionalmente a excluir
efectos indeseados en Salesforce. El diagnóstico Meta muestra Salesforce
Lead Capture sin problemas; falta evidencia de exclusión del formulario DEV.
Plaza única `test_leads` ocupada por test sintético REENTRY del 18/12,
preservado. Sin nuevos POST/DELETE. Pendientes conflicto cruzado, identidad
histórica, orden causal y demás pruebas integradas; evidencia de la condición
en `final-acceptance/meta-graph-automation-readiness.md`.
Envío manual de cliente concretado confirmado por el operador; conciliación
hasta 14:03 CDMX sin recibo nuevo ni evento Meta asociado. Se verificaron
estado y Owner conservados y snapshot ISO-900171 idéntico; Fecha IU y contador
aún nulos. Pendientes recepción, efectos del reingreso, aviso comercial y
Folio posterior con autorización específica. La conciliación normal sigue
operativa para recuperar el envío si Meta lo expone posteriormente.
Reconciliación posterior hasta 14:33 CDMX sin nuevo recibo. Graph verifica
la página/formulario DEV exactos y muestra únicamente el test del 18/12;
A/B/C/CP04 conservados localmente, actualmente no accesibles en Graph
(HTTP 400, 100/33). C confirmado REENTRY, contador 2 y 29 FHT. Salesforce
Lead Capture aparece Conectado con una entrega a nivel de página a 14:21;
el acceso Meta por defecto permite acceder a los CRM conectados. Falta
la evidencia de filtrado efectivo del formulario DEV y el ID de D para
diagnosticar el envío pendiente. Sin POST/DELETE. Evidencia
`final-acceptance/meta-reconciliation-1427-summary.md`.
El administrador Alberto confirmó que el formulario DEV queda excluido del
conector Salesforce. Graph `test_leads` autorizado ejecutó D en plaza
liberada: REENTRY en un intento, Cliente Concretado/Con Folio ISO y Owner
conservados, Fecha IU 14:40:10, contador 1, doce FHT y aviso comercial en
CRM. Segundo Folio ISO-900174 creado por acción normal, Owner por creador y
snapshot exacto del ingreso D; ISO-900171 y demás Folios/snapshots íntegros.
Los tests sintéticos previos se retiraron sólo en Meta para liberar plaza;
registros locales conservados. Diferentes campañas, orden causal, conflicto,
identidad histórica y WhatsApp/F13 siguen pendientes. Evidencia
`final-acceptance/converted-graph-crm-acceptance.md`.
Conflicto cruzado Meta acreditado en REVIEW AMBIGUOUS_IDENTITY, un intento,
sin modificaciones de Leads/ledger/reservas/FHT/Folios. Revisión durable
local preservada; sólo se retiró el test del proveedor para liberar plaza.
`final-acceptance/meta-conflict-verified.json`.
Identidad histórica Meta acreditada REVIEW HISTORICAL_IDENTITY_REVIEW,
recuperada a 15:03 tras fallo temporal, un intento y sin cambios CRM.
F13 rev. 0 deshabilitado, sin principal/tupla, dos inbound Outbox y dos
costos pendientes sin lease. Worker webhook previo necesita recarga LIR
antes de los ingresos sintéticos WhatsApp autorizados. La aceptación del
orden causal con evento Meta anterior se puede combinar con ingreso inicial
F13 posterior, sujeto a su aprovisionamiento/activación y a una ventana
controlada autorizada; sigue pendiente la concurrencia física.
Worker webhook LIR publicado y dos ingress Messaging sintéticos firmados
localmente procesados en la instalación. Número vigente vinculó Conversation
al Lead C sin reingreso; retirado creó revisión durable con Conversation no
vinculada. CRM/digests intactos y contexto UI verificado. Provisión oficial
F13 exit 1 por tupla deshabilitada aún no configurada; identidad técnica
parcial reconciliada sin Role/permisos/tokens/credenciales. Rev. 8 y FHT
preservados. Pendiente configuración deshabilitada, reintento y eventual
activación autorizada; orden causal y conservación de Conversation ya
vinculada pendientes. `final-acceptance/messaging-local-and-f13-progress.md`.
Provisión F13 convergió con Owner Supervisor y tupla deshabilitada aprobados;
Role técnico mínimo, Record Access rev. 9, FHT rev. 8. Reingreso C posterior
conservó Conversation existente y retiró teléfono anterior; se corrigió
lectura histórica sin SEND (25 pruebas Composer, frontend completo exit 0,
355 pruebas consolidadas). Nuevo mensaje del teléfono anterior generó
LINKED_IDENTITY_REVIEW y denegación efectiva de detalle, mensajes y contexto.
Ventana autorizada F13 creó nuevo Lead WhatsApp sintético local, Owner
Supervisor, Fecha IU, contador 0, ledger NEW, reserva, FHT y enlace durable.
F13 volvió a DISABLED y proxy Messaging restaurado, cron y Outbox reales
diferidos. Meta auténtico anterior pendiente de recuperación para comprobar
orden causal. Evidencia `final-acceptance/messaging-local-and-f13-progress.md`.
Orden causal acreditado: Meta anterior al WhatsApp inicial se procesó más
tarde como REENTRY (contador 1), perfil, Fecha IU y atribución vigentes
preservados. Meta posterior aplicó perfil/atribución y Fecha IU, contador
2 y 21 FHT, mismo Lead y Supervisor; mensaje ordinario reutilizó Conversation
y conservó digest, contador, ledger/FHT intactos. F13/Attention deshabilitados,
proxy habitual restaurado, Record Access rev. 9 y FHT rev. 8 intactos, dos
workers LIR, cuatro Outbox reales y cron financiero diferidos conservados.
Quedan pendientes concurrencia física del fixture por rechazo efectivo de
ejecución, sesiones humanas Ejecutivo/Coordinador, evidencia de origen
publicitario de campañas distintas y, si se exige, ingreso WhatsApp real
por proveedor. Frontend completo exit 0, backend no PASS. Sin aceptación
integral ni autorización de commit.
Concretado confirmado mediante evidencia previa: Owner, estado, contador,
Fecha IU, aviso comercial y Folios ISO-900171/900174 acreditados.
Dos atribuciones publicitarias sintéticas A/B verificadas en CRM/PG real
con Folios ISO-900175 y ISO-900176 y Owner independiente; seis cambios
FHT y snapshots anteriores íntegros, IDs publicitarios de 18 dígitos
conservados. No se contrataron campañas pagadas. La obligación de
instantáneas distintas queda acreditada en el alcance local aprobado;
las identidades humanas y origen WhatsApp real esperan intervención
autenticada del operador. `final-acceptance/campaign-snapshots/acceptance.md`.
WhatsApp real acreditado con Receipt PROCESSED, un intento, Conversation
existente, Outbox inbound publicado y estado comercial exactamente igual.
Las cuentas humanas se registraron y asignaron a Roles existentes y equipo
de prueba, caché recomputada, equipos anteriores intactos. El intento del
Ejecutivo aún no produjo Folio ni recibo; quedan las pruebas manuales
agrupadas por restricción CUA Firefox y las pruebas físicas bloqueadas.
`final-acceptance/whatsapp-real/acceptance.md`.
Alberto completó sesiones reales con las identidades sintéticas. Folios
ISO-900177/ISO-900178 con Owners propios por omisión, recibos RC-01,
snapshots vacíos exactos, scope de Ejecutivo propio y Coordinador equipo,
denegaciones de Owner/acceso reportadas por operador y corroboradas por
capturas positivas, propietarios físicos y ausencia de cambios indebidos.
Permisos estándar, Record Access rev. 9 y FHT rev. 8 preservados. Número
Folio es de solo lectura para Ejecutivo según permiso preexistente,
observación comercial a revisar posteriormente sin cambio en LIR-001.
Las pruebas comerciales quedan cerradas en el alcance aceptado y las 355
pruebas de fuente se conservan. La única obligación indispensable pendiente
es acreditar los siete casos de concurrencia física PostgreSQL. Resolución
focal C: sigue BLOCKED por rechazo automático efectivo, aun con autorización
específica de Alberto. No existe procedimiento de revisión independiente
disponible en esta sesión. Se conserva el fixture y sus hashes.
`final-acceptance/human-folio-acceptance/acceptance.md` y
`close-technical/physical-review-request.md`. Checkpoint parcial, sin PASS
físico, aceptación integral, readiness de producción ni cierre definitivo.
[Estado de la implementación](INCONNECT_LEAD_INTAKE_REENTRY.md)

Pendientes además: clasificación agregada autorizada NORMAL/MESSAGE_PENDING,
TODOS por filtro con materialización estable y escala/recuperación física,
instalación física del MVP, custodia/restore, retención/purga/borrado de workspace.
No inventar cascadas destructivas ni permisos agregados.


### Planned Boundaries

The complete Conversation work-state backend and visible inbox UX **ARE IMPLEMENTED**: durable `ConversationMemberState`, personal Favorite, personal derived Unread, shared manual Pending, rollout baseline, authorized SQL work-state filters, GraphQL work-state mutations, the shared Pending `CONVERSATION_UPDATED` hint, server-backed All/Unread/Favorites/Pending views, row indicators, visible Favorite/Pending/Read/Unread actions, manual-unread suppression, and snapshot-safe automatic read.

The outbound media backend **IS IMPLEMENTED**: secure actor/workspace-scoped staging, upload completion and validation, deterministic `FileStorage`/`FileEntity` preparation, transactional outbound Message + Attachment consumption, Twilio free-form media dispatch, and provider-media capability delivery.

The user-facing outbound attachment composer **IS IMPLEMENTED**: attachment button, accessible file picker, indeterminate upload/finalization state UX, Retry, Remove, local previews, and send-media UX for one capability-supported attachment. Replacement is explicit Remove plus a new selection; there is no separate multi-file replacement workflow.

The secure dynamic CRM Conversation context capability **IS IMPLEMENTED END TO END**: ContextField persistence, secure backend context read, management query/mutation, safe normalized values, standard object/field permission enforcement, a Record Access-scoped final CRM `SELECT`, selected-Conversation-only live reads, a desktop third pane, a narrow/mobile fullscreen modal, stale-context protection, native Settings field selection, accessible ordering, and atomic save/refetch. Messaging realtime remains intentionally separate from CRM realtime.

Secure Manual CRM Linking **IS IMPLEMENTED END TO END**. The Fase 12A backend provides Conversation-scoped candidate search, base Messaging plus TRIAGE authorization, server-derived dynamic anchor, canonical-readable-TEXT-label-only search, safe normalized candidate DTOs, SQL-scoped Record Access, authorized raw count and cursor pagination, atomic one-way `UNASSIGNED -> LINKED`, Conversation `FOR UPDATE`, target `FOR SHARE`, idempotent same-target retry, non-overwriting different-target conflict, and transactional `CONVERSATION_LINKED` Outbox persistence. The Fase 12B frontend provides the Link action, explicit human-submitted search, candidate list, single selection, mandatory confirmation, exact Link mutation, backend-authoritative context/list/detail refresh, stale-result protection, and responsive third-pane/fullscreen-Context UX.

Canonical phone identity, metadata-driven PhoneIdentityField configuration, secure human exact-phone resolution, narrow workspace-wide background resolution, inbound automatic linking to an existing exact `UNIQUE` CRM record, and conditional enabled/ready `NO_MATCH` create/link orchestration **ARE IMPLEMENTED**. The F13C path remains exact, metadata-derived, normally authorized, transaction-bound, and narrow; it adds neither fuzzy matching nor broad CRM system authority.

Still **NOT IMPLEMENTED**: unlink or relink; ambiguity ranking or confidence scoring; `additionalPhones` matching; email identity matching; sender-derived manual candidate search; CRM field editing; owner, stage, or phase changes beyond the exact create payload; anchor selection/change; CRM record preview in Settings; related lists or Folio ISO context; `RELATION`/`MORPH_RELATION` linking or context rendering; generic CRM realtime; cross-page context-configuration realtime; open-record navigation; Meta/Web provider wiring; AI/Agents integration; immediate cross-device realtime for personal Favorite/read mutations; runtime integration of the approved automatic Pending rules; per-filter numeric counts; drag/drop; clipboard image paste; microphone/voice recording; outbound `LOCATION`; rich/media templates; multi-attachment composer UX; reactions; historical media backfill; automatic `FileEntity`/FileStorage garbage collection or reconciliation; orphan personal-state GC; a dedicated provider-media TTL; template administration/editor; or creating, editing, or approving Twilio templates inside Twenty. The current picker only consumes supported provider-existing templates.

F13C.2B is complete and is no longer a planned boundary. Future work must not broaden its exact configured PRIMARY, independently resolved Owner, ordinary Automation principal, current readiness, one-way link, or transaction guarantees without a separately designed and validated security change. Deployment-specific migration, provisioning, activation, and operational E2E remain environment work rather than new product behavior.

Future Messaging automation may support `HUMAN_ONLY`, after-hours AI, AI-assisted, AI first-response, AI-managed, and human takeover modes. None is implemented. AI or automation must not bypass the Messaging send pipeline: future automated outbound must converge on the existing Message -> session policy -> idempotency -> DispatchAttempt -> Outbox -> provider -> status state machine. Durable actor attribution must distinguish human, system automation, and a future AI agent. `SYSTEM_PHONE_IDENTITY_RESOLUTION` is narrow deterministic system automation, not an AI authority or generic CRM bypass.

## Product Backlog

### REQ-LC-001 — Lead Capture / Meta Lead Ads

Cierre operacional aceptado por el operador el 18 de diciembre de 2026
en DEV-LOCAL-R1. Settings administra varias cuentas, páginas y formularios,
mapeos de respuestas, valores fijos y metadata publicitaria, pausa,
reconexión, asignación e historial. Lead Capture usa un principal técnico
propio y la identidad canónica de Lead. Los envíos de una unidad distinta
quedan pendientes de revisión. Se acreditaron el Fast 1797526800000,
unicidad física, OAuth, alta con atribución, reingreso conservador,
deduplicación y recuperación. La revisión/publicación de Meta y la entrega
nativa de un Lead real mediante webhook quedan pendientes previos a
producción. El versionado corresponde al operador. La carga histórica
requiere autorización independiente.
[Contrato, procedimiento y cierre](INCONNECT_LEAD_CAPTURE.md#verificación-del-mapeo-publicitario--18-de-diciembre-de-2026)

### REQ-LD-001 — Distribución automática programada de Leads

Identificador reservado provisionalmente el 18 de diciembre de 2026.
Requisito futuro para distribuir por Round Robin, durante el horario laboral
configurado, los Leads que ingresen inicialmente bajo un Owner fijo autorizado.
Debe reutilizar Lead Distributor, los destinatarios activos y sus autoridades
vigentes, Commercial Teams, Record Access, Owner Integrity y la auditoría.
Conservar la distribución manual por Lead Distributor y la asignación directa
por formulario de Lead Capture como opciones independientes. La implementación
queda pendiente de una autorización específica.

### REQ-FHT-001 — Field History Tracking

Requisito autorizado el 21 de diciembre de 2026. Alcance inicial para Lead, con
selección de campos en Settings e historial en la ficha que muestre valor
anterior y nuevo, fecha, actor y origen. Debe cubrir acciones manuales,
automatizaciones, API, asignaciones y reingresos. La persistencia debe
compartir la transacción de escritura y respetar Record Access y permisos
de cada campo al consultar el historial.

Prioridad comercial para Owner, Etapa, Fase, tipo de ingreso, Fecha IU,
contador de reingresos, unidad de negocio y la atribución de campaña,
conjunto de anuncios, anuncio, formulario, página, fuente e identificadores.
La procedencia de cada ingreso de Meta ya pertenece al recibo de REQ-LC-001.
El operador aceptó la fuente y autorizó la instalación y validación física.
Lead quedó instalado, activado con 20 campos y verificado operacionalmente
en DEV-LOCAL-R1 el 21 de diciembre de 2026. El cierre y versionado
corresponden al operador. [REQ-FHT-001](INCONNECT_FIELD_HISTORY_TRACKING.md).

### REQ-WAT-001 — Plantillas dinámicas de WhatsApp

Requisito aceptado conceptualmente el 21 de diciembre de 2026. Mapear
variables de plantillas aprobadas a campos configurables del Lead,
propietario, relaciones compatibles y valores fijos. Previsualización
personalizada y reutilización en envíos individuales, masivos y
automatizaciones, bajo las autorizaciones vigentes de Messaging y CRM.
Pendiente de diseño detallado e implementación.

### REQ-WAB-001 — WhatsApp masivo

Requisito aceptado conceptualmente el 21 de diciembre de 2026. Aplicación
exclusiva para Admin y Supervisor con permisos vigentes. Filtros dinámicos
por metadata, fechas, etapas, fases y propietarios. Selección manual,
aleatoria, equitativa o por antigüedad. Plantillas aprobadas, canales
autorizados, estimación de costos, consentimiento, exclusiones, programación,
pausa, cancelación de pendientes y resultados. Reutilizar Messaging,
Outbox, idempotencia, costos y auditoría existentes. Pendiente de diseño
detallado e implementación.

### REQ-EML-001 — Correo electrónico, plantillas y firmas

Requisito aceptado conceptualmente el 21 de diciembre de 2026. Evaluar las
capacidades nativas de Twenty Workflows y cuentas de correo conectadas.
Biblioteca de plantillas con asunto, cuerpo HTML, variables dinámicas y
firma gráfica del ejecutivo propietario. Remitentes autorizados, integración
Microsoft 365/Exchange, automatizaciones y registro de actividad. Pendiente
de diseño detallado e implementación.

### REQ-EMB-001 — Correo electrónico masivo

Requisito aceptado conceptualmente el 21 de diciembre de 2026. Reutilizar
las capacidades del futuro centro de campañas para filtros, destinatarios,
programación, plantillas, firmas, permisos, consentimiento, bajas, auditoría
y resultados. Evaluar el proveedor de entrega adecuado como parte del diseño.
La contratación y activación de servicios requieren autorización separada.
Pendiente de diseño detallado e implementación.

### Commercial Process V1

Requisitos confirmados el 2 de diciembre de 2026. CP-04 está instalado y
publicado en DEV-LOCAL-R1. El operador confirmó CP-04 R1 desde su navegador.
CP-06 R1 está instalado y el requisito de contacto de Lead está publicado
en DEV-LOCAL-R1.
Se reutilizan los objetos
Lead y Folio, sus campos y opciones, su relación uno a muchos, los layouts,
los roles INCONNECT y el Commercial Team configurados en DEV-LOCAL-R1.

#### CP-01 — Field Validation

Validación configurable en Settings para campos de texto compatibles. V1
acepta una expresión regular y un mensaje personalizado. Número Folio debe
aceptar `ISO-000000` e `INC-000000` con seis dígitos ASCII tras el guion. El
patrón `^(ISO|INC)-[0-9]{6}$` rechaza espacios, sufijos, otros prefijos,
minúsculas y longitudes incorrectas. Se conserva la configuración Unique.
El backend valida cada valor no vacío proporcionado por las rutas soportadas.
La obligatoriedad desde el primer INSERT y el flujo de captura inicial son
responsabilidades separadas. La activación no reescribe valores históricos.
El operador confirmó la instalación activa y la validación en navegador en
DEV-LOCAL-R1. Las comprobaciones específicas de autorización siguen pendientes.
[Diseño, cobertura y verificación de CP-01](INCONNECT_COMMERCIAL_PROCESS_CP_01.md)

#### CP-02 — Field Dependencies

Dependencias genéricas entre campos de selección administrables desde Settings.
En Lead, Etapa controla las opciones de Fase. El administrador puede vincular
y desvincular las opciones existentes mediante metadata, sin hardcodear sus
nombres, colores, identificadores ni valores. El backend debe rechazar las
combinaciones incompatibles. El 3 de diciembre se instaló CP-02 en
DEV-LOCAL-R1 y se validó por API con configuración sintética. El operador
publicó la matriz real Etapa → Fase y comprobó en la interfaz la matriz y el
filtrado. La confirmación de limpieza de una fase incompatible es temporal y
se conserva mientras corresponda a una fase opcional.
[Implementación y estado de CP-02](INCONNECT_COMMERCIAL_PROCESS_CP_02.md)

#### CP-03 — Conditional Field Rules

Visibilidad y obligatoriedad configurables. Fase debe ser obligatoria y el
administrador debe poder hacer obligatoria Etapa. Cuando Etapa sea Descartado,
mostrar y exigir Descripción de Descarte y Giro descartado. En otras etapas,
ocultar esos campos en la ficha y conservar el historial. La descripción de
solo espacios es insuficiente. La metadata actual acredita Descripción de Descarte y Giro descartado. Las
opciones de Fase subordinadas a Descartado incluyen los motivos comerciales.
La metadata inspeccionada carece de un campo independiente Razón de descarte.

En DEV-LOCAL-R1 ya están definidos Pendiente de contactar y En la cola
como valores iniciales y forman un par permitido por la matriz del operador.
CI-01 aplica este par mientras sea el vigente en la publicación de Lead.
CP-03 está instalado en DEV-LOCAL-R1 y validado con reglas sintéticas
retiradas al terminar. El operador confirmó CP-03 desde el navegador. La inspección para CP-04
confirmó las reglas activas de Etapa, Fase, Descripción de Descarte y Giro
descartado.
[Implementación, pruebas y estado de CP-03](INCONNECT_COMMERCIAL_PROCESS_CP_03.md)

#### CP-04 — Commercial Process

Experiencia nativa en la ficha del Lead con barra visual de etapas al estilo de
Salesforce Path, etapa y fase actuales y el botón **Cambiar etapa y fase**.
El modal sustituye la confirmación temporal de CP-02, filtra Fase por Etapa,
solicita los campos condicionales de descarte y muestra errores claros.
Los campos se actualizan atómicamente y se conserva un
historial de transiciones. La edición directa, Kanban, importaciones, workflows
y API deben respetar las mismas reglas.

Al entrar a Concretado el modal registra un nuevo Folio con Número Folio y
Fecha Folio, predeterminada al día actual de Ciudad de México y editable.
La creación usa la relación Lead → Folios existente. El Folio, la transición
y el historial se confirman en la misma transacción. Los Folios existentes
se conservan y la política de reutilización en una nueva entrada a Concretado
queda pendiente.

Los ejecutivos pueden reactivar Leads descartados dentro de su alcance y
permisos. Se permite saltar etapas, incluso de Pendiente de contactar a
Concretado, cuando se cumplen las validaciones. Los retrocesos desde Concretado
siguen permitidos. El operador publicó y validó CP-04 desde el navegador. R1
actualiza la ficha y su relación con Folios después de confirmar la transición.
[Implementación y estado de CP-04](INCONNECT_COMMERCIAL_PROCESS_CP_04.md)

#### CP-04 R2 — Folios adicionales

Permitir crear Folios adicionales asociados a un Lead ya concretado,
conservando Etapa y Fase. Instalado en DEV-LOCAL-R1 el 8 de diciembre de
2026. La prueba en Chrome con la sesión administrativa local verificó
alta adicional, ISO e INC, validaciones, actualización de la tarjeta e
idempotencia. El operador aceptó R2 tras crear tres Folios adicionales
en un Lead del piloto. Sigue pendiente la sesión limitada.
[Alcance de R2](INCONNECT_COMMERCIAL_PROCESS_CP_04.md#cp-04-r2--folios-adicionales)

#### CP-04 R2.1 — Aviso de actualización

Instalado y comprobado en DEV-LOCAL-R1 el 8 de diciembre. Tres altas
consecutivas aparecieron sin aviso. El fallo simulado de lectura tras
un alta confirmada sí mostró el aviso y conservó el Folio guardado.
[Causa y pruebas de R2.1](INCONNECT_COMMERCIAL_PROCESS_CP_04.md#cp-04-r21--actualización-posterior-al-alta)

#### CP-05 — Commercial Activity / Toques

Widget compacto y nativo en Lead con actualización automática y una vista de
actividad detallada. Instalado en DEV-LOCAL-R1 el 4 de diciembre de 2026.
El operador elige dónde incorporarlo desde el editor de layouts.
El 7 de diciembre de 2026 confirmó personalmente la presentación visual
de R1 en la ficha completa, el panel lateral y la vista rápida.

| Canal | Indicadores |
| --- | --- |
| Telefonía | Total, entrantes, salientes, llamadas de 10 segundos o más, llamadas de menos de 10 segundos y duración confirmada. |
| WhatsApp | Total de mensajes, entrantes, salientes y con fallo definitivo. |
| Correo | No disponible en V1. |

Una llamada comercial puede tener varios Call SID, participantes o conexiones
internas de Twilio Conference. El conteo representa la llamada comercial. Los
contadores carecen de campos numéricos manualmente editables como autoridad.
Correo aparece como no disponible. El timeline OSS por participantes de Person
carece del contrato exacto y autorizado de Lead que necesita el agregado.
[Semántica, alcance y configuración de CP-05](INCONNECT_COMMERCIAL_PROCESS_CP_05.md)

#### CP-06 — Contact Requirements

Para salir de Pendiente de contactar, el Lead debe cumplir al menos una
condición.

1. Al menos una llamada comercial de 10 segundos o más.
2. Al menos dos llamadas comerciales de menos de 10 segundos.
3. Fuente Externo - Referido, WhatsApp Getnet, BD Externa o WA_Getnet.
4. Al menos un Folio ISO o INC relacionado.
5. Número telefónico inválido con menos de 10 dígitos nacionales, excluido `+52`.

Cuentan las llamadas entrantes y salientes de todo el historial, sin limitar
por Fecha IU. Los intentos comerciales reales y finalizados de 0 segundos
cuentan como llamadas cortas. La duración se deriva de evidencia persistida de
telefonía. El timbrado, la espera, la duración de Conference y los valores
aportados por el frontend quedan fuera de ese cálculo.

Se permite reactivar un Lead descartado y saltar etapas cuando corresponde.
El backend aplica las reglas con Record Access, Owner Integrity y los permisos
estándar de Twenty. No se han definido excepciones automáticas por Role.

La regla se administra en Commercial Process. La revisión 11 de Lead
observada el 7 de diciembre de 2026 está activa con **Externo - Referido**
como fuente exenta. Meta y WhatsApp conservan el requisito de contacto.
La inspección inicial del 4 de diciembre no encontró las etiquetas
**WhatsApp Getnet**, **BD Externa** y **WA_Getnet**. R1 corrige la lectura
GraphQL de estado. [Configuración y evidencias de CP-06](INCONNECT_COMMERCIAL_PROCESS_CP_06.md)

#### RC-01 — Record Creation Forms V1

Requerimiento confirmado el 7 de diciembre de 2026. Settings permite
publicar un formulario de alta por objeto con campos ordenados por
identidad de metadata. La confirmación usa Common Create con el actor y
autoridades vigentes. RC-01 está instalado en DEV-LOCAL-R1. El operador
publicó Lead en revisión 4 y Folio en revisión 6. El 8 de diciembre
confirmó el alta del Lead, la actualización de la tabla, la vista rápida
y la presentación del calendario. Sigue pendiente la sesión limitada.
[Contrato, aprovisionamiento y pruebas de RC-01](INCONNECT_RECORD_CREATION_FORMS_RC_01.md)
· [Investigación del checkout OSS](INCONNECT_RECORD_CREATION_REVIEW.md)

#### CI-01 — Create Integrity

Instalado en DEV-LOCAL-R1 el 8 de diciembre de 2026. El INSERT común
aplica los defaults iniciales de Etapa y Fase o acepta el mismo par
explícito. Los pares avanzados, parciales o incompatibles, los nulos
y los vacíos se rechazan. El upsert común aplica CI-01 a su rama
INSERT y conserva CP-04 y CP-06 en UPDATE. Pasaron **103 pruebas
en 12 suites** y la integración por GraphQL y REST. Quedan pendientes
la validación personal en navegador, usuarios limitados, el asistente
de importación, la ejecución de workflows y el aislamiento físico
entre dos workspaces.
[Implementación y evidencia de CI-01](INCONNECT_CREATE_INTEGRITY_CI_01.md)

#### Migración histórica desde Salesforce

Requerimiento futuro. Importar Leads históricos conservando Etapa,
Fase, Owner, fechas y demás datos comerciales mediante una operación
propia, con autorización por workspace y lote, mapeo validado,
simulación previa y resultados auditables por registro. El mecanismo
queda pendiente de diseño y autorización de implementación.
[Alcance y propuesta](INCONNECT_CREATE_INTEGRITY_CI_01.md#migración-histórica-desde-salesforce)

### REQ-MSG-001 — Messaging Cost Tracking

Requerimiento aprobado el 15 de diciembre de 2026. Mostrar el costo de cada
mensaje de WhatsApp y permitir su análisis por conversación, Lead, remitente,
Communication Channel y ejecutivo.

**REQ-MSG-001-A · fuente aceptada e instalada en DEV-LOCAL-R1.** Los callbacks
autenticados de Meta conservan las observaciones en WebhookReceipt y el
procesamiento las enlaza al Message exacto mediante ProviderStatusEvent.
La consulta interna compone el alcance de Messaging con una autoridad
financiera pendiente de definición. El cambio reutiliza el esquema CC-03-META.
El corte focal de Nest y el worker quedó verificado el 15 de diciembre.
Un mensaje manual del operador verificó la captura real de tres observaciones
Meta `FREE`, incluida la de DELIVERED tardío que conservó el estado READ.
[Contrato y runbook](INCONNECT_MESSAGING_PRICING_EVIDENCE.md)

**Evidencia en DEV-LOCAL-R1.** Los nueve recibos durables de estado de Meta
no contienen un objeto de pricing ni los campos comprobados. El adaptador
autentica el cuerpo original y luego conserva el evento normalizado con
metadatos de proveedor limitados a `provider: META`. La persistencia guarda
ese evento y su huella. El objeto original de pricing no es recuperable
desde esos recibos, y la muestra histórica no permite confirmar qué POST
reales traían ese objeto. El importe histórico queda desconocido.

**REQ-MSG-001-B + R1 · instalado en DEV-LOCAL-R1.** Catálogo de
tarifas versionadas, revisiones de estimación y evidencia individual y agregada.
El backend separa Meta directo, Meta trasladado y manejo Twilio. La proyección
excluye la superposición con importes combinados y conserva cobertura y monedas
originales. Los permisos financieros explícitos y los comandos de instalación
están preparados. Tras el fallo inicial al publicar definiciones en un
workspace existente, R1 usa la migración de metadata OSS para crear solo las
faltantes. En un clon limpio completaron los tres comandos autorizados. Quedaron
dos definiciones financieras por workspace y cero asignaciones. Se instalaron
los tres comandos autorizados en DEV-LOCAL-R1 y se verificaron los grants
limitados a `SELECT` e `INSERT` en las tablas financieras, salud de Nest, worker
y frontend, y preservación de 001-A. El servicio interno de estimación opera
bajo demanda y todavía carece de un invocador operativo. La referencia Meta
FREE devolvió cero en memoria sin persistir importes ni conciliación.
[Instalación operacional](INCONNECT_MESSAGING_ACCOUNTING_TRIAL.md#instalación-operacional-del-15-de-diciembre-de-2026)
[Contrato contable y procedimiento](INCONNECT_MESSAGING_COST_ACCOUNTING.md)

**REQ-MSG-001-C · instalado en DEV-LOCAL-R1.** El Inbox
agrega detalle por Message y subtotal por Conversation bajo View y alcance de
Messaging. Settings ofrece un tablero por periodo y catálogo versionado.
Roles presenta las dos concesiones explícitas. View y Manage con ámbito de
registro permiten recalcular por mensaje o por lotes de hasta 20 mensajes.
Lecturas de GraphQL y apertura del Inbox conservan su carácter de consulta.
El ensayo aislado del 16 de diciembre acreditó el denominador autorizado,
evidencia Meta anterior al cálculo, monedas, versiones de tarifas y recálculo
idempotente. Reutiliza el esquema de 001-B + R1.
La comprobación de rutas y la denegación anónima pasaron. El operador
confirmó después acceso financiero y recálculos manuales por lote e
individuales. Sigue pendiente la revisión final de permisos financieros.
[Contrato de 001-C](INCONNECT_MESSAGING_COST_ACCOUNTING.md#req-msg-001-c--experiencia-financiera-en-fuente)

**Aceptación del 16 de diciembre.** El operador aceptó el Emoji Picker y el
selector de canal, y confirmó la visibilidad y edición de los permisos
financieros en Roles personalizados. La protección del Admin nativo se
conserva. F2 está instalado en DEV-LOCAL-R1. Las tarjetas vinculadas muestran
el nombre canónico del CRM mediante un batch autorizado, con fallback
genérico. El ensayo físico aislado confirmó latencia y número constante de
consultas, y el operador confirmó el nombre autorizado en el Inbox. La
comprobación visual del fallback en una tarjeta real sigue pendiente.
[Contrato del nombre en tarjetas](INCONNECT_MESSAGING_CRM_CONTEXT_CONTRACT.md#canonical-record-names-in-the-conversation-list)

**CC-03 F3–F10 · instalado en DEV-LOCAL-R1.** Navegación CRM autorizada,
selector de plantillas, diálogos de costos, indicadores por mensaje,
localización ES/EN, tablero, tarifas y presentación del cero sin moneda.
El operador aceptó visualmente las superficies probadas. El recorrido
autenticado acreditó Messaging, el Lead vinculado, el modal de costos,
el tablero y el catálogo. La aceptación financiera sigue siendo funcional
parcial. Quedan pendientes la verificación exacta de la estimación de «ga»,
el typecheck general y el empaquetado completo de producción. CC-03
permanece abierto. El filtro CRM conserva el vínculo exacto hasta que
exista una búsqueda compatible con la autoridad de Finanzas.
[Informe y procedimiento consolidado](INCONNECT_CC_03_MESSAGING_FINANCIAL_UX.md)

**REQ-MSG-001-C-R1 · fuente aceptada y ensayo aislado ejecutado.** Captura
transaccional de intenciones financieras, consumidor acotado con reintentos y
motor compartido con el recálculo manual. El Fast y la recuperación quedaron
acreditados en el clon. El ensayo verificó la corrección de ordenamiento
numérico de revisiones bigint en la secuencia 9 → 10 → 11. La instalación y
activación en DEV-LOCAL-R1 se acreditaron con la revisión híbrida. Una tarifa
publicada entra en las próximas evaluaciones aplicables. Los casos históricos
pendientes de tarifa conservan el recálculo autorizado.
[Contrato y gates](INCONNECT_MESSAGING_COST_ACCOUNTING.md#req-msg-001-c-r1--estimación-automática-durable)
[Ensayo físico](INCONNECT_MESSAGING_AUTOMATIC_COST_PHYSICAL_TRIAL.md)

**REQ-MSG-001-C-R1-R1 · aceptación operacional cerrada en DEV-LOCAL-R1.**
Captura continua,
ejecución ordinaria inicialmente horaria, recuperación técnica y
solicitudes autorizadas desde Messaging Costs. Instalado y activado en
DEV-LOCAL-R1 el 16 de diciembre con el Fast `1797462000000`, los calendarios
de BullMQ y el selector Redis acotado autorizado. El operador aceptó el ciclo
ordinario y la solicitud bajo demanda el 17 de diciembre de 2026. La
comprobación focal en PostgreSQL acreditó la procedencia de ambas revisiones,
una por mensaje, sin duplicación económica y con la entrega conservada.
[Aceptación operacional](INCONNECT_MESSAGING_COST_ACCOUNTING.md#aceptación-operacional-del-17-de-diciembre-de-2026)

**Facturación pendiente.** Tarifas comerciales reales, validación de
costos facturables y conciliación financiera. Quedan pendientes la capacidad
bajo carga comercial representativa, la verificación histórica de «ga», la
investigación del PDF histórico y la revisión final de permisos. CC-03
permanece abierto.

- Clasificar Marketing, Utility, Authentication y Service por separado de
  la condición facturable, gratuita o desconocida. Almacenar importes
  pendientes y desconocidos como estados distintos de cero. Distinguir
  estimación tarifaria, cargo conciliado y diferencia de conciliación.
- Aplicar tarifas versionadas por vigencia, mercado, categoría y moneda de
  facturación, con zona horaria y tramos cuando correspondan. La tarifa no
  se deduce del prefijo del remitente. Desde el 1 de octubre de 2026 Meta
  reanudó el cobro de Service y de Utility dentro de la ventana de atención.
  La cuota de Service es de 1.000 mensajes entregados al mes por número
  empresarial y se reinicia según la zona de la cuenta. Contemplar Free
  Entry Point, `free_tier`, las exenciones documentadas y el cambio en la
  tarifa Marketing de México. [Reglas de pricing de Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing#effective-october-1-2026)
- Conciliar volumen y costo por las dimensiones y granularidades admitidas
  por `pricing_analytics` del WABA. Registrar dimensiones, periodo, moneda,
  diferencias y trazabilidad. Mantener el carácter agregado de la
  conciliación sin convertirla en evidencia de un cargo individual.
  [Referencia de pricing_analytics](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/pricing_analytics/)
- Aplicar permisos específicos de información económica junto con Record
  Access y alcance por workspace. Prever Toques y dashboards con
  atribución verificable. Mantener un modelo extensible a costos de Twilio
  Voice en una implementación posterior.

### REQ-MSG-002 — WhatsApp flotante

REQ-MSG-002-A está instalado en DEV-LOCAL-R1 con una ventana por pestaña,
continuidad durante la navegación y apertura desde el vínculo CRM existente.
Pasaron el ensayo físico aislado y los gates del corte. El operador confirmó
apertura, minimización, restauración, navegación, envío real, actualización
de estados y el acceso permanente. La aceptación manual es parcial.
REQ-MSG-002-A-R1 parte del checkpoint del 16 de diciembre de 2026
(`f5d7d2e4ec`). El operador aceptó la fuente y R1 se instaló en DEV-LOCAL-R1
mediante un corte exclusivo del frontend. La sesión autenticada comprobó el
dock, el filtro sin conversaciones sin leer, Phone e Inbox. El operador
confirmó WhatsApp flotante, minimización, restauración, envío real,
actualización de estados, indicador azul, launcher de Voice y convivencia
visual de ambas ventanas.

**REQ-MSG-002-A-R2** consolida la cabecera en una acción **WhatsApp** de
apertura flotante contextual. La ficha conserva la acción de llamada y el
Inbox sigue disponible en la navegación lateral y el dock. R2 quedó
instalado en DEV-LOCAL-R1. La sesión autenticada comprobó el botón único,
la apertura flotante exacta con la ficha abierta y la presencia de **Llamar**.
El operador aceptó A + R1 + R2 en los escenarios probados y confirmó commit y
push en el checkpoint `63efef4d8b3d04ddda78c585d54e503c30587e2e`.
CC-04 sigue pendiente.
[Contrato y alcance](INCONNECT_MESSAGING_FLOATING_WORKSPACE.md)
[Corte y rollback de R2](INCONNECT_MESSAGING_FLOATING_WORKSPACE.md#corte-de-r2-del-16-de-diciembre-de-2026)

### REQ-TEL-001 — INCONNECT Telephony / Softphone

**Requisito confirmado. Estado al 15 de diciembre de 2026.**

- **Recuperación Voice confirmada el 15 de diciembre en DEV-LOCAL-R1.**
  El operador validó llamadas reales desde Twenty con
  `https://voice-dev.inconnect.mx` mediante el Named Tunnel `twenty-dev`.
  [Checkpoint operativo](INCONNECT_PROJECT_STATUS.md#checkpoint-del-15-de-diciembre-de-2026)
- **Voice Recovery R1 · configuración DEV sincronizada el 8 de diciembre.**
  El Request Inspector confirmó dos POST de TwiML con `502` por
  fallo DNS del hostname anterior. Ambos intentos fueron reservas
  sin rama de destino y quedaron fuera de CP-05 y CP-06. Nest,
  el Quick Tunnel y los tres campos DEV de Twilio están alineados.
  Pasaron el ingress, las firmas y la verificación del lanzador.
  Quedan las llamadas reales saliente y entrante, el endpoint estable
  y la propuesta para reflejar en el Softphone los desajustes conocidos.
  [Incidente y evidencia](INCONNECT_VOICE_INCIDENT_2026-12-07.md#voice-recovery-r1--sincronización-dev-del-8-de-diciembre-de-2026)

- **Voice V0 de salida validado en DEV-LOCAL-R1.** El operador autorizado
  llamó desde el botón **Llamar** de un Lead al único destino aprobado con
  Twilio Voice SDK 2.19.0. La segunda llamada se mantuvo estable con audio
  bidireccional y un tramo al celular de **47 segundos**. Tras el piloto, Voice
  volvió a `DISABLED`. [Estado del proyecto](INCONNECT_PROJECT_STATUS.md#checkpoint-del-24-de-noviembre-de-2026)
  · [Evidencia de Voice V0](INCONNECT_VOICE_V0_R2.md#evidencia-de-voice-v0)
- **Voice V1.2 instalado en DEV-LOCAL-R1.** Historial y duración en el CRM,
  estado del tramo destino y exclusión respaldada por PostgreSQL. Los
  pilotos confirmaron seis intentos, 139 s de conexión y el bloqueo observado
  desde otra pestaña. Quedan la reproducción controlada de `No answer` y
  `canceled`, y la captura del HTTP 409.
  [Voice V1.2](INCONNECT_VOICE_V1_2.md)
- **Voice V1.3 y UI Polish cerrados.** El operador reportó Keypad y los
  selectores de audio visibles durante una llamada real en DEV-LOCAL-R1.
  El usuario aprobó el diseño a partir de capturas simuladas. Quedan
  pendientes la recepción remota de DTMF, la compatibilidad con hardware
  y navegadores no probados y la revisión visual durante una llamada real.
  [Voice V1.3](INCONNECT_VOICE_V1_3.md)
- **Voice V1.4 funcionalmente validado en DEV-LOCAL-R1.** Phone, búsqueda,
  marcación vinculada y sin Lead, remarcación real y Recents se comprobaron
  en el piloto. El administrador conserva el modo de desarrollo persistente.
  Sigue pendiente confirmar la recepción remota de DTMF. La visibilidad de
  llamadas vinculadas en Recents está limitada a la coincidencia del teléfono
  visible actual del Lead con el destino histórico.
  [Voice V1.4](INCONNECT_VOICE_V1_4.md)
- **Seguimiento de V1.4.** Creación manual de Lead desde una llamada
  sin asociación y asociación posterior mediante un flujo autorizado.
- **Futuro opcional · Answering Machine Detection (AMD).** Evaluar la
  detección de persona y contestador, con resultado indeterminado cuando
  corresponda. Diseñar el colgado automático configurable y la clasificación
  comercial, preservando el resultado telefónico y su evidencia. La adopción
  requiere evaluar exactitud, latencia, coste y autorización por entorno.
  [AMD de Twilio](https://www.twilio.com/docs/voice/answering-machine-detection)
- **Voice V2.** Piloto de recepción y salida validado en DEV-LOCAL-R1 con
  un operador explícito, coincidencia exacta de Lead propio, Device global
  y persistencia. R1 y el refinamiento del softphone cierran el piloto
  de desarrollo. [Voice V2](INCONNECT_VOICE_V2.md)
- **Voice V2.1, R1 y UI/UX Polish.** Piloto cerrado y habilitado en
  DEV-LOCAL-R1. El operador aprobó el selector y confirmó el fallback
  del propietario desconectado. Cuatro ofertas sin Lead acreditan
  la alternancia del pool general. Queda la concurrencia de dos
  llamadas telefónicas reales y el alcance de evidencia individual
  registrado en el cierre. [Voice V2.1](INCONNECT_VOICE_V2_1.md#cierre-del-piloto-en-dev-local-r1)
- **Voice V3 R1 cerrado en DEV-LOCAL-R1.** El piloto manual confirmó
  audio y transferencias. En las tres llamadas correlacionadas se
  confirmaron cierre, duración e historial de seis transferencias
  completadas y un rechazo asistido. Sigue pendiente correlacionar la
  cancelación asistida y el rechazo directo reportados, además de la
  concurrencia telefónica real, DTMF remoto en Conference y la
  reconciliación con pérdida de callbacks.
  [Cierre de Voice V3 R1](INCONNECT_VOICE_V3.md#cierre-funcional-y-operativo-de-r1-en-dev-local-r1)
- **UX de Voice.** Completar el español de transferencias, retirar el
  último resultado cuando corresponda y comprobar cómo se actualiza
  `Pending confirmation` al finalizar. Conservar la redacción CRM según
  Record Access.
- **Voice V4 R2 · grabación instalada y validada para los escenarios
  comprobados en DEV-LOCAL-R1.** Cinco audios locales con consentimiento,
  reproducción en Recents y Calls incluso Offline, y transferencia
  directa con captura. Quedan pendientes las variantes de privacidad,
  la prueba sin consentimiento y la respuesta directa para Voice Test.
  [Cierre R2](INCONNECT_VOICE_V4.md#cierre-funcional-y-operativo-focalizado-de-r2)
- **Supervisión y métricas de Voice.** Pendiente la vista agregada y
  filtrada por período, ejecutivo y Commercial Team, con cobertura de
  llamadas activas cuando se apruebe su alcance. Reutilizar los
  indicadores por Lead y las identidades ya persistidas.
- **Pendiente operativo.** Validación y autorización para producción,
  consentimiento, retención y políticas operativas.

Alcance funcional del requisito original:

- Twilio voice telephony with a browser-based softphone embedded in Twenty; inbound and outbound calls; click-to-call directly from a CRM Lead.
- Transfer active calls between executives and coordinators; record calls where configured and permitted.
- Associate call activity with the matching Lead and show call count, duration, and available recordings in the corresponding CRM record.

Confirmed inbound routing:

- **A — Known caller with a matching Lead:** route to the Lead owner.
- **B — Known caller whose Lead owner is busy:** Round Robin among available executives in the owner's Commercial Team.
- **C — Unknown caller without a matching Lead:** Round Robin among available executives in the general eligible pool.

Ambiguous phone matches, no available agents, failed transfers, offline owners, and disconnected calls require design before implementation; no fallback behavior is specified.

Authorization, recording consent, retention, and Twilio Voice integration must each be evaluated separately. Voice uses its own configuration and authority. Reuse existing INCONNECT concepts where appropriate, without assuming WhatsApp permission flags, Conversations, or provider transport apply to voice.

#### Voice V5 · decisión de alcance

INCONNECT descartó el formulario de resultado comercial y próximo
contacto. Se retiran del roadmap de Voice la disposición manual
obligatoria, su catálogo, comentarios, asignación y vencimiento
asociados, y cualquier bloqueo de llamadas o cambio automático de
Etapa o Fase del Lead. Las tareas generales de Twenty conservan su
flujo y alcance.

El CRM ya presenta historial por Lead, intentos, llamadas contestadas,
tiempo conectado, participantes, transferencias y grabaciones. La
supervisión y los agregados por ejecutivo, equipo y período se podrán
reconsiderar en una fase independiente sobre esas capacidades, con
Record Access aplicado antes del cálculo. La supervisión sigue
pendiente de decisión.

#### Observaciones de UX de Voice V4 R2 y validación de R3

R3 aborda el reproductor, ajuste de Calls y Recents, nombres según
permisos, textos de Voice y los resultados de transferencia transitorios.
Se conserva esta lista como evidencia del piloto de R2 y como lista de
comprobación visual de R3.

- El reproductor nativo supera el ancho del softphone y recorta
  controles y textos.
- El reproductor blanco desentona en modo oscuro.
- Calls recorta horizontalmente las fechas.
- «Workspace member» aparece en lugar del nombre del ejecutivo.
  Resolver la presentación con identidad visible según Record Access.
- Hay textos mezclados en inglés y español.
- La duración visible en el reproductor difiere aproximadamente un
  segundo de la informada. En el piloto la diferencia entre segundos
  del proveedor y marcos MP3 fue de hasta 0,611 s. Definir la
  convención de presentación.
- «Transfer completed» permanece visible después de la transferencia.
- R3 reemplaza el menú nativo por controles propios. La descarga
  explícita permanece sujeta a su permiso independiente.

#### Arranque diario de DEV-LOCAL-R1 desde Windows

DEV-LOCAL-R2 Lite incorpora el acceso directo manual y conserva
DEV-LOCAL-R1. La sincronización de las tres URLs de Twilio DEV requiere
confirmación del operador. El endpoint HTTPS estable sigue pendiente de
una intervención aparte. [Uso diario y recuperación](INCONNECT_OPERATIONS_AND_UPGRADES.md#arranque-diario-desde-windows-dev-local-r2-lite)

### CC — Communication Channels / Multi-line Voice / Multi-sender Messaging

**CC-01 instalado en DEV-LOCAL-R1 el 9 de diciembre de 2026.** Settings
permite administrar canales por workspace, su estado y sus asignaciones a
Commercial Teams y personas. Chrome autenticado comprobó el recorrido
administrativo y se retiró la muestra sintética. El operador aceptó
CC-01 y creó Canal Digital. La resolución de elegibilidad queda disponible para las
fases de integración.
[Contrato, Fast e instalación](INCONNECT_COMMUNICATION_CHANNELS_CC_01.md)

El requerimiento registrado el 8 de diciembre de 2026 contempla varios
canales por workspace. Digital, Tradicional y Marketing son ejemplos.
En fases posteriores, cada canal podrá disponer de sus propias conexiones,
números de Twilio Voice y remitentes de WhatsApp, incluidos recursos en
distintas cuentas o subcuentas de Twilio.

#### CC-02 + R1 aceptado en DEV-LOCAL-R1

El 9 de diciembre de 2026 el operador confirmó la aceptación funcional
personal de **CC-02 + R1** con **Línea principal Digital** en **Canal
Digital**, en modo multicanal. La llamada entrante real funcionó tras
recuperar el Quick Tunnel y sincronizar los endpoints autorizados. La
saliente real había quedado validada con historial, grabación y
actualización de Toques. El softphone reutiliza Voice y Conference y
mantiene el registro receptor por conexión.
[Contrato y aceptación funcional](INCONNECT_COMMUNICATION_CHANNELS_CC_02.md#aceptación-funcional-del-operador)

#### Validación pendiente de CC-02

- Probar llamadas reales con múltiples líneas y cuentas de Twilio.
- Validar el recorrido con usuarios de permisos limitados.
- Comprobar físicamente el aislamiento entre workspaces.

#### Operación futura de Voice

- Sustituir el Quick Tunnel temporal por un ingress persistente.
- Investigar las interrupciones recurrentes de WSL.
- Mejorar la detección de disponibilidad real del ingress de Voice.

#### Alcance pendiente

- **CC-03 instalado en DEV-LOCAL-R1, modo legacy.** Pendientes el
  primer remitente WhatsApp de desarrollo en Canal Digital, el ingress
  HTTPS dedicado de Messaging, la activación y las pruebas reales con
  múltiples cuentas, usuarios limitados y workspaces aislados.
  [Contrato y Fast](INCONNECT_COMMUNICATION_CHANNELS_CC_03.md)
- **CC-04.** Definir acceso y filtros por canal para historial y actividad
  comercial, con los agregados, búsquedas y reglas CP-05 y CP-06 vigentes.
  [Implementación y corte acreditado en DEV-LOCAL-R1](INCONNECT_COMMUNICATION_CHANNELS_CC_04.md).
- Definir la operación productiva de los canales y sus equipos, los destinos
  autorizados, el traslado de un número utilizado a otro canal, y las reglas
  de overflow y transferencias entre canales o conexiones.

#### Dependencias

- **ProviderConnection y Messaging.** Reutilizar `ProviderConnection` donde
  corresponda y conservar el aislamiento por workspace y por conexión, la
  autenticación y correlación de webhooks, la idempotencia y el flujo de
  envío existente. [Autoridad de Messaging](INCONNECT_MESSAGING_AUTHORITY_CONTRACT.md)
  · [Entrega](INCONNECT_MESSAGING_DELIVERY_CONTRACT.md)
- **Commercial Teams, Record Access y Owner Integrity.** Reutilizar los
  equipos y membresías vigentes. La autorización de canal se suma a los
  permisos estándar de Twenty, la política de operación de INCONNECT,
  Record Access y Owner Integrity cuando esté configurada.
  [Contrato de seguridad](INCONNECT_SECURITY_CONTRACT.md)
- **Voice.** Integrar la selección de línea y el alcance del número receptor
  con el softphone, la distribución, las transferencias y el historial de
  REQ-TEL-001, preservando la autoridad propia de Voice.
  [Distribución Voice](INCONNECT_VOICE_V2_1.md) · [Transferencias](INCONNECT_VOICE_V3.md)
- **F13.** Preservar la resolución telefónica exacta, el enlace unidireccional
  y el alta automática únicamente ante un `NO_MATCH` fresco con autoridad
  habilitada y lista. Crear un Lead no concede acceso de lectura.
  [F13 y Common ORM](INCONNECT_F13_AND_ORM_CONTRACT.md)
- **CP-05.** Conservar los agregados y el historial del Lead exacto dentro
  del alcance autorizado, con una fila por llamada comercial lógica y una
  por mensaje. [Toques](INCONNECT_COMMERCIAL_PROCESS_CP_05.md)
- **CP-06.** Preservar la evaluación de la evidencia persistida de llamadas
  comerciales del Lead exacto, con la clasificación y los umbrales vigentes.
  [Requisitos de contacto](INCONNECT_COMMERCIAL_PROCESS_CP_06.md)

Quedan por definir los canales definitivos, los números y remitentes, las
cuentas y subcuentas, las políticas de acceso y las reglas de enrutamiento.
CC-03 y CC-04 conservan su propio alcance y autorización. La ejecución del Fast y cualquier cambio de configuración local o
remota requieren autorización específica.
