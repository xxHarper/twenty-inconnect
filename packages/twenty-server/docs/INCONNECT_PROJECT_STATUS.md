# Twenty INCONNECT — estado canónico del proyecto

Checkpoint del **2026-11-10**, America/Mexico_City. Checkout de aquel registro en
`feature/inconnect-lead-management`, HEAD
`6b30325a2e3c06be23c2c6740cf397f694efdd8a`, índice vacío y sin cambios en
archivos versionados. El único archivo sin seguimiento era
`packages/twenty-docker/inconnect-staging/__pycache__/test_prepare_staging_build.cpython-314.pyc`.
Se revisaron fuentes, commits y registros existentes en modo lectura, sin
repetir pruebas ni inspeccionar servicios o infraestructura.

Este documento reemplaza las etiquetas de estado anteriores cuando existe
la evidencia aquí identificada. Los contratos técnicos permanecen obligatorios;
una aceptación nunca levanta gates de ejecución. «Fuente implementada»,
«ACCEPTED SOURCE-ONLY», «demostración visual», «validación física de desarrollo»,
«instalado en un entorno», «activado» y «desplegado» son afirmaciones distintas.
La evidencia física describe el entorno y el momento de su comprobación.

## REQ-LIR-001 · revisión del 22 de diciembre de 2026

**IMPLEMENTED / INSTALLED / COMMERCIAL ACCEPTED — PHYSICAL CONCURRENCY PENDING.**
Estado vigente al cierre comercial del 22 de diciembre, exclusivamente en
DEV-LOCAL-R1. Concurrencia física PostgreSQL BLOCKED, sin aceptación integral,
readiness de producción ni cierre definitivo del requisito.

Cronología del checkpoint: al inicio se verificaron la fuente, instalación
normal y publicación de autoridades de identidad/atribución y FHT. Se incorporaron identidad
CRM común, reserva de teléfono/correo e identidades históricas, autoridad
privada de reingreso compuesta con Common Update y CP-04, orden causal,
contador idempotente, atribución de conversión de Folio, historial autorizado,
avisos de Messaging y soporte FHT de campos compuestos. Se preservaron las
fuentes tras el apagado y el índice sigue vacío. Se preservaron las 255
pruebas previas; el consolidado de las últimas ejecuciones por suite es 329
pruebas (298 backend y 31 frontend). Se reconstruyeron twenty-shared y
twenty-ui; typecheck frontend completo exit 0, backend exit 2 por tres
diagnósticos en archivos idénticos a HEAD. Se recuperaron los PostgreSQL y
Redis dedicados y la API/Vite del entorno. Previa copia verificada e inspección
de tracking, el runner oficial instaló los Fast 1797958800000 y 1797958800001;
cuatro filas completas y ocho tablas nuevas, CRM conservado. Se publicó el
release privado con salud local 200. Se verificaron metadata y 19 campos FHT
rev. 7, se aprovisionó el principal privado de reingreso con permisos mínimos
y se recargó el binding. La sesión autenticada del operador publicó las
autoridades: siete teléfonos y dos correos reservados, 14 campos de
atribución, triggers habilitados. FHT revisión 8 con 23 campos activos,
los 19 originales más correo, giro, name y phone; digests CRM e historial
previos conservados. En esa ventana los consumidores permanecieron detenidos y F13 deshabilitado.
La prueba CRM autorizada descubrió y corrigió el ORDER BY raw del historial
LIR, cuyo lector fue recompilado y publicado focalmente. Lead sintético con
dos reservas vigentes y dos retiradas, 14 entradas FHT y dos transiciones
CP-04; Folios ISO-900171 vinculado con snapshot EXTERNO_REFERIDO e
ISO-900172 independiente con snapshot vacío. Digests preexistentes
preservados. Voice, Messaging y Lead Capture disponen de sus proxies
loopback anteriores, 16 checks de rutas locales aprobados.
El aprobador automático rechazó el fixture PostgreSQL aislado aun con
autorización específica del operador. Siguen pendientes concurrencia física,
validación integral Common ORM, activación y aceptación comercial. PG0/PG1,
Stage C5 y exact-upgrade operativo conservan sus gates.
[Contrato y estado de trabajo](INCONNECT_LEAD_INTAKE_REENTRY.md)

**Cierre de aceptación integrada, 22 de diciembre:** el operador aceptó las
329 pruebas de fuente, FHT/CP-04, dos Folios sintéticos y checks locales.
Se confirmó la discrepancia de Owner de Folio: metadata sin relación de
propiedad y Record Access rev. 7 sólo para Lead. Con respaldo custom
verificado y autorización explícita se creó mediante metadata oficial una
relación Owner independiente a Workspace Member, se asignaron los 13 Folios
activos al Admin elegido por Alberto y se preservó el Folio eliminado.
Record Access rev. 8 gestiona ambos objetos, conserva las siete policies
Lead y añade las cuatro Folio del contrato (Owner obligatorio y default
`self`). Caché recomputada y digests de permisos estándar preservados.
Con autorización adicional se creó ISO-900173 mediante el CRM omitiendo
Owner y Lead; `self` se aplicó al Admin creador y la atribución quedó vacía.
14 Folios activos con Owner, uno eliminado íntegro, tres snapshots (dos
previos idénticos). Ejecutivo/Coordinador carecen de usuarios asignados en
el workspace; quedan pendientes pruebas con identidades humanas autorizadas.
FHT rev. 8, 23 campos, 14 entradas sintéticas, reservas históricas y dos
transiciones CP-04 permanecen acreditados.

Se recuperaron únicamente webhook-queue DB15 y el Named Tunnel existente
`twenty-dev` con autorización específica. Cuatro jobs sin destinos externos
completados, cero pendientes/fallidos en webhook; verificación del conector
`/ready` y challenge HTTPS Messaging 403, seis checks HTTPS Voice/Lead Capture
aprobados. Entró un mensaje normal, con Conversation nueva no vinculada y
recibo procesado, sin efecto comercial LIR; las filas de Messaging anteriores
coinciden con el respaldo y todos los datos sintéticos se conservaron. Cron
y Lead Capture siguen detenidos con sus recurrentes vencidos preservados por
decisión del operador. F13, Voice outbound, carga histórica y recuperaciones
de proveedores siguen deshabilitados según alcance autorizado.

La aceptación del pipeline Meta/WhatsApp y concurrencia PostgreSQL real
continúan pendientes. El rechazo automático de ejecución del fixture LIR
persiste, aun con autorización previa de Alberto. Requiere revisión favorable
específica y no cambia PG0/PG1, Stage C5 o exact-upgrade. El typecheck backend
mantiene exit 2 por los tres diagnósticos preexistentes; frontend exit 0.
La evidencia persistente está en
`.cache/inconnect-lir-20261222/close-technical/integrated-acceptance/` y el
[contrato LIR](INCONNECT_LEAD_INTAKE_REENTRY.md#cierre-de-aceptación-integrada--22-de-diciembre-de-2026)
detalla el fixture, las autorizaciones pendientes y la matriz de aceptación.

**Continuación de aceptación, 22 de diciembre:** Lead Capture recuperado con
autorización específica, consumidor exclusivo DB15 del release LIR, página y
formulario DEV rev. 5 suscritos y conciliación normal sin pendientes previos.
Meta A generado manualmente por Alberto, admitido por recuperación. Detectado
un marcador Graph `inbox_url` sin valores, corregido focalmente y verificado
con 14 pruebas de la suite Lead Capture (330 consolidadas; las 329 previas
preservadas), Prettier y typecheck focalizado exit 0. Typecheck completo más
reciente interrumpido por timeout exit 124, último diagnóstico completo
exit 2 con los tres preexistentes. SWC y publicación del lector con respaldo,
reinicio exclusivo de worker autorizado. Reintento oficial del recibo A rev. 5
concluyó CREATED, un Lead nuevo, ledger NEW, contador cero, Fecha IU de origen,
Owner fijo Admin, dos reservas activas, par CP-04 inicial, 16 FHT y atribución
orgánica real. Dos reenvíos autenticados de A HTTP 200, contador de duplicados
0→2, Lead, ledger, FHT y Outbox idénticos. CP-04 impidió mover A con fuente
Meta sin llamadas exigidas; se conservó A y se preparó un único control
sintético Externo–Referido, unidad NORMAL y Owner Supervisor distinto del
Owner fijo Meta, transición real a Intento de contacto / En espera de
respuesta. Meta B concluyó REENTRY sobre el mismo UUID A, contador 1, Fecha IU
13:17:31, Owner preservado, correo nuevo y anterior reservado históricamente,
siete FHT LEAD_CAPTURE. Meta C REENTRY por correo sobre mismo UUID, teléfono
nuevo y anterior reservado históricamente, contador 2, Fecha IU 13:28:24,
único Lead físico, Owner idéntico y 29 FHT acumuladas acreditadas. Pendientes
concretado ya preparado con unidad Normal y demás recorridos. Reingreso real
del control CP04 acreditó retorno Intento de contacto / En espera de respuesta
→ Pendiente de contactar / En la cola, FHT real de ambos campos, contador 1 y
Owner Supervisor intacto aunque formulario asigna Admin. Cron y F13 siguen
diferidos; concurrencia física mantiene bloqueo del revisor automático. No
hay sesiones humanas Ejecutivo/Coordinador asignadas; escenario mínimo
documentado en `close-technical/final-acceptance/review-and-human-acceptance.md`.
Evidencia del nuevo ingreso en `close-technical/final-acceptance/`.

Alberto autorizó automatizar los restantes tests sintéticos de Meta bajo
la condición de no crear registros indeseados en Salesforce. Graph devolvió
la suscripción de Twenty DEV, pero el diagnóstico Meta también muestra
Salesforce Lead Capture sin problemas y el contrato anterior confirma su
suscripción. Falta evidencia de exclusión efectiva de este formulario DEV.
La plaza única de `test_leads` está ocupada por el test sintético REENTRY
del 18/12; no se alteró. Los POST y DELETE quedan pendientes de comprobar
la condición. Evidencia `final-acceptance/meta-graph-automation-readiness.md`.
El operador informó envío manual del control concretado. Conciliación
ordinaria completa hasta 14:03 CDMX sin error ni recibo adicional. Control
con etapa/fase y Owner idénticos, Fecha IU/contador aún nulos, cero eventos
Meta asociados y snapshot ISO-900171 exactamente preservado. Evidencia
`final-acceptance/converted-reentry-pending-1403.json`; reingreso, aviso
comercial y segundo snapshot pendientes. Lead Capture sigue operativo en el
alcance autorizado, con cron financiero y F13 diferidos.

Reconciliación 14:33 CDMX: Graph v26.0 confirmó página y formulario DEV
correctos, única plaza del 18/12 también presente en `leads` sin filtro.
Los IDs A/B/C/CP04 ya no son accesibles desde Graph (HTTP 400, 100/33),
pero los siete recibos locales coinciden en formulario/página y las pruebas
previas se conservaron. C mantiene estado final REENTRY, contador 2,
Owner, teléfono/correo y 29 entradas de historial. D aún no llegó, con
conciliación sin error, y no se duplicó. Salesforce figura Conectado con
última entrega de datos a las 14:21 CDMX. El administrador de acceso Meta
confirma acceso por defecto de todos los CRM conectados de esta página.
Falta acreditación de filtro efectivo del formulario DEV en el conector.
No se identifica el formulario de la última entrega. Sin creaciones ni
eliminaciones adicionales. Evidencia
`final-acceptance/meta-reconciliation-1427-summary.md`.

Alberto confirmó exclusión específica del formulario DEV en su conector
Salesforce, autorizó continuar sin cambios externos de configuración. Se
retiró exclusivamente el test sintético finalizado del 18/12 y Graph oficial
`test_leads` creó D `2245439626348628`. Recuperación worker real REENTRY a
14:45 en un intento. Cliente concretado con Owner, etapa y fase conservados,
contador 1, Fecha IU de origen 14:40:10, doce FHT LEAD_CAPTURE y aviso
comercial observado en sesión Admin. El Folio ISO-900171 quedó íntegro.
ISO-900174 se creó por acción CRM normal vinculada al mismo Lead; Owner por
creador y snapshot nuevo igual al ledger D, fuente META frente a
EXTERNO_REFERIDO del histórico. Todas las instantáneas y Folios anteriores
idénticos. Meta orgánico, prueba de campañas diferentes pendiente. Se
retiró únicamente el test D en Meta tras conservar evidencia completa.
`final-acceptance/converted-graph-crm-acceptance.md`.
Conflicto Meta `1483356390600421`, teléfono vigente C y correo vigente CP04,
terminó REVIEW AMBIGUOUS_IDENTITY a 14:51, un intento, auditoría durable, sin
recordId, Outbox ni cambio de Leads, reservas, ledger, FHT o Folios.
Se conservó revisión local y se liberó únicamente el test Meta para el
siguiente caso. Evidencia `final-acceptance/meta-conflict-verified.json`.
Identidad histórica Meta `1184670564150856` se recuperó a 15:03 tras
META_UNAVAILABLE temporal del escaneo. REVIEW HISTORICAL_IDENTITY_REVIEW,
un intento, sin recordId/Outbox, reserva retirada y todos los digests
controlados íntegros. El test queda en Meta, recibo finalizado. Inspección
autorizada F13: rev. 0, principal/tupla nulos, auto-create false, Attention
DISABLED. Webhook queue idle pero worker financiero previo sin binding ni
código LIR, dos Outbox inbound pendientes y dos costos pendientes, sin lease.
Necesita recarga focalizada y autorización separada de aprovisionamiento/
activación F13. Cron financiero sigue diferido. Evidencia
`final-acceptance/meta-historical-verified.json` y
`final-acceptance/messaging-acceptance-preflight/preflight.json`.
Autorizada recarga acotada webhook LIR PID 150423 DB15; API, Lead Capture,
cron/costos diferidos y Outbox previos preservados. Dos ingress sintéticos
locales firmados: +12025550148 vigente vinculó Conversation a C sin modificar
su Lead, +12025550147 histórico conservó Message/Conversation no vinculada
y revisión durable HISTORICAL_IDENTITY_REVIEW. UIs CRM context confirmadas.
Sin comunicaciones externas. Provisión F13 oficial con respaldo exit 1
por tupla inicial nula; identidad técnica parcial sin credenciales ni Role,
target o tokens, sin permisos nuevos. Record Access rev. 8 y FHT conservados,
CRM y tracking iguales. Requiere tupla deshabilitada y reintento con Owner
aprobado; activación temporal separada. Evidencia
`final-acceptance/messaging-local-and-f13-progress.md`.

**15:41 CDMX:** provisión F13 reintentada con tupla deshabilitada y Owner
Supervisor aprobados, exit 0 y respaldo verificado. Record Access revisión
9 conserva revisión 8 y agrega sólo policy técnica F13; FHT revisión 8
intacta. Un tercer reingreso posterior C cambió el teléfono a +12025550150
conservando Conversation histórica y todos sus dependientes. Corregida la
UI Composer para ver el historial autorizado sin SEND; 25 pruebas y
typecheck frontend completo exit 0, artefacto Vite publicado con respaldo.
Total focalizado 355 pruebas (299 backend, 56 frontend). Un mensaje
sintético posterior del teléfono retirado produjo LINKED_IDENTITY_REVIEW;
detalle, mensajes y contexto de la Conversation denegados mediante API
autenticada, sin modificación del Lead ni relink. Ventana F13 aislada
autorizada acreditó READY_FOR_RUNTIME y un único nuevo Lead por WhatsApp
local firmado, Owner Supervisor, fuente WHATSAPP, contador 0, Fecha IU
15:40:54 y 8 FHT, Conversation enlazada. Meta test auténtico anterior
15:40:51 aún no admitido al crear ese Lead. F13 deshabilitado de nuevo,
proxy 34081 restaurado, otros servicios intactos, sin comunicaciones reales.
`final-acceptance/messaging-local-and-f13-progress.md`.

**15:48 CDMX:** el Meta auténtico anterior 15:40:51 se recuperó 15:45 y
produjo REENTRY sobre Lead creado por WhatsApp local 15:40:54. Sólo tipo y
contador (1) cambiaron, con FHT real; perfil, Owner, Fecha IU, estado y
atribución vigente preservados. Nuevo Meta Graph 15:45:31, admitido por
notificación firmada local del mismo ID/fecha, con lectura de datos real,
REENTRY contador 2, fuente META, perfil y Fecha IU actualizados, mismo
Owner Supervisor, 21 FHT y tres eventos. Mensaje ordinario posterior reutilizó
Conversation con registro comercial, ledger e historial iguales. Se
conserva test Meta finalizado en la plaza. El estado operativo final cotejado
confirma F13 y Attention deshabilitados, Record Access rev. 9 y permisos
exactos, FHT rev. 8/23 campos, tracking intacto, dos workers LIR, proxies
restaurados, cron diferido con dos recurrentes y cuatro Outbox reales previos
sin procesar. Evidencia `final-acceptance/late-meta-verified.json`,
`latest-meta-verified.json`, `local-messaging-late-ordinary/verified.json` y
`messaging-final-runtime/verified.json`. Permanece pendiente la aceptación
física concurrente por rechazo del revisor automático, sesiones comerciales
reales, cobertura de campañas publicitarias distintas (tests Graph
orgánicos) y, si se requiere, entrada WhatsApp de origen real. La evidencia
integrada local y de Meta es recuperable. Backend no PASS, frontend exit 0.
Sin aceptación integral, commit ni cambio de gates históricos.

**16:13 CDMX:** recuperada evidencia definitiva del concretado sin nueva
prueba: estado y Owner intactos, Fecha IU de origen, contador 1, aviso
comercial visible y Folio ISO-900171 preservado, snapshot nuevo ISO-900174
exacto. Atribución publicitaria con dos conjuntos sintéticos acreditada
por Common ORM real mediante Core GraphQL autenticado; Lead único con
Owner Supervisor, Folios ISO-900175/900176 con Owner Admin creador,
instantáneas A y B (Campaign, Ad Set y Ad, IDs de 18 dígitos exactos), seis
cambios FHT MANUAL, snapshot A y todos los Folios anteriores conservados.
Sin campañas publicitarias pagadas ni evento de proveedor fabricado.
`final-acceptance/campaign-snapshots/acceptance.md`. Se conserva el
bloqueo de concurrencia física y se autorizó el recorrido de dos cuentas
humanas sintéticas y recepción WhatsApp real acotada, pendientes de las
identidades y del origen controlado indicado por el operador.

**16:49 CDMX:** las dos cuentas sintéticas humanas se registraron,
asignaron a los Roles existentes y al único equipo nuevo autorizado, con
cachés recomputados y equipos anteriores íntegros. Ejecutivo lista de
Folios inicial cero, formulario sin Número Folio (solo lectura estándar)
y sin Owner. Alta intentada sin registro/recibo RC-01, reconciliado.
Restricción CUA de Firefox impide completar las pruebas automatizadas de
sesiones; se solicitaron acciones manuales agrupadas. WhatsApp de origen
real acreditado a 16:46:10: Receipt PROCESSED, Conversation existente,
Outbox inbound publicado, sin cambio de Lead ni incrementos de ledger/FHT,
F13 y Attention deshabilitados. Evidencia `final-acceptance/whatsapp-real/` y
`human-folio-acceptance/`. Pendientes Folios/access de sesiones humanas y
concurrencia física bloqueada. Las 355 pruebas se conservan.

**17:01 CDMX:** pruebas comerciales finales cerradas por sesiones humanas
Ejecutivo/Coordinador, capturas del operador y cotejo físico exit 0.
Dos Folios independientes ISO-900177/ISO-900178, Owners respectivos por
default `self`, creadores y recibos RC-01, snapshots vacíos íntegros.
Ejecutivo visualizó un Folio propio, Coordinador dos del equipo y Alberto
confirmó las denegaciones de acceso fuera de alcance y Owner Integrity.
El Admin completó sólo el número ISO-900177 en el UUID existente sin cambio
de Owner ni de snapshot. Los 18 Folios y seis snapshots anteriores
preservados. Número Folio restringido por permiso de campo preexistente
del Ejecutivo, observación comercial pendiente de revisión separada.
Roles, Record Access rev. 9, FHT rev. 8/23 campos, tracking, cuatro Outbox
reales previos intactos. Todos los recorridos comerciales autorizados y
WhatsApp real acreditados. La única obligación indispensable remanente es
concurrencia física; `close-technical/physical-review-request.md` contiene
operación exacta, hashes, alcance y bloqueo de revisión. Sin aceptación
integral mientras no se acredite físicamente, sin escrituras Git.

Resolución focal del bloqueo: **C — BLOCKED**. El operador ya autorizó el
fixture específico; el rechazo efectivo del entorno continúa vigente y no hay
procedimiento de revisión independiente disponible en esta sesión. Los gates
PG0/PG1, Stage C5 y exact-upgrade operativo pertenecen al alcance histórico F13
y permanecen bloqueados. Se verificaron por lectura los hashes del script y
la suite de siete casos. Se conservan el fixture, sus evidencias y las 355
pruebas unitarias acreditadas. El único cierre indispensable de REQ-LIR-001
es la concurrencia física. Se prepara un checkpoint parcial para el operador;
el versionado Git corresponde exclusivamente a Alberto.

## Checkpoint del 21 de diciembre de 2026

**REQ-FHT-001 · instalado, activado y verificado en DEV-LOCAL-R1.** El operador confirmó
el cierre operacional y versionado de REQ-LC-001 y autorizó la entrega
integrada de Field History Tracking para Lead. Se implementó el Fast
`1797872400000`, configuración por metadata, captura transaccional y consulta
autorizada desde la ficha. El operador aceptó 179 pruebas de fuente en 14
suites. Con autorización específica se instalaron los Fast 1797872400000,
1797872400001 (tipo INSERT/UPDATE) y 1797872400002 (almacenamiento previsto
del distribuidor manual integrado), previa verificación, respaldo y runner
oficial. La compatibilidad de layout PostgreSQL 18 y la lectura real de
metadata tuvieron correcciones focalizadas. Se habilitaron 20 campos reales
de Lead, revisión 5. Pasaron edición manual autenticada, API REST, Common
ORM, lote, concurrencia, rollback, idempotencia, desactivación/reactivación,
transferencia de Owner por distribuidor manual, permisos y paginación
desde la ficha. Se conservaron los Leads existentes, Folios, recibos,
atribución y reglas comerciales de REQ-LC-001, Voice y Messaging. Se
documentó la extensión futura a Folio y el backlog conceptual de WhatsApp
y correo. REQ-LD-001 permanece en backlog. La aceptación y versionado
finales corresponden al operador.
[Contrato y evidencia operacional](INCONNECT_FIELD_HISTORY_TRACKING.md#verificación-operacional--dev-local-r1--21-de-diciembre-de-2026)

## Checkpoint del 18 de diciembre de 2026

**REQ-LC-001 · cierre operacional aceptado en DEV-LOCAL-R1.** El operador
aceptó los resultados finales y autorizó exclusivamente el cierre documental.
Se acreditaron el Fast 1797526800000, unicidad física, worker dedicado,
OAuth en ventana emergente, conexión Tec Inconnect y formulario exclusivo
de Inconnect Soluciones. El lead Meta de prueba 1480441646875404 ingresó por
conciliación y conservó su atribución y Owner fijo. La revisión 5 activa
contiene 17 mapeos de respuestas, valores fijos y metadata de Meta, con
dos campos personalizados y 12 campos publicitarios autorizados para el
principal técnico sin ampliar sus demás permisos.

Meta confirmó la muestra oficial del webhook y Twenty descartó el
formulario de muestra ajeno. Un replay HTTPS controlado del primer lead
acreditó la convergencia con recuperación y la deduplicación. El alta
1559479042896180 ingresó por un aviso HTTPS firmado controlado, con
respuestas recuperadas de Meta. El reingreso 2586147438538272 ingresó por
conciliación ordinaria y obtuvo REENTRY a las 21:58:02 UTC. Los dos recibos
independientes y sus Outbox apuntan al mismo Lead, cuya identidad, Owner,
atribución inicial y estado comercial se conservaron exactamente. Los
dos tests previos se retiraron únicamente en Meta tras la autorización y
verificación de su identidad; los registros CRM se conservaron. Voice,
Messaging, los demás servicios y Salesforce Lead Capture se preservaron.

La revisión y publicación de Meta y la entrega nativa de un Lead real por
webhook quedan pendientes previos a producción. La aplicación continúa
sin publicar, con la limitación de webhooks de prueba del panel. El
versionado corresponde al operador. REQ-FHT-001 y REQ-LD-001 quedan en
backlog sin iniciar.
[Contrato, procedimiento y evidencia](INCONNECT_LEAD_CAPTURE.md#verificación-del-mapeo-publicitario--18-de-diciembre-de-2026)

## Checkpoint del 17 de diciembre de 2026

**CC-04 · instalado y verificado en DEV-LOCAL-R1.** El operador aceptó la
fuente y autorizó el corte de API y Vite. El navegador autenticado verificó
Calls, Recents, Toques, grabaciones, el requisito de contacto de CP-06 e
Inbox. La denegación anónima y el cotejo de conservación pasaron. Queda
pendiente el versionado por el operador.
[Corte y alcance de la comprobación](INCONNECT_COMMUNICATION_CHANNELS_CC_04.md#corte-del-17-de-diciembre-de-2026)

**REQ-MSG-001-C-R1-R1 · aceptación operacional en DEV-LOCAL-R1.** El operador
aceptó el modelo híbrido en Messaging Costs con dos mensajes nuevos. El
ciclo ordinario de las 10:00 CDMX elevó la cobertura de 2/46 a 3/46. La
solicitud explícita de las 10:09 elevó la cobertura de 3/47 a 4/47. Cada
prueba dejó cero pendientes, y el próximo ciclo quedó a las 11:00. Al
concluir la solicitud, el botón quedó deshabilitado. PostgreSQL de solo
lectura acreditó los dos UUID exactos, las 12 intenciones procesadas,
una revisión por mensaje con la procedencia esperada y la conservación
del estado `READ`. El paquete financiero parte de
`63efef4d8b3d04ddda78c585d54e503c30587e2e` y reúne C-R1, la corrección de
ordenamiento bigint, el ensayo físico, la revisión híbrida y el corte
acreditado del 16 de diciembre.
[Aceptación operacional](INCONNECT_MESSAGING_COST_ACCOUNTING.md#aceptación-operacional-del-17-de-diciembre-de-2026)

**CC-03 · cierre operacional en DEV-LOCAL-R1.** El operador aceptó
el ciclo ordinario de las 14:00 CDMX del 17 de diciembre. El inbound Meta
directo quedó en `FREE`, con importe cero, moneda y categoría nulas.
Marketing conservó `READ` y quedó en `ESTIMATED` por `0.7298 MXN` tras la
entrega facturable acreditada por Meta. Se procesaron las cinco intenciones
de origen y quedó una sola revisión por mensaje. La calificación de
Marketing se generó automáticamente con el catálogo público vigente.
R1 y R2 quedaron instalados con los Fast `1797519600000` y
`1797523200000`. El catálogo conservó sus 28 versiones y la moneda MXN
quedó acreditada y persistida para InWhats.
[Cierre operacional, evidencia y pendientes residuales](INCONNECT_MESSAGING_COST_ACCOUNTING.md#cierre-operacional-de-cc-03-del-17-de-diciembre-de-2026)

El cierre cubre Marketing facturable e inbound gratuito de Meta directo en
DEV-LOCAL-R1. Service facturable, la atribución individual de tiers, los
costos observados y la conciliación conservan el alcance descrito en el
cierre. El versionado corresponde al operador sobre
`feature/inconnect-lead-management`. CC-04 queda pendiente de ese
versionado y de una instrucción posterior.

## Checkpoint del 16 de diciembre de 2026

**Decisión del operador para REQ-MSG-001-C-R1-R1.** Captura continua,
procesamiento ordinario inicialmente horario y solicitud bajo demanda
limitada al ámbito financiero vigente. El Fast acreditado se conserva.
Revisión implementada en fuente y validada mediante ensayo físico focal
en un clon aislado. El ensayo de 24 intenciones verificó agrupación,
capacidad acotada, recuperación de leases y concurrencia con la solicitud humana.
El operador aceptó fuente y ensayo y autorizó el corte con gates.
Instalado y activado en DEV-LOCAL-R1 a las 18:30 CDMX. El Fast
`1797462000000` quedó registrado en instancia y workspace. El operador
autorizó el selector Redis acotado a `cron-queue`. Pasaron el navegador
autenticado y la conservación de datos y cursores. La captura precedió
al consumo financiero y a la admisión en Nest. Las dos pruebas con
mensajes nuevos se acreditaron el 17 de diciembre. Sigue pendiente el
gate de capacidad previo a producción.
[Contrato de la revisión híbrida](INCONNECT_MESSAGING_COST_ACCOUNTING.md#req-msg-001-c-r1-r1--frecuencia-periódica-y-solicitud-explícita)

**REQ-MSG-002-A + R1 + R2 · aceptación del operador y checkpoint Git.**
El operador confirmó la instalación y aceptación de los escenarios probados
en DEV-LOCAL-R1, incluidos WhatsApp flotante, notificaciones visuales,
launcher permanente de Voice y acción contextual única. Confirmó el commit
y push. Git en lectura situó HEAD y la referencia local de seguimiento de
`origin/feature/inconnect-lead-management` en
`63efef4d8b3d04ddda78c585d54e503c30587e2e`. Se preservan las exclusiones
locales del checkpoint anterior, incluidos los cambios de staging y los
archivos sin seguimiento.
[Contrato y cortes acreditados](INCONNECT_MESSAGING_FLOATING_WORKSPACE.md)

**REQ-MSG-001-C-R1 · fuente aceptada por el operador y ensayada en
aislamiento.** El Fast `1797462000000` se ejecutó con el runner oficial,
con triggers deshabilitados, tracking verificado y cero intenciones
históricas. Pasaron captura transaccional, cálculo y concurrencia física,
recuperación tras fallos y preservación del estado de entrega ante
evidencia tardía. El ensayo detectó una selección textual de la última
revisión. Se corrigió el orden SQL y se verificó la cadena 9 → 10 → 11.
El corte híbrido acreditó la instalación y la activación en DEV-LOCAL-R1.
Continúan pendientes la verificación exacta de «ga», la incidencia del
PDF histórico y los gates previos. CC-04 sigue sin iniciar.
[Contrato, observabilidad y procedimiento](INCONNECT_MESSAGING_COST_ACCOUNTING.md#req-msg-001-c-r1--estimación-automática-durable)
[Ensayo físico delimitado](INCONNECT_MESSAGING_AUTOMATIC_COST_PHYSICAL_TRIAL.md)

**CC-03 F3–F10 · instalado en DEV-LOCAL-R1.** El operador aceptó la fuente y
autorizó el corte. El primer intento se revirtió a F2 al detectar que el
gráfico real del tablero requería un contexto de instancia. Tras verificar
el rollback y corregir ese punto, el segundo corte pasó salud y configuración
directa y vía proxy, descubrimiento TypeORM, GraphQL y denegación anónima.
Una sesión autorizada abrió Messaging, el Lead vinculado, el modal de
costos, el tablero con actividad diaria y el catálogo de tarifas. Se
conservaron 49 receipts, 33 eventos, 21 estimaciones y ocho asignaciones
financieras. Se mantienen el rollback F2 y los gates anteriores.
[Informe de instalación y rollback](INCONNECT_CC_03_MESSAGING_FINANCIAL_UX.md#instalación-acreditada-en-dev-local-r1)

**Aceptación visual de CC-03 F3–F10 · checkpoint Git.** El operador aceptó
la versión instalada en DEV-LOCAL-R1 en las superficies probadas. El
recorrido autenticado acreditó Messaging, apertura del Lead vinculado,
modal de costos, tablero con actividad diaria y catálogo de tarifas.
El informe conserva por separado la cobertura con fixtures del selector
de plantillas y la interfaz financiera. La aceptación financiera sigue
siendo funcional parcial y CC-03 permanece abierto.
[Alcance de la aceptación](INCONNECT_CC_03_MESSAGING_FINANCIAL_UX.md#aceptación-visual-por-el-operador)

Siguen pendientes las tarifas comerciales reales, la validación de mensajes
facturables, la conciliación financiera, la verificación exacta de la
estimación de «ga», el typecheck
general, el empaquetado completo de producción y la revisión final de
permisos financieros. El operador consolidó CC-03 y REQ-MSG-001 en
`feature/inconnect-lead-management`, checkpoint `f5d7d2e4ec`. Confirmó el
acceso directo al Lead, el selector amplio de plantillas, el modal de
costos, los indicadores compactos, las traducciones, el tablero, el formulario
de tarifas y la distinción entre cero estimado y ausencia de evidencia.
Las pruebas financieras pendientes conservan su estado.

**REQ-MSG-002-A · instalado y verificado en DEV-LOCAL-R1.** El operador
aceptó la fuente y el corte condicionado. La reconstrucción de Twenty Shared
recuperó las declaraciones vigentes de SettingsPath y el typecheck focal
incluyó layout y rutas financieras. El ensayo aislado acreditó dos remitentes,
registro exacto, denegaciones y cero cambios durante la resolución PostgreSQL
de solo lectura. Nest y Vite se promovieron conservando los builds anteriores
y los procesos de datos, worker, proxies y túnel. Pasaron salud directa y
vía proxy, descubrimiento TypeORM, denegación anónima y navegador autenticado
para CRM, Inbox, dock, Lead autorizado, costos, tarifas y acceso a Voice.
Coincidieron las huellas de 56 receipts, 39 eventos, 22 estimaciones, cero
tarifas, Roles y ocho asignaciones financieras. El operador confirmó apertura,
minimización, restauración, navegación, envío real, actualización de estados
y acceso permanente en la esquina inferior derecha. La aceptación manual
es parcial y se limita a esos puntos. En ese corte todavía estaban pendientes
CC-04 y la implementación de REQ-MSG-001-C-R1.
[Contrato, evidencia y rollback](INCONNECT_MESSAGING_FLOATING_WORKSPACE.md#instalación-acreditada-en-dev-local-r1)

**REQ-MSG-002-A-R1 · instalado en DEV-LOCAL-R1.** El operador aceptó la
fuente sobre `f5d7d2e4ec`. El 16 de diciembre a las 16:04:05 CDMX se
confirmó el frontend `candidate-kjof3nui/frontend`, PID `1586329`.
Pasaron salud y configuración directa y por proxy, denegación anónima y
el navegador autenticado para CRM, Inbox, dock, Phone flotante y lateral,
Costs y Pricing. El estado real `Sin leer` estaba vacío. Coincidieron la
huella personal de lectura y los PID protegidos. El operador confirmó
WhatsApp flotante, minimización, restauración, envío real, actualización
de estados, el indicador azul, el launcher permanente de Voice y la
coexistencia visual. La aceptación manual se limita a esos escenarios.
[Corte y rollback de R1](INCONNECT_MESSAGING_FLOATING_WORKSPACE.md#corte-de-r1-del-16-de-diciembre-de-2026)

**REQ-MSG-002-A-R2 · instalado en DEV-LOCAL-R1.** El 16 de diciembre a las
16:41:12 CDMX se confirmó el frontend `candidate-0qw4ugfl/frontend`,
PID `1704140`, sobre el checkpoint `f5d7d2e4ec`. En el CRM autenticado se
verificó un único botón **WhatsApp**, la presencia de **Llamar** y la
apertura flotante de la conversación exacta con la ficha todavía abierta.
El traslado al Inbox conservó la conversación. Pasaron salud directa y
por proxy, denegación anónima y conservación de PID y estado de lectura
durante el corte. El frontend de R1 está disponible para rollback.
[Corte y rollback de R2](INCONNECT_MESSAGING_FLOATING_WORKSPACE.md#corte-de-r2-del-16-de-diciembre-de-2026)

**Aceptación del operador de CC-03 y 001-C.** Confirmó acceso normal al CRM,
Emoji Picker, selector de canal y nombre del registro vinculado en las
tarjetas. Los permisos financieros pueden concederse en Roles
personalizados editables y el Role Admin nativo conserva su protección.
Voice Test está asignado a Supervisor INCONNECT con autoridad financiera.
Confirmó acceso al detalle financiero del Inbox, a Messaging Costs y a
Messaging Pricing, además de la ejecución manual de recálculos por lote e
individuales. La aceptación financiera es funcional parcial. La revisión
persistida y el importe de «ga» siguen pendientes de acreditación en el
entorno. La automatización de 001-C-R1 queda fuera de esta aceptación.
[Consolidación F3–F10](INCONNECT_CC_03_MESSAGING_FINANCIAL_UX.md)

**Aceptación manual de CC-03-META-R2 y 001-C.** El operador confirmó la
recuperación del acceso, el Emoji Picker y el selector de canal. Confirmó
que los dos permisos financieros aparecen y pueden concederse en Roles
personalizados editables. El bloqueo del Admin nativo corresponde a la
protección de Roles del sistema y a la concesión financiera explícita.
El ajuste F2 está instalado en DEV-LOCAL-R1. El ensayo aislado acreditó
un único batch SQL para 1, 30 y 100 tarjetas y la denegación por permisos,
canal, workspace y Record Access. Nest y el frontend responden con
`/healthz` y `/client-config` en HTTP 200. Una sesión existente abrió el
Inbox y mostró un nombre CRM autorizado. El fallback se acreditó con fixtures
y queda pendiente la aceptación visual del operador. Las huellas de 49
receipts, 33 eventos, datos financieros y ocho asignaciones financieras
preexistentes coincidieron antes y después del corte.
[Ajustes de aceptación y corte F2](INCONNECT_MESSAGING_COST_ACCOUNTING.md#instalación-f2-del-16-de-diciembre-de-2026)

**Acceso al CRM recuperado tras el corte de 001-C.** `/client-config`
devolvía HTTP 500 en Nest y Vite. El DataSource Core resolvía sus entidades
desde el `dist` del directorio de trabajo y los repositorios usaban las
clases del artefacto de 001-C. La lectura de mantenimiento falló con
`EntityMetadataNotFoundError` para `KeyValuePairEntity`. El descubrimiento
ahora parte del árbol del DataSource cargado. Solo se reinició Nest, tras
un preflight autenticado de solo lectura y sin operaciones pendientes.
Pasaron `/healthz` y `/client-config` por ambos puertos y la comprobación
GraphQL de 001-C. Una sesión existente abrió Empresas en el navegador.
Coincidieron las huellas de 49 receipts, 33 eventos y las tres tablas
financieras. Pasaron dos pruebas focales, typecheck, lint, compilación y
descubrimiento de artefactos con billing habilitado y deshabilitado.
Evidencia privada en `.cache/inconnect-001c/client-config-repair-ejm0u5/`.

**REQ-MSG-001-C · instalado en DEV-LOCAL-R1.** Se corrigió la unión de
canal en PostgreSQL y el tablero usa el universo de mensajes elegibles y
autorizados. Se acreditaron clasificación Meta anterior al cálculo, filtros
CRM y canal, subtotales exactos por moneda, versionado, paginación y recálculo
idempotente con datos ficticios. El preflight en DEV-LOCAL-R1 confirmó 49
receipts, 33 eventos y cero filas en las tres tablas financieras. Verificó
los grants mínimos y dos definiciones con cero asignaciones financieras.
El 16 de diciembre se cambiaron Nest y el frontend. El frontend usa una
copia de Vite en el modo de desarrollo vigente, con manifiesto y
transformaciones comprobadas en loopback. Los dos intentos de paquete
completo se detuvieron por presión de memoria en WSL. Pasaron la salud y las
rutas HTTP, el reconocimiento GraphQL y la denegación anónima. El worker,
los proxies, PostgreSQL, Redis y el túnel mantuvieron sus procesos.
Se cotejaron las huellas de los datos y el build anterior de Nest.
La verificación con sesión en navegador y la aceptación positiva del
operador quedaron pendientes.
El corte de 001-C incluyó el recálculo manual.
[Contrato y evidencia de 001-C](INCONNECT_MESSAGING_COST_ACCOUNTING.md#cobertura-acreditada-el-16-de-diciembre)

## Checkpoint del 15 de diciembre de 2026

**CC-03-META · pruebas reales confirmadas por el operador en DEV-LOCAL-R1.**
El operador confirmó mensajes entrantes y salientes por Meta Cloud API,
actualizaciones en tiempo real, estados Delivered y Read, enlace automático
F13 al Lead existente, CRM Context y actualización de la ventana de
atención. El checkpoint inicial de Toques registró tres entradas, una salida
y cero fallidos, con las 43 llamadas históricas del Lead preservadas. En una
prueba posterior confirmó la entrega al teléfono de una imagen saliente y el
registro de una imagen entrante en la conversación. Reportó que ambas
imágenes aparecían rotas y carecían de apertura y descarga funcionales.

**Adjuntos de Messaging corregidos e instalados en DEV-LOCAL-R1.** La ruta de
contenido usa el proxy autenticado y reconstruye la autoridad humana en
Nest antes de comprobar Conversation, Record Access y el archivo. El Inbox
obtiene los adjuntos con la sesión actual y usa URLs blob locales para
vista previa, apertura y descarga. Se verificaron los bytes completos,
MIME, nombres y rechazo anónimo de las dos imágenes reales anteriores.
Pasaron 15 pruebas focales de servidor y 25 de interfaz, formato y lint
con análisis de tipos. El arranque habitual recuperó el CRM en 33001.
Voice y Messaging quedaron en modo channels con el remitente Meta activo.
Auto-create y Attention tracked siguen desactivados. El worker opera
exclusivamente sobre webhook-queue en Redis DB 15. Los 1.208 trabajos
aislados de DB 0 conservan su huella histórica.

**Multimedia aprobada visualmente por el operador.** Confirmó que las
imágenes entrantes y salientes se ven en el Inbox y que puede descargar
imágenes. El 15 de diciembre verificó el envío real de un PDF desde Twenty
y su recepción en el teléfono de prueba. El despacho de las 10:57:26 CDMX
quedó en ACCEPTED con WAMID persistido y el mensaje permanece en SENDING
hasta recibir evidencia de estado por webhook. La inspección inicial no
encontró recibos de estado para ese WAMID ni recibos del archivo de
respuesta reportado por el operador.

**Incidente histórico del Quick Tunnel de Meta.** El apagado invalidó
el primer Quick Tunnel. El candidato posterior, pese a registrar el
conector, devolvió NXDOMAIN desde Cloudflare y Google. El único intento
de reemplazo de esta recuperación devolvió HTTP 429 en el servicio de
emisión de Quick Tunnels. No quedó un hostname público validado. El
proxy dedicado conserva la ruta exacta, el challenge, el cuerpo original,
la firma y el registro sanitizado. El CRM responde y el worker de Redis
DB 15 está a la espera de callbacks, con la huella de DB 0 preservada.
El operador recuperó el ingress con el Named Tunnel empresarial `twenty-dev`.
`https://meta-dev.inconnect.mx` publica únicamente el proxy Meta de
loopback 34081 y la ruta aprobada. Se confirmaron challenge GET 200,
POST 200 y texto, imagen y PDF en ambos sentidos. El PDF entrante
enviado durante la desconexión se recuperó con su hora original.

**Lifecycle del Named Tunnel preparado en DEV-LOCAL-R1.** El launcher
versionado integra Meta al arranque diario y admite verificación y parada
focal. Los dos accesos operativos antiguos de Meta delegan al launcher.
La observación local reconoció al conector manual externo, con `/ready`
200 en loopback, y verificó el proxy sin iniciar ni detener servicios.
Pasaron 14 pruebas simuladas del lifecycle Meta y cinco del ingress Voice.
La validación física de arranque administrado, segundo arranque, parada
y recuperación supervisada queda pendiente. El PDF saliente de las
10:57:26 CDMX sigue como incidencia abierta. Pendientes los nuevos
estados de entrega y lectura mediante mensajes manuales y las pruebas
restantes, aceptación y versionado de CC-03. CC-04 no se inició.
[Operación y transición](INCONNECT_OPERATIONS_AND_UPGRADES.md#meta-whatsapp--named-tunnel-en-dev-local-r1)
· [Evidencia del PDF](INCONNECT_COMMUNICATION_CHANNELS_CC_03_META.md#pdf-saliente-del-15-de-diciembre-a-las-105726-cdmx)

**REQ-MSG-001-A · instalado en DEV-LOCAL-R1 a las 16:13:49 CDMX.** El operador
aceptó la fuente. Se promovieron seis módulos con sus sourcemaps y se
reemplazaron únicamente Nest y el worker `webhook-queue` en Redis DB 15.
Los preflights de trabajo en curso y las comprobaciones locales de salud
pasaron. El Named Tunnel, los proxies, PostgreSQL dedicado y Redis siguieron
operativos. El operador envió y abrió un mensaje manual a las 16:15 CDMX.
Se comprobaron tres recibos Meta vinculados al mismo Message y clasificación
`FREE` por `service` y `free_tier`. DELIVERED llegó después de READ y conservó
pricing sin transición. El adaptador conserva
los campos documentados en WebhookReceipt y el flujo de estado vincula cada
observación al Message exacto, incluso cuando el estado queda igual. La
consulta interna queda cerrada hasta que exista autoridad financiera. La
fuente reutiliza el esquema instalado de CC-03-META. Los nueve recibos
históricos revisados conservan su estado sin evidencia de pricing. Pasaron
121 pruebas focales, typecheck acotado, lint con tipos y formato.
El typecheck general sigue inconcluso.
[REQ-MSG-001](INCONNECT_PRODUCT_BACKLOG.md#req-msg-001--messaging-cost-tracking)
· [Persistencia e instalación](INCONNECT_MESSAGING_PRICING_EVIDENCE.md)

**REQ-MSG-001-B + R1 · instalado y verificado en DEV-LOCAL-R1.** El catálogo versionado, el cálculo
decimal por componente y el registro de conciliación conservan la evidencia de
001-A. Los permisos de lectura financiera y gestión de tarifas son explícitos.
Las consultas internas aplican el ámbito de Messaging y Record Access antes de
agregar. El Fast de persistencia y la actualización de definiciones de permisos
están registrados en fuente. Pasaron 31 pruebas focales, typecheck acotado, lint,
formato y compilación en staging. El ensayo inicial acreditó persistencia
decimal, concurrencia, rollback y referencias cruzadas. Detectó que el refresh
de caché no publicaba definiciones en el workspace existente. R1 publicó solo
las dos definiciones faltantes mediante metadata OSS. Pasaron 12 pruebas
focales de R1, typecheck acotado, lint, formato y compilación. En un clon limpio
completaron `1797375600000`, `1795608000001` y `1797375600001`. Ambos workspaces
tienen dos definiciones con cero asignaciones. Se preservaron Roles,
asignaciones, receipts y eventos de 001-A. La reejecución confirmó la caché sin
cambiar filas ni tracking. El 15 de diciembre se instaló el build R1 en Nest y
el worker dedicado. Los tres comandos autorizados completaron con tracking
oficial. El runtime recibió únicamente `SELECT` e `INSERT` sobre las tres
tablas financieras. El workspace conserva dos definiciones y cero
asignaciones financieras. Se preservaron Roles, 49 receipts y 33 eventos de
estado. El job interno de metadata drenó antes de reabrir Nest. La referencia
FREE de las 16:15:04 conserva tres observaciones y el motor activo devuelve
cero en memoria, con cero estimaciones persistidas. No hay invocación
automática del motor. PG0, PG1, F13C, Stage C5 y exact-upgrade siguen bloqueados.
[Instalación operacional y recuperación](INCONNECT_MESSAGING_ACCOUNTING_TRIAL.md#instalación-operacional-del-15-de-diciembre-de-2026)
[Contrato contable e instalación](INCONNECT_MESSAGING_COST_ACCOUNTING.md)

**REQ-MSG-001-C · implementado en fuente.** Nest expone consultas financieras
de Message, Conversation y tablero, más el catálogo y el alta de versiones.
La actualización explícita llama al motor de 001-B por Message o por lotes
acotados de Conversation. El Inbox, Settings y Roles conservan permisos
independientes de lectura y gestión. La automatización y la aceptación
visual y operativa quedan pendientes. Pasaron 43 pruebas focales, typecheck
acotado, lint, formato, compilación focal y codegen offline. DEV-LOCAL-R1
continúa en 001-B + R1.
[Contrato y despliegue de 001-C](INCONNECT_MESSAGING_COST_ACCOUNTING.md#req-msg-001-c--experiencia-financiera-en-fuente)

**CC-03-META-R2 · Emoji Picker en fuente y Voice recuperado.** El operador
confirmó el conector Named Tunnel integrado y aceptado físicamente y F1/F2
validados visualmente. F3 y el Emoji Picker del borrador tienen aceptación
visual específica pendiente. El operador recuperó Twilio Voice y validó
llamadas reales desde Twenty con `https://voice-dev.inconnect.mx` mediante
el Named Tunnel `twenty-dev`.
[Procedimiento Voice](INCONNECT_OPERATIONS_AND_UPGRADES.md#recuperación-supervisada-de-voice-con-twenty-dev)

## Checkpoint del 14 de diciembre de 2026

**CC-03-META Â· WhatsApp Cloud API implementado en fuente.** Meta es el
proveedor principal previsto para el piloto y se integra al flujo de
Messaging por remitente. Pasaron 233 pruebas focales de servidor y 53 de
frontend con mocks. Twilio WhatsApp conserva su soporte y Twilio Voice
conserva su integración. La instalación del Fast `1797274800000`,
la configuración real, la activación y la aceptación operativa en
DEV-LOCAL-R1 están pendientes.
[Contrato y procedimiento del operador](INCONNECT_COMMUNICATION_CHANNELS_CC_03_META.md)

**Preparación offline de DEV-LOCAL-R1.** El verificador de un Fast
seleccionado comprobó el respaldo, el registro y los 98 artefactos del
build de CC-03-META. En el respaldo falta el tracking completado del
último comando 2.31 para un workspace provisionado. La instalación física
y el despliegue en DEV-LOCAL-R1 activo siguen pendientes.
[Preparación y condiciones de instalación](INCONNECT_DEV_LOCAL_R1_FAST_PLAN.md)

**Ensayo físico independiente de CC-03-META.** Se restauró el respaldo en
PostgreSQL 18.7 aislado y se comprobó el CLI oficial de Twenty. El Fast
Meta y el refresh de permisos Voice completaron en la copia. Se corrigió
la comprobación de instancia para reconocer un cursor inicial posterior
completado cuando falta el intento histórico, conservando la precedencia
de los intentos explícitos. No se generó ningún intento histórico 2.31.
La base y los servicios activos de DEV-LOCAL-R1 quedaron fuera del ensayo.
[Evidencia y secuencia de instalación](INCONNECT_DEV_LOCAL_R1_FAST_PLAN.md#ensayo-del-upgrade-oficial-en-una-copia-independiente)

**CC-03-META instalado en DEV-LOCAL-R1.** El typecheck completo aislado
pasó sin OOM. El CLI oficial completó el Fast Meta y el refresh Voice,
añadió tres filas de tracking y no produjo cambios en su segunda ejecución.
Se verificaron el respaldo, los permisos mínimos de runtime, las huellas de
49 tablas y la preservación de los 1.208 trabajos pendientes. Nest, Vite y
el proxy responden con el build definitivo. La API de Settings devolvió
HTTP 200 para Canal Digital, sin remitentes ni aplicaciones Meta.

El operador aprobó visualmente el formulario Meta en el navegador con el
backend definitivo. Se normalizó BullMQ en Redis DB 15 para Nest y para el
worker, limitado a `webhook-queue` con cron deshabilitado. La conexión
bloqueante del worker quedó comprobada en DB 15. Los 1.208 trabajos
históricos conservan su huella en DB 0. Voice sigue en `channels` y sus
recuperaciones quedaron habilitadas después de verificar que no había
llamadas ni grabaciones por recuperar. Messaging sigue en `legacy`.
La configuración real, la activación y la aceptación operativa de WhatsApp
siguen pendientes. [Operación de colas y arranque](INCONNECT_OPERATIONS_AND_UPGRADES.md#arranque-y-detención-con-redis-db-0-en-cuarentena)

## Checkpoint del 9 de diciembre de 2026

**CC-03 · Multi-sender Messaging instalado en DEV-LOCAL-R1.**
El operador aceptó la fuente. El Fast `1796842800000` quedó confirmado
el 9 de diciembre a las 17:00:51 CDMX tras un respaldo lógico verificado
del estado posterior a CC-02 + R1. Se instaló Nest y Vite sirvió las rutas
nuevas. Se corrigió el contexto de autenticación de las rutas REST de
CC-03 y se comprobó en Chrome Settings, el inbox en `legacy` y Voice
en `channels` con el softphone y su historial disponibles. El piloto
real requiere una conexión de desarrollo, el ingress HTTPS de Messaging
y autorización de activación. PHYS-A0 sigue en **NO-GO**.
[Contrato, límites e instalación](INCONNECT_COMMUNICATION_CHANNELS_CC_03.md)

**CC-02 + R1 · aceptación funcional personal en DEV-LOCAL-R1.**
El 9 de diciembre el operador confirmó la llamada entrante real tras
recuperar el Quick Tunnel y sincronizar los tres endpoints de Voice
autorizados. También confirmó la salida real previa, con historial,
grabación y actualización de Toques. **Línea principal Digital** quedó
activa y lista para ambos sentidos en **Canal Digital**, con Nest en
modo `channels`.
[Aceptación funcional](INCONNECT_COMMUNICATION_CHANNELS_CC_02.md#aceptación-funcional-del-operador)

**Instalación y corrección.** El Fast `1796839200000` quedó instalado.
R1 conserva la transacción de Conference al revalidar la membresía y
vincula la oferta al Device correcto. Pasaron 114 pruebas focalizadas
con mocks. El intento de las 15:38 CDMX falló al resolver el hostname
anterior del Quick Tunnel (Twilio 11200, HTTP 502). A las 15:44:18 CDMX
se verificó por GET la sincronización de las tres URLs con POST.
[Incidentes y corrección](INCONNECT_COMMUNICATION_CHANNELS_CC_02.md#cc-02-r1--entrega-de-llamadas-entrantes)

**Pendientes de CC-02.** Llamadas reales con múltiples líneas y cuentas
Twilio, validación con usuarios de permisos limitados y aislamiento
físico entre workspaces. Quedan para una intervención futura el ingress
persistente, la investigación de las interrupciones recurrentes de WSL
y la mejora de la detección de disponibilidad real del ingress de Voice.
PHYS-A0 continúa en **NO-GO**.
[Validación y operación pendientes](INCONNECT_COMMUNICATION_CHANNELS_CC_02.md#validación-y-operación-pendientes)

**Aceptación personal de CC-01.** El operador confirmó la instalación y
versionó CC-01. Creó **Canal Digital**, activo, con **Voice V2.1 — DEV**
y asignación individual de **Admin DEV-LOCAL-R1** y **Voice Test**. Esta
configuración queda como punto de partida para CC-02.

**CC-01 · Communication Channels instalado en DEV-LOCAL-R1.** El Fast
`1796752800000` quedó completado el 8 de diciembre. Tras el reinicio del
equipo se confirmó el tracking y los permisos mínimos de las tres tablas.
El 9 se instaló el build de Nest y `twenty-shared`, y se regeneró la caché
de Vite. Chrome autenticado comprobó creación, edición, recarga,
asignaciones, revocación, estado y validación administrativa. Se verificó
el predicado de elegibilidad con asignación individual y membresía vigente.
La muestra se retiró y las tres tablas quedaron vacías al cerrar esas
comprobaciones. La sesión limitada y el aislamiento físico entre
workspaces siguen pendientes.
[Evidencia de instalación y comprobaciones](INCONNECT_COMMUNICATION_CHANNELS_CC_01.md#instalación-del-8-y-9-de-diciembre-de-2026)

## Checkpoint del 8 de diciembre de 2026

**CC-01 · Communication Channels implementado en fuente.** La
administración de canales y asignaciones por workspace tiene API de
Settings, interfaz, resolución de elegibilidad y Fast `1796752800000`
registrado. La instalación, la validación personal y el aislamiento físico
siguen pendientes. Las futuras integraciones con Voice y Messaging tienen
sus propios incrementos.
[Contrato y pasos de instalación](INCONNECT_COMMUNICATION_CHANNELS_CC_01.md)

**Aceptación funcional del flujo comercial saliente en DEV-LOCAL-R1.**
El operador completó personalmente el recorrido con un Lead del piloto.
RC-01 creó el Lead, actualizó la tabla de inmediato y abrió la vista rápida.
Una llamada saliente real produjo una sola llamada comercial con 12 segundos
de duración confirmada, se reflejó en Toques (CP-05) y satisfizo CP-06.
El Lead pasó a **Contactado → En espera de Folio ISO** y después a
**Concretado → Con Folio ISO**. Se creó y relacionó un Folio ISO. El
operador verificó el historial comercial, la relación actualizada y la
presentación del calendario de RC-01 R3. Siguen pendientes la prueba
entrante de Voice y las pruebas con usuarios limitados.
[Alcance de la aceptación](INCONNECT_COMMERCIAL_PROCESS_CP_04.md#aceptación-funcional-del-8-de-diciembre-de-2026)

**CP-04 R2 · Folios adicionales instalado en DEV-LOCAL-R1.** En Chrome
autenticado se comprobó el alta del segundo y tercer Folio para un Lead
concretado con el formulario publicado de RC-01. Se conservaron los
datos del Lead, el Folio anterior y el historial. El operador aceptó R2
tras crear tres Folios adicionales para el Lead del piloto. Reportó un
aviso de actualización después del tercer Folio, aun cuando ya aparecía
en la relación. Sigue pendiente la prueba con usuarios limitados.
[Aceptación de CP-04 R2](INCONNECT_COMMERCIAL_PROCESS_CP_04.md#aceptación-funcional-del-operador)

**CP-04 R2.1 · aviso de actualización corregido en DEV-LOCAL-R1.**
Se reprodujo el rechazo de un refetch de Apollo al desmontar un
observador mientras otro actualizaba la ficha. Chrome comprobó tres
altas consecutivas sin aviso y un fallo de lectura simulado que sí lo
mostró sin repetir la creación. Vite sirvió el ajuste con los procesos
y publicaciones existentes.
[Causa y pruebas de R2.1](INCONNECT_COMMERCIAL_PROCESS_CP_04.md#cp-04-r21--actualización-posterior-al-alta)

**CI-01 · Create Integrity instalado en DEV-LOCAL-R1.** El INSERT
común valida el par inicial de la publicación comercial y RC-01
reutiliza el mismo resolvedor. Pasaron **103 pruebas en 12 suites**
y la integración de GraphQL y REST, incluidos Create Many, upsert,
idempotencia de RC-01, la transición CP-04 y la excepción de CP-06
por Folio existente. Se instalaron cinco módulos de Nest y sus
mapas de fuente, sin migraciones. Quedan pendientes la validación
personal en navegador, usuarios limitados, el asistente de
importación, la ejecución de workflows y el aislamiento físico
entre dos workspaces.
[Política, instalación y evidencia de CI-01](INCONNECT_CREATE_INTEGRITY_CI_01.md)

## Checkpoint del 7 de diciembre de 2026

**CP-06 R1 · estado comercial recuperado en DEV-LOCAL-R1.** Se reprodujo
en cuatro Leads autorizados un error interno de GraphQL al construir el
`Request` global de Node. El resolver corregido está instalado y esos
cuatro Leads vuelven a entregar estado. La revisión 11 del proceso
publicado se conservó y tiene activo CP-06, con **Externo - Referido**
como fuente exenta. Las pruebas sintéticas comprobaron bloqueo para Meta
y WhatsApp y salida permitida para el referido y para Meta con una llamada
sintética confirmada de 10 segundos. El operador confirmó en navegador que
el panel vuelve a mostrar el proceso comercial y que un Lead de Meta sin
llamadas ni excepciones sigue bloqueado. El 8 de diciembre se comprobó la
salida con una llamada real elegible. Sigue pendiente la sesión limitada.
[Causa, corrección y pruebas de CP-06 R1](INCONNECT_COMMERCIAL_PROCESS_CP_06.md#cp-06-r1--recuperación-del-estado-comercial)

**CP-05 R1 · presentación aceptada por el operador.** El operador confirmó
personalmente en navegador la ficha completa, el panel lateral y la vista
rápida. Esta aceptación es visual. La evidencia con actividad real y una
sesión limitada sigue pendiente.
[Aceptación visual de R1](INCONNECT_COMMERCIAL_PROCESS_CP_05.md#cp-05-r1--presentación-responsive)

**RC-01 · Record Creation Forms V1 instalado en DEV-LOCAL-R1.** Se aplicó
el Fast `1796331600000`, se verificó el acceso técnico mínimo a las dos
tablas nuevas y se validó por API la configuración y Common Create con
muestras sintéticas retiradas. El operador publicó las revisiones 4 de
Lead y 6 de Folio. La aceptación funcional de R2 cubrió altas con Phone y
su unicidad, alta manual de Folios con Lead relacionado, rechazo de
duplicados y de formato de Folio, y apertura de la vista rápida.
R3 corrige el refresco de la tabla, la capa de los calendarios y el
mensaje de formato CP-01. El **8 de diciembre** se verificaron en Chrome
autenticado las dos tablas publicadas, filtros y orden, Fecha Folio, CP-01,
Unique e idempotencia. El frontend y el contrato de errores están
instalados en DEV-LOCAL-R1. La sesión limitada sigue pendiente.
[Contrato y evidencia de RC-01](INCONNECT_RECORD_CREATION_FORMS_RC_01.md)

**Voice Recovery R1 · sincronización DEV verificada el 8 de diciembre.**
Twilio correlacionó ambas reservas del día 7 por `intentId` y Call SID.
El hostname anterior devolvió `502` por un fallo DNS en los dos POST
de TwiML. Las reservas quedaron fuera de CP-05 y CP-06. Se alinearon
las dos URLs de Nest y los tres campos DEV de Twilio con el túnel vigente.
Pasaron ingress, firmas y el bloque Voice del lanzador en modo de
verificación. El operador confirmó la salida real el 8 de diciembre.
La prueba entrante sigue pendiente.
[Bitácora de incidente](INCONNECT_VOICE_INCIDENT_2026-12-07.md#voice-recovery-r1--sincronización-dev-del-8-de-diciembre-de-2026)

## Checkpoint del 4 de diciembre de 2026

**CP-06 · Requisitos de contacto instalado en DEV-LOCAL-R1.** Nest y el
proxy Vite pasaron las comprobaciones de salud. Se verificó por API que el
proceso comercial de Lead conserva su publicación y revisión y que CP-06
sigue sin publicar. PostgreSQL dedicado verificó la evidencia con fixtures
sintéticos retirados con rollback. La única fuente exenta solicitada que
existe con esa etiqueta es **Externo - Referido**. La aceptación en
navegador y en sesión limitada sigue pendiente.
[Configuración y comprobaciones de CP-06](INCONNECT_COMMERCIAL_PROCESS_CP_06.md)

**CP-05 R1 · Toques disponible en el frontend de DEV-LOCAL-R1.** El
ajuste da prioridad a los totales y adapta las tarjetas al ancho de su
contenedor. Pasaron las pruebas focalizadas de frontend y la comprobación
del CSS servido por Vite en modos claro y oscuro con una muestra sintética.
En ese checkpoint aún estaba pendiente la validación personal de R1.
[Presentación responsive y evidencia](INCONNECT_COMMERCIAL_PROCESS_CP_05.md#cp-05-r1--presentación-responsive)

**CP-05 · Toques instalado en DEV-LOCAL-R1.** El Fast `1796324400000`
agregó el tipo nativo de widget y preservó los layouts publicados. La API
y el selector del editor validaron la colocación en una pestaña elegida.
Voice se probó con llamadas sintéticas y se verificó la consulta de
WhatsApp con fixtures aislados. Messaging carece de anclaje CRM en el
entorno actual. Correo queda no disponible. El operador confirmó desde
el navegador el editor, el widget secundario en pantalla completa, el
widget principal en el panel izquierdo, la vista rápida y el modo oscuro.
La validación con actividad real y con una sesión limitada sigue pendiente.
[Configuración, autoridad y evidencia](INCONNECT_COMMERCIAL_PROCESS_CP_05.md)

**CP-04 R1.** El operador publicó y validó CP-04 en DEV-LOCAL-R1 desde el
navegador. R1 vuelve a consultar la ficha después de confirmar una transición
para mostrar el Folio relacionado, Etapa, Fase y los campos condicionales.
La prueba sintética confirmó el rechazo sin cambios, una sola transición y
un solo Folio al repetir la solicitud. El operador confirmó R1 desde su
navegador. La prueba con sesión limitada sigue pendiente. CP-04 R2 registra
como requisito futuro crear Folios adicionales para un Lead ya concretado
sin cambiar Etapa ni Fase.
[Corrección y comprobaciones](INCONNECT_COMMERCIAL_PROCESS_CP_04.md#cp-04-r1--actualización-de-la-ficha)

## Checkpoint del 3 de diciembre de 2026

**CP-01 Field Validation V1.** El operador confirmó la instalación, activación
y validación funcional desde el navegador en DEV-LOCAL-R1. Siguen pendientes
las pruebas específicas con una sesión sin permiso Modelo de datos y con una
sesión limitada por Record Access.
[Alcance y comprobaciones de CP-01](INCONNECT_COMMERCIAL_PROCESS_CP_01.md)

**CP-02 Field Dependencies V1.** Instalado en DEV-LOCAL-R1 mediante el Fast
`1796313600000` autorizado y el build dedicado. Se verificaron respaldo,
preservación de SELECT, guardado de matriz, concurrencia y rollback de las
escrituras mixtas. El operador publicó su matriz Etapa → Fase y confirmó
el funcionamiento de la matriz y del filtrado en la interfaz. Las
comprobaciones de permisos con sesión limitada siguen pendientes.
[Diseño y evidencia de CP-02](INCONNECT_COMMERCIAL_PROCESS_CP_02.md)

**CP-03 Conditional Field Rules V1.** Instalado en DEV-LOCAL-R1 con el
Fast autorizado `1796317200000`. El respaldo actualizado y la comparación
antes y después verificaron la preservación de la configuración comercial.
Las pruebas sintéticas verificaron creación con defaults, escritura conjunta,
concurrencia y rollback de lotes. Las reglas sintéticas se retiraron y
Lead quedó sin nuevas reglas al cierre de la instalación. El operador
confirmó después CP-03 desde el navegador. La inspección de CP-04 constató
las reglas comerciales que publicó posteriormente. Sigue pendiente la
validación con una sesión real limitada.
[Diseño, instalación y evidencia de CP-03](INCONNECT_COMMERCIAL_PROCESS_CP_03.md)

**CP-04 Commercial Process V1.** Instalado en DEV-LOCAL-R1 mediante el
Fast autorizado `1796320800000`. Se comprobó con objetos sintéticos la
transición atómica con Folio, historial, concurrencia y protección de
escrituras directas. Se retiró la configuración sintética. Lead quedó
sin proceso CP-04 al cierre de la instalación inicial.
[Instalación y guía de CP-04](INCONNECT_COMMERCIAL_PROCESS_CP_04.md)

## Checkpoint del 1 de diciembre de 2026

**DEV-LOCAL-R1 recuperado para el piloto Voice V4 R1.** Después del
apagado se restauraron WSL2, PostgreSQL dedicado 55432, Redis dedicado
56379, Nest 33000, Vite 33001, Nginx 34080 y el recuperador V4 integrado
en Nest. El esquema y el tracking del Slow `1795791600000` siguen
instalados. Se conservaron 48 llamadas, 89 tramos, 18 ofertas y 901 s,
con cero llamadas activas, ofertas abiertas y reservas. La raíz privada
de grabaciones y su fixture conservaron contenido e integridad.

El Quick Tunnel anterior dejó de resolver. El túnel de reemplazo sirve
las seis rutas Voice previstas. Una lectura posterior en Twilio confirmó
los tres campos DEV autorizados y sus métodos POST. El backend usa el origen vigente en
los 13 callbacks verificados y conserva las barreras de firma.
Inbound, Outbound, Conference y Recording siguen habilitados para el
piloto conforme a su política vigente. La primera grabación real y su
reproducción local permanecen pendientes. Antes de llamar, registrar
de nuevo el teléfono del administrador en el navegador. El endpoint
HTTPS estable sigue pendiente y PHYS-A0 permanece **NO-GO**.
[Recuperación y prueba manual](INCONNECT_VOICE_V4.md#r1--recuperación-del-1-de-diciembre-de-2026)

**Voice V4 R2 recuperó las cuatro primeras capturas reales del piloto.**
El operador confirmó entrada, salida, consentimiento y captura. Los
cuatro audios terminados en Twilio se quedaban pendientes porque el
recuperador rechazaba el MP3 fragmentado sin `Content-Length`. R2
corrigió la ingestión y recuperó los cuatro archivos de forma durable
en el almacenamiento privado, por un total de 109 s. El endpoint
autorizado verificó los cuatro SHA-256 y HTTP Range. El acceso
anónimo y las rutas genéricas quedaron bloqueados. La descarga
explícita sigue deshabilitada. [Recuperación de Voice V4 R2](INCONNECT_VOICE_V4.md#r2--recuperación-de-ingestión-del-1-de-diciembre-de-2026)

**Voice V4 R2 cerrado en DEV-LOCAL-R1 para los escenarios verificados.**
El operador confirmó reproducción en Recents y Calls incluso con el
softphone Offline. El cierre correlacionó cinco llamadas atendidas con
consentimiento, cinco MP3 locales y 178 s de grabación. La última
confirmó Hold/Resume y dos transferencias directas con un mismo
segmento. Quedaron cero llamadas activas, ofertas abiertas, reservas
y trabajos de ingestión pendientes o fallidos. La sesión Voice Test
mostró cero Leads y la política excluye su reproducción. Queda por
observar el endpoint con esa sesión. Siguen pendientes los escenarios
asistidos, la evidencia auditiva de exclusión, la cancelación, el
rechazo y una llamada sin consentimiento. PHYS-A0 permanece **NO-GO**.
[Cierre focalizado de Voice V4 R2](INCONNECT_VOICE_V4.md#cierre-funcional-y-operativo-focalizado-de-r2)

**Voice V4 R3.** El operador reportó una validación manual adicional
satisfactoria. El cierre correlacionado de R2 conserva su alcance.
R3 está aplicado en DEV-LOCAL-R1 con controles propios de reproducción,
mejoras de historial y captura automática condicionada a autorización
documentada del piloto. Se retiró la confirmación manual para llamadas
nuevas. La instalación inicial dejó la captura automática desarmada.
El historial autorizado y la reproducción en el endpoint se verificaron
con datos reales. El reporte visual posterior del operador figura en
el checkpoint R4. PHYS-A0 permanece **NO-GO**.
INCONNECT retiró del roadmap el formulario comercial y de próximo
contacto. [Voice V4 R3](INCONNECT_VOICE_V4.md#r3--reproducción-y-captura-automática)

**Voice V4 R3 · piloto automático activado en DEV-LOCAL-R1.**
El operador autorizó por escrito las llamadas del celular y las dos
cuentas de prueba hasta el 31 de diciembre de 2026 inclusive, hora de
Ciudad de México. Inbound, Outbound, Conference y captura automática
quedaron habilitados exclusivamente para el piloto con Lead vinculado.
Se verificaron el recuperador, los seis webhooks, el almacenamiento,
los cinco MP3 históricos y la denegación de descarga explícita.
El reporte del operador sobre la primera grabación automática entrante
figura abajo. PHYS-A0 permanece **NO-GO**.
[Activación del piloto](INCONNECT_VOICE_V4.md#piloto-automático-activado-el-1-de-diciembre-de-2026)

**Voice V4 R4 · Calls y Recents.** El operador confirmó visualmente
los reproductores R3, nombres autorizados y una nueva grabación automática
entrante, ingerida y reproducida. R4 elimina el desmontaje del historial
durante el refetch por foco y conserva desplegables, desplazamiento y
estado de reproducción mientras el backend mantiene el acceso.
Vite sirve R4 en DEV-LOCAL-R1 con la misma configuración del piloto.
El 1 de diciembre de 2026, el operador aceptó funcionalmente R4 tras
sus pruebas manuales en DEV-LOCAL-R1. Su confirmación registra un
resultado satisfactorio general. En la validación técnica previa pasaron
29 pruebas de interfaz, 24 de grabación, typecheck, lint, formato y build.
El intento técnico en Edge dejó sin observar el ciclo completo de cambio
de foco. PHYS-A0 permanece **NO-GO**.
[Voice V4 R4](INCONNECT_VOICE_V4.md#r4--estado-de-calls-y-recents-durante-actualizaciones)

**DEV-LOCAL-R2 Lite probado en caliente en DEV-LOCAL-R1.** El acceso
directo de Windows abrió Twenty en Edge en dos ejecuciones. Coincidieron
los PID de PostgreSQL, Redis, Nest, Vite, Nginx y del Quick Tunnel en
ambas. La lectura de Twilio confirmó las tres URLs DEV y POST. El
almacenamiento privado, el recuperador de grabaciones y las comprobaciones
de ingress y firma del piloto pasaron. Pasaron 11 pruebas sintéticas del
lanzador y cinco del ingress existente. Las pruebas de reemplazo y
sincronización usaron dobles. En esta verificación, Twilio se consultó
sólo en lectura y no se iniciaron llamadas. El arranque en frío queda
pendiente para el próximo encendido de Windows. PHYS-A0 permanece
**NO-GO**. [Uso y evidencia del arranque diario](INCONNECT_OPERATIONS_AND_UPGRADES.md#arranque-diario-desde-windows-dev-local-r2-lite)

## Checkpoint del 30 de noviembre de 2026

**DEV-LOCAL-R1 recuperado con Voice V2.1.** PostgreSQL 55432 y Redis
56379 se verificaron en sus instancias dedicadas. El build V2.1 volvió
a servir Nest 33000 con migraciones y cron deshabilitados. Vite 33001,
Nginx 34080 y el Quick Tunnel dedicado quedaron operativos. Twilio
confirmó por GET las tres URLs de la TwiML App y del número Voice DEV
en el origen vigente del túnel. Los cuatro webhooks rechazaron los POST
sin firma con 403 por Nginx y por el
túnel. La ruta de Conference devolvió 404. Inbound y Outbound
quedaron en `true` en disco y en Nest. Las lecturas antes y después
de la recuperación coincidieron en 41 llamadas, 14 ofertas, 74
tramos, 504 s y cero reservas activas u obsoletas y ofertas abiertas.
La evidencia privada está en `voice-resume-20261130.upwcz2uT` bajo
el runtime dedicado.

**Voice V3 instalado y habilitado en DEV-LOCAL-R1.** El Slow
`1795784400000` avanzó los cursores de instancia y workspace.
El respaldo PostgreSQL se verificó y se conservaron 41 llamadas,
14 ofertas, 74 tramos y 504 s con cero reservas y ofertas abiertas.
Pasaron las pruebas físicas reversibles de exclusión, reservas,
participantes, callbacks, cancelación y transferencia directa.
El callback exacto quedó en Nginx y en el Quick Tunnel existente.
Inbound, Outbound, Conference, recuperación, Hold y Transfer
quedaron activos de forma persistente para los dos agentes
del piloto. La verificación de audio y las operaciones REST sobre
una sala activa quedan para las llamadas manuales. PHYS-A0 sigue
**NO-GO**. [Voice V3, evidencia y piloto manual](INCONNECT_VOICE_V3.md#instalación-física-y-habilitación-del-30-de-noviembre-de-2026)

**Voice V3 R1 aplicado en DEV-LOCAL-R1.** La llamada manual investigada
abrió la sala de Twilio, pero la oferta al administrador quedó
bloqueada antes de crear el tramo de navegador. R1 reutiliza la
transacción de Conference al comprobar la membresía. Pasaron 87
pruebas focalizadas y la comprobación del bloqueo en PostgreSQL
dedicado. Nest y Vite sirven R1. Inbound, Outbound, Conference,
recuperación, Hold y Transfer siguen activos. La llamada de prueba
quedó cancelada y la oferta cerrada, sin conversación ni reservas
pendientes. [Voice V3 R1](INCONNECT_VOICE_V3.md#r1--despacho-de-la-oferta-entrante)

**Voice V3 R1 validado y cerrado operativamente en DEV-LOCAL-R1.** El
operador confirmó audio bidireccional, Hold con música y transferencias
directas y asistidas con los dos navegadores y el celular autorizado.
La verificación de sólo lectura correlacionó tres llamadas atendidas
(dos entrantes y una saliente), 397 s, 13 tramos terminales, seis
transferencias completadas y una asistida rechazada. Twilio confirmó
tres salas terminadas sin participantes activos. PostgreSQL quedó sin
llamadas activas, ofertas abiertas ni reservas de transferencia. El
cierre del historial de la cancelación asistida y el rechazo directo
reportados sigue pendiente de correlación. Las diferencias de nombre
del Lead son coherentes con Record Access. En el corte no había
conciliaciones pendientes. Inbound, Outbound y Conference permanecen
habilitados. PHYS-A0 sigue **NO-GO**. El cierre corresponde al piloto de
desarrollo y la grabación permanece deshabilitada.
[Evidencia, límites y UX](INCONNECT_VOICE_V3.md#cierre-funcional-y-operativo-de-r1-en-dev-local-r1)

**Voice V4 implementado en fuente con almacenamiento definitivo privado.**
V4 agrega grabación de entrada y salida tras confirmación de consentimiento,
segmentos que excluyen consultas asistidas, ingestión durable y reproducción
autorizada desde almacenamiento propio. La entrega en fuente precedió a la
instalación dedicada registrada abajo. [Voice V4](INCONNECT_VOICE_V4.md)

**Voice V4 instalado y habilitado sólo para el piloto de DEV-LOCAL-R1.**
El Slow exacto `1795791600000` quedó aplicado y registrado en instancia y
workspace. Coincidieron las huellas de las 46 llamadas históricas, tramos,
ofertas, archivos y permisos anteriores. La API, Vite, el callback DEV y el
recuperador V4 se verificaron. Inbound, Outbound y Conference permanecen
habilitados. Sólo se admite grabación del celular autorizado con los dos
agentes y un Lead vinculado, tras consentimiento. Las llamadas manuales y
la validación física de la grabación siguen pendientes. PHYS-A0 sigue
**NO-GO**. [Instalación y primer ensayo](INCONNECT_VOICE_V4.md#instalación-y-piloto-dev-local-r1-del-30-de-noviembre-de-2026)

**Voice V4 R1 · interrupción de telefonía en DEV-LOCAL-R1.** Cloudflare
dejó de reconocer el Quick Tunnel anterior. Twilio registró HTTP 502 y
`11200` en cuatro entradas y dos salidas antes de obtener TwiML.
Las rutas locales, el esquema V4 y su recuperador siguieron disponibles.
El conector de reemplazo responde por las seis rutas con firma. Con
autorización específica se sincronizaron y verificaron las tres URLs
del piloto en Twilio. El backend genera sus callbacks para el origen
nuevo y rechaza firmas calculadas para el anterior. Inbound, Outbound,
Conference y Recording permanecen habilitados. Quedan pendientes la
primera grabación física y la futura sustitución del Quick Tunnel por
un endpoint HTTPS estable. PHYS-A0 sigue **NO-GO**.
[Incidente y verificación R1](INCONNECT_VOICE_V4.md#r1--incidente-del-túnel-de-dev-local-r1)

## Checkpoint del 27 de noviembre de 2026

**Voice V3 en fuente, pendiente de instalación y piloto.** Conference
para entrada y salida del piloto, Hold, Resume, transferencias directas
y asistidas, recuperación de servidor e historial sobre una sola
llamada lógica. La admisión y las capacidades parten deshabilitadas.
El Slow dedicado queda preparado sin ejecución física. Se conserva
el cierre V2.1 como evidencia del entorno activo. PHYS-A0 sigue
**NO-GO**. [Voice V3, instalación y pruebas manuales](INCONNECT_VOICE_V3.md)

**Voice V2.1 cerrado en DEV-LOCAL-R1.** El operador aprobó R1,
el selector y el refinamiento visual. Se verificaron seis llamadas
posteriores a R1 y cuatro ofertas consecutivas del pool general
que alternaron Administrador y Voice Test, todas sin vínculo CRM.
Se restauró y cotejó el compuesto telefónico original del Lead
sintético. El inventario final registra 41 llamadas, 14 ofertas,
74 tramos, 504 s y cero reservas activas u obsoletas. Se conservaron
ambos agentes en **Voice V2.1 — DEV** e Inbound y Outbound siguen
habilitados. Quedan pendientes la concurrencia de dos llamadas
telefónicas reales y los casos sin evidencia individual descritos
en el cierre. PHYS-A0 sigue **NO-GO**.
[Cierre y manifiesto de Voice V2.1](INCONNECT_VOICE_V2_1.md#cierre-del-piloto-en-dev-local-r1)

**DEV-LOCAL-R1 recuperado con Voice V2.** Se comprobó PostgreSQL 55432
y se restauraron Redis, Nest, Vite, Nginx y el Quick Tunnel dedicado.
Twilio confirmó las tres URLs Voice DEV tras el cambio de hostname. Las
cuatro rutas rechazaron solicitudes sin firma, las dos direcciones
quedaron habilitadas en el build V2 y se conservaron 27 llamadas,
46 tramos, 443 s y cero activas. [Recuperación](INCONNECT_VOICE_V2_1.md#recuperación-de-dev-local-r1)

**Voice V2.1 instalado y habilitado en DEV-LOCAL-R1.** El Slow
`1795780800000` avanzó ambos cursores y preservó 27 llamadas, 46 tramos,
443 s y cero activas. Administrador original y Voice Test quedaron
configurados en el Commercial Team de prueba, con fallback y reintentos
activos a 20 s por oferta, 3 ofertas y 60 s totales. La prueba física
reversible y el ensayo de NO_MATCH con restauración pasaron. Inbound y
Outbound siguieron habilitados para las pruebas manuales de R1.
PHYS-A0 siguió **NO-GO**.
[Instalación y evidencias de Voice V2.1](INCONNECT_VOICE_V2_1.md#instalación-física-y-habilitación)

**Voice V2.1 R1 operativo en DEV-LOCAL-R1.** La revisión de ofertas
y el AOF confirmó una nueva concesión del administrador después
del desregistro mientras seguía su preferencia Available. Offline
revoca ahora la concesión y persiste el cierre a nivel operador,
con reserva y screening protegidos. Phone incorpora el selector
compacto con traducción al español. El reinicio preservó 35 llamadas,
61 tramos, 489 s y cero activas, con ambos flags habilitados.
La prueba física de revocación desde dos sesiones autenticadas
pasó. El cierre posterior documenta la prueba manual con los dos
navegadores y la alternancia del pool general.
[Diagnóstico y verificación de R1](INCONNECT_VOICE_V2_1.md#r1--cierre-de-recepción-y-selector-de-phone)

## Checkpoint del 26 de noviembre de 2026

**Voice V1.4 funcionalmente validado en DEV-LOCAL-R1.** El administrador
registró una llamada vinculada desde Phone con 42 s y una remarcación
desde Recents con 8 s, asociada al Lead original y visible en Calls y
Recents. Voice Test registró una llamada sin Lead con 18 s, dos tramos,
los dos identificadores CRM nulos y visibilidad en su Recents. El cierre
confirmó 11 intentos, 22 tramos, 372 s y cero llamadas activas. El teléfono
y selector originales se restauraron. Outbound persistente quedó `true`
con el administrador y la API autenticada devolvió `ready`.
Sigue pendiente confirmar la recepción remota de DTMF. Recents oculta
las llamadas vinculadas cuando el teléfono visible del Lead deja de
coincidir con el destino histórico. Calls las conserva según los permisos.
PHYS-A0 sigue **NO-GO**. [Procedimiento y evidencia](INCONNECT_VOICE_V1_4_DEV_LOCAL_INSTALL.md#resultado-del-cierre-del-26-de-noviembre-de-2026)

**Voice V2 instalado y habilitado en DEV-LOCAL-R1.** Piloto entrante por
Twilio con un operador explícito y un único Lead propio que coincida por
teléfono. Usa el Device global, el índice de exclusión existente y
persistencia de llamada lógica y tramos. El Slow `1795694400000` preservó 11
llamadas, 22 tramos y 372 s y quedó como cursor de instancia y de workspace.
Redis, Nginx, el Quick Tunnel y Twilio quedaron verificados. El mismo Caller ID
contratado recibe por Voice V2. Ambos flags quedan habilitados de forma
persistente para el administrador original. La primera llamada real
identificó el Lead y conectó. R1 corrigió su finalización y recuperó sus
16 s confirmados, con cero llamadas activas después del despliegue.
El operador validó llamadas consecutivas, rechazo, cancelación y cierre.
El cierre del piloto confirmó 27 llamadas, 46 tramos, 443 s y cero activas.
El refinamiento visual de entrada y finalización quedó en DEV-LOCAL-R1.
[Voice V2](INCONNECT_VOICE_V2.md)
· [Instalación, operación y primera llamada](INCONNECT_VOICE_V2_DEV_LOCAL_INSTALL.md)

**Nomenclatura vigente de Voice.** V4 cubre grabaciones y reproducción
autorizada. Supervisión y estadísticas quedan en un incremento separado.
[Backlog de telefonía](INCONNECT_PRODUCT_BACKLOG.md#req-tel-001--inconnect-telephony--softphone)

## Checkpoint del 25 de noviembre de 2026

**DEV-LOCAL-R1 recuperado tras un apagado completo.** Los cinco servicios
dedicados están saludables y Nest mantiene Voice Outbound deshabilitado.
PostgreSQL conserva el esquema, tracking, cursor y las tres llamadas de
Voice V1.2. Twilio confirmó por SID los tres tramos al destino, que suman
80 segundos. El nuevo Quick Tunnel pasó las comprobaciones públicas de
routing y se sincronizó con `app.env` y la TwiML App de desarrollo. Nest
quedó saludable con la salida deshabilitada. PHYS-A0 sigue **NO-GO**.
[Evidencia del piloto y de la recuperación](INCONNECT_VOICE_V1_2.md#recuperación-del-25-de-noviembre-de-2026)

**Voice V1.2 validado funcionalmente en DEV-LOCAL-R1.** El operador
confirmó el cronómetro efectivo, el bloqueo desde la segunda pestaña, el
colgado desde Twenty y Calls. La ventana final sumó 54 s contestados,
`no-answer` sin conversación y 5 s contestados. PostgreSQL y Twilio
coincidieron por tramo. Twilio confirmó tres llamadas para el operador y el
destino, sin una cuarta. El historial acumula seis intentos, cinco
contestadas y 139 s. El observador confirmó HTTP 200 `disabled` a las
10:25:18. Quedan la reproducción controlada de `No answer` sin buzón, el
estado de proveedor `canceled` y la captura directa del HTTP 409 del
intento simultáneo.
[Evidencia de la ventana](INCONNECT_VOICE_V1_2.md#ventana-supervisada-del-25-de-noviembre-de-2026)

**Voice V1.3 y UI Polish cerrados.** El operador reportó Keypad y los
selectores de audio visibles durante una llamada real en DEV-LOCAL-R1.
El usuario aprobó el refinamiento tras revisar las capturas simuladas.
Quedan pendientes la recepción remota de DTMF, la compatibilidad con
hardware y navegadores no probados y la revisión del refinamiento en una
llamada real. La ventana cerró con HTTP 200 autenticado `disabled` a las
11:11:05. A las 11:39:29 se reconfirmó `false` en el proceso de Nest y
`app.env`. PHYS-A0 sigue **NO-GO**.
[Cierre de Voice V1.3 y UI Polish](INCONNECT_VOICE_V1_3.md)

**Voice V1.4 instalado en DEV-LOCAL-R1.** Los comandos `1795608000000`
y `1795608000001` completaron el DDL y el refresco. Los cursores de
instancia y workspace avanzaron a los pasos previstos y se conservaron
siete llamadas, catorce tramos y 274 s. Phone Access, lookup, Calls y
Recents se confirmaron por API autenticada con Outbound `disabled`.
El Quick Tunnel responde HTTP 200 en `/ready` y su URL ya está
sincronizada en Nest y en la TwiML App. `Voice Pilot — DEV` tiene un
único miembro, sus dos grants independientes y una regla Lead
`ownRecords` en MANAGED. La ventana real confirmó un Click-to-Call
contestado con 30 s y el cierre `disabled`. Se corrigió el proveedor de
Phone en la barra lateral y el operador confirmó Keypad y Recents en
navegador. El refinamiento posterior incorpora pestañas segmentadas,
búsqueda automática y Recents compacto. El checkpoint del 26 de noviembre
registra el cierre funcional posterior. [Voice V1.4](INCONNECT_VOICE_V1_4.md) · [Instalación y evidencia](INCONNECT_VOICE_V1_4_DEV_LOCAL_INSTALL.md)

## Checkpoint del 24 de noviembre de 2026

**Voice V0 de salida quedó validado de extremo a extremo en DEV-LOCAL-R1.**
El operador autorizado llamó manualmente desde un Lead al único celular de
prueba aprobado. La primera llamada llegó al celular y terminó poco después de
contestar. En la segunda, Twilio registró **55 s** en el tramo navegador → Twilio
y **47 s** en el tramo Twilio → celular, ambos con estado `completed`.
El operador confirmó que la conexión se mantuvo estable y que hubo audio en
ambos sentidos. Tras la prueba, el endpoint autenticado devolvió HTTP 200 con
`disabled` y Nest volvió a arrancar con `INCONNECT_VOICE_ENABLE_OUTBOUND=false`.

El piloto incluyó la proyección de los componentes de Phone mediante la lectura
autorizada, la ACL persistida para las intenciones en Redis dedicado y los
diagnósticos del softphone y de la emisión de sesión. La validación corresponde
al entorno de desarrollo y al destino aprobado. Voice V0 carece de autorización
para producción y PHYS-A0 sigue **NO-GO**. [Evidencia y correcciones del piloto](INCONNECT_VOICE_V0_R2.md#evidencia-de-voice-v0)

**Voice V1.1 validado funcionalmente en DEV-LOCAL-R1.** El operador confirmó
dos llamadas salientes reales con audio bidireccional. El softphone conservó
la llamada, el Lead original y el cronómetro al navegar entre Leads y
Messaging. Se comprobaron minimizar, expandir, silenciar, reactivar, colgar
desde otra pantalla y comenzar una segunda llamada con estado limpio. Al
cerrar R9, Nest quedó en `INCONNECT_VOICE_ENABLE_OUTBOUND=false` y el
observador autenticado confirmó HTTP 200 `disabled`. PHYS-A0 sigue **NO-GO**.
[Evidencia funcional de Voice V1.1](INCONNECT_VOICE_V0_R2.md#evidencia-funcional-del-24-de-noviembre-de-2026)

**Voice V1.2 instalado en DEV-LOCAL-R1.** El Fast `1795521600000` completó
el DDL y tracking de instancia y workspace con respaldo comprobado y
cursor conservado. La exclusión concurrente se verificó en PostgreSQL
con transacciones revertidas. La URL coincide entre Twilio y la
configuración local, Nest está saludable con salida deshabilitada y Vite
sirve los módulos actuales de Calls. El callback público rechaza firmas
ausentes e inválidas. Las pruebas de firma válida y persistencia del
servicio se revirtieron por completo. En el piloto manual, el operador vio
tres intentos contestados con 69, 7 y 4 segundos, para un total de 80 s.
Las dos últimas respuestas fueron de buzón. El observador confirmó el cierre
con HTTP 200 `disabled` a las 17:24:13, hora de Ciudad de México. Quedan los
casos reales `no-answer` y `canceled` y la evidencia del conflicto desde
otra pestaña.
[Voice V1.2, DDL y validación](INCONNECT_VOICE_V1_2.md)

## Checkpoint del 18 de noviembre de 2026

**DEV-LOCAL-R1** es el entorno funcional de desarrollo en WSL2. La evidencia
física de este apartado corresponde sólo a ese entorno. La revisión del
checkpoint usó los registros locales existentes y la fuente.

- **Gate A · servicios dedicados.** PostgreSQL **18.6** en `127.0.0.1:55432` y
  Redis **8.10.0** en `127.0.0.1:56379`, con almacenamiento y credenciales
  propios fuera del checkout. [Registro histórico de Gate A](INCONNECT_DEV_LOCAL_R1.md)
- **Gate B · bootstrap físico.** Se registraron **182 Legacy, 127 Fast y 33
  Slow**, con cero Workspace Commands en Gate B. El registro acredita
  INSTALL-F1 sin SQLSTATE 42P07 y la aplicación de los Fast F13
  `1790793305698` y `1790793305700` y del Fast de Attention `1792540800000` en
  el destino dedicado. F13 auto-create quedó desactivado y Attention en
  `DISABLED`. El Store del Distribuidor quedó sin instalar.
- **Gate C · CRM real.** API Nest en `127.0.0.1:33000` y frontend Vite en
  `127.0.0.1:33001`, con workspace y administrador locales. El Lead se
  configuró con **Name** y **Owner**. Se incorporó **Phone** para Voice.
  Para Admin, la política de Record
  Access está `MANAGED`, revisión `1`, con source mode `transition`.
  En Chrome se verificaron la creación, la edición y la persistencia tras
  recargar el mismo Lead. El alta con Owner explícito funcionó y la escritura
  con Owner nulo fue denegada. Worker y cron quedaron inactivos.
  [Operación local](INCONNECT_OPERATIONS_AND_UPGRADES.md#dev-local-r1--operación-del-crm-real)
- **VOICE-V0-R1 · instalado y probado en Chrome.** El botón **Llamar** y
  el softphone inicial mostraron el destino leído desde el CRM con los permisos
  vigentes, incluidas la recarga y la vista sin Phone. La salida permaneció
  deshabilitada. Se corrigió de forma persistente la ACL del usuario de
  aplicación del Redis dedicado para permitir `PUNSUBSCRIBE`. El
  recorrido posterior registró cero nuevos `NOPERM` de ese comando.
- **VOICE-V0-R2 · SOURCE-ONLY.** La fuente incorpora `@twilio/voice-sdk`
  **2.19.0**, Access Tokens de **300 segundos** e intenciones de **45 segundos**.
  Los registros previos de Jest acreditan cinco casos del servidor y cuatro
  con SDK simulado. Cubren la firma del callback, la denegación del destino
  fuera de lo aprobado y la revalidación de autorización y Phone. El sondeo
  previo de la API activa devolvió **HTTP 404** en
  `GET /auth/inconnect-voice/status`. Quedan pendientes el build de instalación
  y el reinicio autorizado de Nest con R2. La llamada real, el webhook público
  y la activación de Twilio Voice siguen pendientes.
  [Guía de Voice R2](INCONNECT_VOICE_V0_R2.md)

El Distribuidor de Leads conserva **ACCEPTED SOURCE-ONLY**. El Store
sigue sin instalar y el Distribuidor sin activar. PHYS-A0 sigue **NO-GO**
y PG0/PG1, Stage C5 y exact-upgrade operativo siguen **BLOCKED**.

## Checkpoint del 10 de noviembre de 2026

### INSTALL-F1 · corrección SOURCE-ONLY

El commit `24deec2f970d1d0369beb4c331b8e185c67cccd9` corrige en fuente la
colisión entre la creación de la tabla de metadata por TypeORM y la migración
Core histórica que crea esa misma tabla. El tramo histórico usa un DataSource
temporal sin entidades y conserva una transacción por migración. Fast/Slow
conserva su runner. Los registros privados de validación
acreditan cinco suites focales y 46 pruebas aprobadas con transporte de
PostgreSQL simulado, incluido el caso de regresión con el ejecutor real de
TypeORM. También registran lint focal y de diff, typecheck, formato y whitespace.
Quedan pendientes la comprobación física del SQLSTATE 42P07 y la validación del
bootstrap completo. El Store del distribuidor sigue como propuesta SQL inerte
sin vía de instalación autorizada bajo los gates vigentes. [INSTALL-F1](INCONNECT_INSTALL_F1.md)

### STAGING-S0 · Compose preparado en fuente

El commit `51ead3881fa18ccc0feb1d0afe8e1dd46483c27a` añade el Compose de
staging. Con entradas válidas y sin perfiles seleccionados, el arranque
predeterminado selecciona cero servicios. Si se selecciona la aplicación, su
perfil `staging-app-blocked` sustituye el entrypoint por una salida con error
y vacía el comando. Esta barrera es explícita e independiente de los flags de
migración y cron. S0 acredita configuración en fuente. [Diseño S0](../../twenty-docker/inconnect-staging/README.md)

### STAGING-S1 · servicios de datos en Proxmox

Según el reporte del checkpoint S1, en la VM Proxmox existente se iniciaron y
comprobaron físicamente PostgreSQL y Redis de staging. El reporte describe una
red Docker interna, sin puertos publicados para los almacenes, y configuración
dedicada y aislada de los servicios productivos. El Compose respalda ese
diseño. La evidencia operativa se atribuye al reporte histórico facilitado para
esta sincronización. El estado actual de los contenedores y el perímetro
efectivo de la VM quedan sin comprobación en esta revisión.

### STAGING-S2 y STAGING-S2-R1 · entradas del build

- **S2.** El commit `e499bb29c08a363745ef9a8dc2d675834ca62df5` prepara
  el contexto del fork fijado a `51ead3881fa18ccc0feb1d0afe8e1dd46483c27a`
  y la receta de build. El registro local de S2 inicial documenta la revisión
  estática de la receta y del contexto.
- **S2-R1.** El commit `8c5fc5bacdaba2699d48c606b1ea251d68d641e1` corrige
  las continuaciones del bloque APK en el Dockerfile generado e incluye una
  [prueba de regresión](../../twenty-docker/inconnect-staging/test_prepare_staging_build.py).
  La corrección y la prueba constan en fuente. La validación estática de R1
  fue reportada en la entrega. El registro local identificado para S2
  precede a esa corrección.
- **Preparación reportada en Proxmox.** Se transfirió el contexto corregido
  y se verificó su SHA-256. Se descargaron las imágenes Node y BuildKit fijadas
  por digest y un conjunto de 26 paquetes APK. Se reportaron verificación de
  integridad y firmas de los paquetes y una simulación offline de instalación
  satisfactoria. Estos resultados proceden del reporte facilitado para esta
  sincronización. Los manifiestos y registros de Proxmox correspondientes
  quedan sin cotejo local.
- **Pendiente.** El build de la imagen de Twenty sigue sin ejecutarse según
  el checkpoint. Queda por verificar la aprobación del snapshot APK, cerrar
  los manifiestos definitivos y confirmar la preparación completa del builder.
  La descarga y la verificación reportadas acreditan sólo la preparación
  descrita. La aprobación del snapshot y la reproducibilidad del build
  requieren evidencia propia. El checkpoint de staging registra que Nest y
  el worker siguen sin arrancar y que el bootstrap, las migraciones y la
  instalación del Store siguen sin ejecutarse. [Procedimiento S2](../../twenty-docker/inconnect-staging/STAGING-S2.md)

### STAGING-S2-R2 · cierre operativo preparado en fuente

- **Reporte físico del operador.** La VM tiene ~23 GiB reconocidos, 4 vCPU
  y 82 GB libres. Sobre los 26 candidatos cotejados contra índices firmados,
  la clausura seleccionada es de 18 instalaciones y cero upgrades. Se
  reportaron los hashes de los archivos y la simulación offline correctos.
  La huella SHA-256 del manifiesto candidato consta en la evidencia local.
  El builder dedicado está registrado e inactivo. El perímetro R1
  reportó acceso Yarn y DROP hacia los almacenes, con HTTPS público y reglas
  volátiles. El jefe autorizó compilar en la VM bajo los límites y separación
  reportados, sujeto a la preparación técnica del entorno.
- **Fuente R2.** Se reprodujo el SHA-256 del Dockerfile R1. La ruta propuesta
  fija bridge interno, firewall propio persistente, proxy CONNECT por
  autoridad exacta y preflight para el nodo dedicado. Conserva el Dockerfile
  R1 y deriva el tar sólo para añadir el proxy al RC Yarn. Incluye probe
  sobre el worker real y verificación del tar. El runbook R2 se conserva en
  el expediente local.
- **Gates.** Falta completar el registro independiente de claves Alpine,
  snapshot y manifiesto, aprobar el delta de contexto y autorizar/validar el
  perímetro y las dependencias en la VM. Bootstrap y primer build siguen
  bloqueados hasta sus gates respectivos. La entrega es SOURCE-ONLY.
  Se conserva `staging-app-blocked` y el alcance operativo de S1.
  El registro de aprobación R2 se conserva en el expediente local.

### DEMO-A1–A5 · demostración visual con Storybook

El commit `6b30325a2e3c06be23c2c6740cf397f694efdd8a` contiene las 26 rutas del
[inventario de la demo](../../twenty-front/.storybook-demo-a5/GIT.md). Incluye
las configuraciones y las historias nuevas. El editor estándar de Roles ya
estaba versionado. Las bitácoras locales preexistentes de navegador
documentan la compilación estática probada en Chrome de Windows y el recorrido
de los componentes reales con datos ficticios y operaciones simuladas con
Apollo/MSW. Los builds estáticos y los registros son artefactos locales.

| Etapa | Interfaz o recorrido validado en Chrome |
| --- | --- |
| DEMO-A1 | Commercial Teams. Editor, coordinación y membresías de ejemplo. |
| DEMO-A2 | Record Access y editor estándar de Roles de Twenty. |
| DEMO-A3 | INCONNECT Messaging. Bandeja, historial, estados y contexto CRM. |
| DEMO-A4 | INCONNECT Lead Management. Selección, vista previa y estado de almacenamiento no disponible. |
| DEMO-A5 | Portada ejecutiva navegable con las cinco interfaces anteriores. |

En A4 y A5, la vista previa EVEN de 50 Leads ficticios mostró un reparto
**25/25**, **40 propietarios conservados**, **10 cambios propuestos** y
**0 registros procesados**. La confirmación estuvo deshabilitada. Lead Management
sigue **ACCEPTED SOURCE-ONLY**. Las pruebas de Storybook acreditan el recorrido
visual y las interacciones simuladas. Quedan fuera de su alcance la persistencia
en PostgreSQL, el enforcement de Record Access en el backend, los envíos por
Twilio, las transferencias reales de propietarios, la instalación de F13 y
del Store y el arranque funcional del CRM completo. [Guía](../../twenty-front/.storybook-demo-a5/README.md) ·
[Guion ejecutivo](../../twenty-front/.storybook-demo-a5/GUION.md)

## Resumen por módulo

| Módulo | Fuente / aceptación acreditada | Evidencia física e instalación por entorno | Pendiente / bloqueado |
| --- | --- | --- | --- |
| Record Access / Owner Integrity | Implementado: políticas, SQL ORM v1/v2, Owner, persistencia, modos ENV/transition/database, caches y Settings. Hardening de eventos/Owner: `cb7271ca0c` (2026-10-16); fuente presente en HEAD. | Baseline histórico local `database` del 2026-08-24. DEV-LOCAL-R1 validó Lead con Admin `MANAGED` revisión `1`, en `transition` y con Owner explícito. | Superficies no soportadas siguen denegadas. El alcance físico del 18 de noviembre se limita a DEV-LOCAL-R1. |
| Commercial Teams | Implementado bajo Record Access: administración, membresía, atomic move, cache endurecido y Settings. Contrato conservado del checkpoint histórico. | Baseline local reportado el 2026-08-24; no es aceptación física universal ni inspección actual. | No cambiar Roles por membresía; no rediseño ni despliegue nuevo. |
| Lead Management | **ACCEPTED SOURCE-ONLY — INCONNECT LEAD MANAGEMENT INTEGRATED MVP**, aceptación independiente 2026-10-27, commit `f164bf937a`. | CRUD del Lead base verificado en Chrome en DEV-LOCAL-R1. Para el Distribuidor siguen pendientes el Store, la validación física integral y la activación. | NORMAL/MESSAGE_PENDING NOT_READY; TODOS deshabilitado. |
| Messaging base | Fuente integrada: persistencia, autorización, inbox, manual Pending, Favorite/Unread, media, Send, templates, realtime, context/Settings y linking manual. | Pruebas históricas de desarrollo/disposable de comandos, work-state, context y linking; ver contratos y evidencia histórica. No se inspeccionó instalación actual. | Límites funcionales en backlog; ningún despliegue nuevo acreditado. |
| WhatsApp Attention | Dominio/C1/C2 y capas I-A/I-B/II/III-A/B1/R1–R4 implementadas en fuente. R4 **ACCEPTED SOURCE-ONLY** según commit `0c5936907b` del 2026-10-26. | Gate B registró el Fast del ledger en DEV-LOCAL-R1 con Attention `DISABLED`. Sigue pendiente la aceptación física del comportamiento del ledger/R4. | Worker tracked sin registro/cutover/activación; B1 no completada operacionalmente, B2/C no iniciadas. |
| F13A/B, F13C.2B | Implementado; resolución exacta y create/link normalmente autorizado. | F13B.3 smoke local `default` reportado 2026-09-29. F13C.2B aceptado en PostgreSQL descartable el 2026-10-12. Gate B registró 5698/5700 en DEV-LOCAL-R1 con auto-create desactivado. | F13C.3 conserva sus gates operativos. La ejecución de 5698/5700 en `default` o producción queda sin acreditar. |
| PG0/PG1, Stage C5, exact-upgrade | Tooling PG0 y lifecycle inerte committed; aceptación de fuente lifecycle reconciliada el 2026-10-14/15. | Probes inocuos de namespaces no equivalen a aceptación física PostgreSQL/lifecycle. | **BLOCKED**: ejecución física PG0/PG1, Stage C5 y executor operativo. Sin adaptador live ni aceptación kernel de lifecycle. |
| Telephony REQ-TEL-001 | Voice V1.4 conserva marcador global, DTMF, Audio, Calls y Recents. Voice V2 añade piloto de recepción, registro del Device y persistencia entrante. | V1.4 validado en DEV-LOCAL-R1 con Outbound persistente. V2 cerrado en DEV-LOCAL-R1 con R1 y refinamiento visual. | Distribución multiagente. Siguen pendientes recepción remota de DTMF y autorización de producción. [V1.4](INCONNECT_VOICE_V1_4.md) · [V2](INCONNECT_VOICE_V2.md). |backend entre pestañas. V1.3 añade DTMF, audio y UI Polish. V1.4 añade Phone, marcación global y Recents personales. | V1.4 funcionalmente validado en DEV-LOCAL-R1, incluidas marcación vinculada, marcación sin Lead, remarcación y persistencia. El administrador tiene Outbound persistente. | Recepción remota de DTMF, visibilidad de Recents ante cambios del teléfono del Lead y límites de V1.2/V1.3. Producción pendiente de autorización. [V1.2](INCONNECT_VOICE_V1_2.md) · [V1.3](INCONNECT_VOICE_V1_3.md) · [V1.4](INCONNECT_VOICE_V1_4.md). |

## Lead Management integrado — aceptación del 27 de octubre

**ACCEPTED SOURCE-ONLY — INCONNECT LEAD MANAGEMENT INTEGRATED MVP.**

Evidencia contrastada sin reabrir auditorías:

- Commit `f164bf937a5260983778dbca8a3a8e833b2e1bde`, título
  `feat(inconnect): add accepted source-only lead management MVP`.
- [Contrato integrado](INCONNECT_LEAD_MANAGEMENT_INTEGRATED_MVP.md), entrega y
  remediaciones F1–F5/N1/N2. Las etiquetas «pendiente de auditoría» describen
  entregas previas al cierre, no el estado vigente.
- El cierre independiente, el inventario de integridad y la verificación de
  evidencias se conservan como evidencia privada local.
  Se verificaron **42 hashes** de su inventario contra los archivos del commit,
  sin discrepancias. El veredicto y sus límites quedan persistidos aquí; no se
  ejecutaron sus pruebas otra vez.

Ruta `/inconnect-lead-management`, navegación y pantalla «Distribuidor de Leads»
integradas en fuente. Selección de primeros 50 elegibles consultados al backend,
selección individual/por página explícita hasta 1,000 registros; lista inicial
50, lotes de 1–100 por confirmación (inicial 50). SINGLE, EVEN y MANUAL_QUOTAS
usan un pool explícito sin categorías; no se fabrica NORMAL para invocar el
motor categorizado 1B-1A. No balancea carteras históricas.

Preview backend persistido, confirmación humana, revalidación actual y
transferencia sólo mediante Common Update autorizado. Auditoría, intención
idempotente, expectedVersion, cancelación de pendientes y recuperación explícita
por UUID preservan resultados confirmados y respuesta incierta; cancelar no
revierte lotes anteriores. La recuperación de lectura fallida no crea por sí
sola incertidumbre de escritura ni libera otra intención pendiente.

Se acreditó descubrimiento SOURCE-ONLY de las seis operaciones metadata:
`inconnectLeadPoolCatalog`, `inconnectLeadPoolRecords`, `previewInconnectLeadPool`,
`inconnectLeadPoolOperation`, `executeInconnectLeadPool`, `cancelInconnectLeadPool`.
F1–F5 y N1/N2 cerrados SOURCE-ONLY. Descubrimiento/schema offline no demuestra DI
completa ni endpoint HTTP desplegado.

DDL de operaciones **propuesto**, no instalado por esta aceptación; no es comando
de upgrade registrado. Pruebas físicas PostgreSQL/Core+Workspace/locks/MVCC,
rollback/commit ambiguo, driver, eventos, DI/HTTP/E2E e instalación quedan
pendientes de autorización/aislamiento separados. NORMAL/MESSAGE_PENDING no
cuenta con clasificador operativo autorizado; **Repartir TODOS deshabilitado**.
No hay activación ni despliegue declarado, ni cambios laterales a Folio/Messaging.

### Functional Pilot 01 · DEV-LOCAL-R1 · 1 de diciembre de 2026

**Bloqueado antes de operar el CRM.** El navegador mostró dos ventanas candidatas
de Edge, «All Companies» y «Lead» (InPrivate). El control del navegador se
detuvo al intentar verificar la URL de la ventana. Quedaron sin confirmar la
identidad y los permisos de ambas sesiones. La evidencia del intento se limita
al listado de ventanas y al error de verificación. No hubo captura del flujo.

| Prueba | Resultado |
| --- | --- |
| A. Creación y persistencia al recargar | No ejecutada. |
| B. Asignación a Voice Test y persistencia | No ejecutada. |
| C. Cartera, ficha, edición persistente y exclusión de otro Owner | No ejecutada. |
| D. Reasignación, cartera, búsqueda, enlace directo, edición desde ficha abierta y acceso administrativo | No ejecutada. |

Se crearon cero Leads de prueba. No se reprodujeron defectos del CRM ni se
hicieron correcciones de producto. Para retomar, abrir las dos sesiones en
pestañas cuya URL pueda verificar el control del navegador y confirmar las
identidades. Usar dos Leads sintéticos sin teléfono, uno para la transferencia
y otro con Owner fuera del alcance de Voice Test. Dejar abierta la ficha de
Voice Test antes de la reasignación para comprobar el rechazo de una edición
desde esa ficha y verificar el valor persistido desde Administrador.

**Campos de Lead.** Disponibilidad histórica según Gate C y la [validación de
Phone](INCONNECT_VOICE_V0_R2.md#correcciones-durante-el-piloto). La metadata y la
visibilidad actuales de ambas sesiones quedan pendientes de comprobación.

| Campo solicitado | Nombre y tipo según la evidencia disponible | Disponibilidad |
| --- | --- | --- |
| Nombre | `Name`. El MVP requiere una etiqueta `TEXT`. | Documentado en Gate C. |
| Teléfono | `Phone`, campo compuesto de teléfonos. | Documentado en el piloto Voice. |
| Correo electrónico | Nombre y tipo sin verificar. | Configuración sin acreditar. |
| Owner | `Owner`, relación con Workspace Member. El MVP requiere `MANY_TO_ONE`. | Documentado en Gate C. |
| Estado o etapa | Nombre y tipo sin verificar. | Configuración sin acreditar. |
| Fase | Nombre y tipo sin verificar. | Configuración sin acreditar. |
| Fecha IU | Nombre y tipo sin verificar. | Configuración sin acreditar. |
| Origen del Lead | Nombre y tipo sin verificar. | Configuración sin acreditar. |

**Siguiente incremento del Distribuidor.** La pantalla, catálogo y selección
autorizados, estrategias `SINGLE`/`EVEN`/`MANUAL_QUOTAS`, preview, confirmación,
Common Update, auditoría y recuperación están preparados en fuente. Falta
revisar y empaquetar el DDL propuesto del Store, que carece de comando de upgrade
registrado, e instalar el esquema y el build correspondiente. Se requiere
autorización específica para la validación física en un destino aislado y, por
separado, para instalar el Store y el build en DEV-LOCAL-R1 y ejecutar la primera
distribución. PG0/PG1, Stage C5 y exact-upgrade operativo siguen **BLOCKED**.
PHYS-A0 sigue **NO-GO**. El DDL y las garantías de transacción, concurrencia y
recuperación conservan su gate de validación física. Cuando se autorice y
complete la instalación, verificar readiness, DI y HTTP. En el navegador,
seleccionar uno o dos Leads sintéticos de forma explícita, usar `SINGLE` con un
destinatario autorizado, revisar el preview, confirmar un lote y verificar Owner,
visibilidad y resultado persistido. `NORMAL`/`MESSAGE_PENDING` siguen `NOT_READY`
y `TODOS` deshabilitado. [Contrato y límites físicos del MVP](INCONNECT_LEAD_MANAGEMENT_INTEGRATED_MVP.md#límites-y-trabajo-físico-pendiente)

## Messaging / Attention — reemplazo del checkpoint 2026-10-19

No se conserva C2-I-A como siguiente fase: los commits posteriores acreditan
implementación de [I-A](INCONNECT_ATTENTION_ADAPTER_C2_I_A.md) (`bf25dcd36e`),
[I-B](INCONNECT_ATTENTION_ADAPTER_C2_I_B.md) (`f143422f59`),
[II](INCONNECT_ATTENTION_ADAPTER_C2_II.md) (`fea20f6015`),
[III-A](INCONNECT_ATTENTION_ADAPTER_C2_III_A.md) (`9454c3f0cf`),
[B1](INCONNECT_ATTENTION_ADAPTER_C2_III_B1.md) /
[R1](INCONNECT_ATTENTION_ADAPTER_C2_III_B1_R1.md) (`2013c098f3`),
[R2](INCONNECT_ATTENTION_ADAPTER_C2_III_B1_R2.md) (`b28bc9f4b8`),
[R3](INCONNECT_ATTENTION_ADAPTER_C2_III_B1_R3.md) (`914df6578f`) y
[R4](INCONNECT_ATTENTION_ADAPTER_C2_III_B1_R4.md)
(`0c5936907b61ff1989ffac566e9fb6e036bb6d26`). Son checkpoints de fuente,
no migraciones ejecutadas. Los documentos sucesivos recogen aceptación
comunicada de los anteriores; para R4 el soporte persistente inspeccionado es
el commit que declara aceptación SOURCE-ONLY. No se encontró disponible su
informe independiente temporal en `/tmp`; no se inventa reproducción nueva.

R4 contiene unidad causal inbound completa preparada: Receipt durable v1,
Conversation/Epoch/Message/Attachments, writer/ledger/audit/Outbox y finalización
Receipt en una transacción primaria. PREPARED no equivale a COMMITTED. Un commit
incierto requiere reconciliación, no replay ciego. Existen barreras legacy y
compatibilidad Outbox, pero **el nuevo ejecutor no está registrado como worker
Nest/BullMQ ni liberado en ENABLED**. Esto supera «inbound sin composición de
atención en fuente», pero no acredita atención automática operativa.

La ruta legacy mantiene Pending manual y su API boolean same-value no-op.
Favorite y Unread son independientes. La política aprobada exige inbound único
que abra/renueve PENDING y sólo evidencia autenticada/correlacionada HUMAN
DELIVERED/READ que cierre su revisión cubierta todavía vigente. Leer nunca
confirma atención; TEMPLATE es formato, no HUMAN. Intención/revisión/cobertura
congeladas y epoch/origen immutable impiden que callbacks antiguos cierren una
revisión nueva. [Guardrails completos](INCONNECT_ATTENTION_GUARDRAILS.md).

Send/Dispatch/callbacks y API manual por intención/revisión no están integrados
operativamente con ese cierre. No se autoriza clasificación agregada para el
distribuidor; requiere decisión separada sobre autoridad, múltiples Conversations
y tracking desconocido, ligado por workspace/object/record exactos. Unread,
teléfono y boolean Lead nunca sustituyen shared attention.

Bloqueos retenidos de R4: aceptación PostgreSQL física; cutover de emisión y
procesamiento v1/ENABLED y drenaje legacy; protocolo gate-first de todos los
writers ProviderConnection y revocación; coordinación outbound/manual;
custodia/restore, monitoreo y recuperación. Revisión de fuente aceptada no cierra
esos bloqueos ni inicia B2/C. PostgreSQL es la única autoridad de ledger;
Redis/caches/realtime/BullMQ nunca prueban completitud ni idempotencia.

## F13 y gates operativos retenidos

[F13/ORM](INCONNECT_F13_AND_ORM_CONTRACT.md) conserva `effectiveEnabled =
autoCreateEnabled && readiness === READY_FOR_RUNTIME`, autoridad técnica ordinaria,
Owner independiente y misma transacción Core/Workspace. UNIQUE existente enlaza;
NO_MATCH fresco crea sólo enabled/ready; inválido/ambiguo/not-ready queda sin
asignar; nunca relink. La aceptación física de desarrollo de 2026-10-12 no
establece instalación normal local ni despliegue.

Comandos F13 registrados 1790793305698 (configuración) **antes de** 1790793305700
(principal). C2-I-B registra el Fast 1792540800000 para el ledger. La ejecución
acreditada por Gate B se limita a DEV-LOCAL-R1, con F13 auto-create desactivado
y Attention `DISABLED`. Cualquier inspección de tracking requiere autorización
específica.

[Operaciones](INCONNECT_OPERATIONS_AND_UPGRADES.md),
[runner](INCONNECT_EXACT_INSTANCE_COMMAND_RUNNER.md) y
[harness](INCONNECT_EXACT_UPGRADE_PHYSICAL_HARNESS.md) mantienen PG0/PG1/C5 y
exact-upgrade BLOCKED. Commits de preparación: `bd4b762e35` y `3ae6090199`.
Quedan incompletas aceptación supervisor SIGTERM, propagación de muerte,
SIGKILL Stage D y guardian recovery; los probes históricos de namespaces y
cleanup no prueban aislamiento de un workload PostgreSQL. No modificar el
bind mount de reparación WSL ni normal `default`.

INSTALL-F1 corrigió en fuente la causa localizada del SQLSTATE 42P07 del setup
legacy. Gate B acreditó el bootstrap sin ese error en DEV-LOCAL-R1. La duda
FilesFieldSync sobre transaction binding sigue como seguimiento separado. Retención, purga y borrado
de workspace siguen sujetos a autorización separada.

## Uso y mantenimiento

Actualizar este estado con fecha, commit/documento y límites al aceptar una fase.
Mantener contratos separados del historial; las validaciones antiguas son evidencia
reportada, no reruns ni permiso de ejecución. La reconciliación del 2026-10-27
se basó en la rama `feature/inconnect-lead-management`, HEAD
`f164bf937a5260983778dbca8a3a8e833b2e1bde`, worktree limpio e índice vacío
antes de esa modernización. La referencia histórica completa es
`git show f164bf937a5260983778dbca8a3a8e833b2e1bde:AGENTS.md`.
El mapa de contratos empieza en [AGENTS.md](../../../AGENTS.md); el inventario y
la [matriz de preservación](INCONNECT_DOCUMENTATION_PRESERVATION.md) explican la
migración sin depender de que el lector tenga los caches locales.
