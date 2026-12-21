# REQ-FHT-001 · Field History Tracking

21 de diciembre de 2026. Implementación autorizada en fuente para Lead en
`feature/inconnect-lead-management`. La instalación, la comprobación física y
la aceptación operacional en DEV-LOCAL-R1 conservan su gate independiente.

## Contrato e integración con Twenty OSS

El escritor autorizado continúa siendo Common ORM. Se conservan las
validaciones de permisos de objeto y campos, Record Access, Owner Integrity,
los hooks de reglas comerciales y el pipeline de eventos existente.
[Contrato de seguridad](INCONNECT_SECURITY_CONTRACT.md) ·
[Common ORM](INCONNECT_F13_AND_ORM_CONTRACT.md)

El emisor nativo bufferiza UPDATED, CREATED y UPSERTED hasta el commit. La
auditoría y la materialización de Timeline consumen eventos posteriormente
mediante colas. El `before` privado de Common Update se selecciona antes del
UPDATE, mientras que `after` procede del RETURNING del mismo UPDATE. El
contrato histórico de 1A-R advierte de una posible carrera entre SELECT y
UPDATE. Por esa razón la persistencia del historial utiliza el precedente de
los triggers transaccionales OSS de Commercial Process (CP-04). No requiere
un consumidor, una cola, una API de auditoría Enterprise ni una modificación
de la publicación de eventos existente.
[Common Update 1A-R](INCONNECT_LEAD_MANAGEMENT_PHASE_1A_REMEDIATION.md) ·
[Protección de consumidores R2](INCONNECT_LEAD_MANAGEMENT_PHASE_1A_R2.md) ·
[Identidad de aplicación R3](INCONNECT_LEAD_MANAGEMENT_PHASE_1A_R3.md)

El Fast `1797872400000` crea las tablas Core de configuración, selección e
historial, con claves compuestas de workspace/objeto/campo en la selección,
índices de consulta por registro, campo, actor y fecha y una función de
captura. No selecciona automáticamente ningún objeto ni campo, ni hace
backfill. El trigger de Lead se publica mediante Settings, en la misma
transacción de la configuración. Está habilitada la protección de UPDATE y
DELETE ordinarios de la tabla de historial. El `down` rechaza la existencia de
configuración y, por la FK, de cualquier historial retenido.

El Fast aditivo `1797872400001` incorpora `changeKind` con los valores
INSERT y UPDATE procedentes de TG_OP. Se instaló antes de activar cualquier
objeto o generar entradas. El comando exige historial y configuración vacíos
y su reversión aplica la misma condición. Así se distingue un valor inicial
de una modificación posterior cuyo valor anterior era nulo.

## Configuración y metadata

Settings → Objects → Lead → Field History. Las operaciones de configuración y
publicación exigen un miembro humano activo y los permisos vigentes SECURITY
y DATA_MODEL, incluida la restricción de una aplicación autenticada. La
revisión decimal se compara bajo el lock de publicación para impedir que dos
administradores sobrescriban cambios sin observarlos. Los IDs solicitados se
resuelven contra metadata del mismo workspace y objeto. Se valida la
existencia física de cada columna elegida antes de instalar el trigger. El
límite inicial de selección es de 500 campos por objeto.

La elegibilidad usa una única función compartida por Settings, captura y
lectura. La selección es dinámica y opera por `FieldMetadata.id` persistido.
V1 admite TEXT, SELECT, MULTI_SELECT, DATE, DATE_TIME, NUMBER, NUMERIC, BOOLEAN,
RATING, UUID y relaciones MANY_TO_ONE a Workspace Member. Se excluyen campos
inactivos, técnicos, de sistema, efectos secundarios del sistema, nombres o
etiquetas asociados a credenciales/tokens/secretos y tipos compuestos u otras
relaciones sin representación admitida. Los administradores deben mantener
credenciales fuera de campos comerciales con nombres opacos. No existe una
clasificación semántica de secretos arbitrarios en metadata de Twenty.

El objeto inicial se descubre por metadata vigente `nameSingular = lead`,
activo, local y no de sistema. Las tablas son físicas y derivadas de la
metadata y del esquema autenticado. La arquitectura de persistencia es por
workspace y objeto. Ampliar la admisión a otros objetos o cambiar la identidad
lógica del objeto inicial requiere una revisión explícitamente autorizada.

El administrador selecciona los campos reales correspondientes a Owner,
etapa, fase, tipo de ingreso, Fecha IU, contador de reingresos, unidad de
negocio, fuente, campaña/ad set/anuncio (nombres e IDs), página/formulario Meta
y fecha de envío. La interfaz lista también los campos personalizados
compatibles que se creen posteriormente. No hay IDs de negocio predefinidos,
creación de campos, ni activación automática. La disponibilidad concreta de
esos campos se comprueba en el entorno únicamente al superar el gate de
instalación y acceder a Settings.

Desactivar un campo o el seguimiento global conserva el historial. Si una
metadata desaparece, queda inactiva, se vuelve sensible o cambia de tipo, se
oculta su histórico hasta que pueda acreditarse la identidad y elegibilidad
vigentes. La historia conserva identidad del campo, etiqueta al momento del
cambio y tipo. Renombrar la etiqueta actual no cambia su identidad ni sus
entradas anteriores.

## Captura y atribución

La escritura Common Create/Update de Lead comparte el QueryRunner original.
Si el caller inicia una transacción, se mantiene su propiedad y el nesting
normal de TypeORM, con descarte de los eventos conforme a la profundidad de
transacción. Si no existe, la escritura abre una transacción propia. Se exige
READ COMMITTED y el lock ROW EXCLUSIVE de la tabla antes de observar la
configuración. Settings publica bajo SHARE ROW EXCLUSIVE de la misma tabla.
Una configuración activa con trigger ausente, deshabilitado, incorrecto o
sin procedencia autorizada deniega la escritura afectada.

La función AFTER INSERT/UPDATE observa `OLD` y `NEW` efectivos de PostgreSQL,
incluidos defaults y cambios producidos por la sentencia. Registra sólo los
campos seleccionados cuyo valor difiere, con una entrada por campo y por
cambio. En el alta se registra cada valor inicialmente no nulo seleccionado,
con valor anterior nulo. Esto sólo ocurre desde la activación. La historia se
persiste en la misma transacción que el registro, no se publica por eventos.
Un rollback elimina ambos. Un replay sin modificación efectiva no añade
entradas. La deduplicación de operaciones de dominio conserva las garantías
de sus recibos/ledger existentes. Una nueva operación que efectivamente
cambia el valor vuelve a registrar ese cambio.

El ORM establece la procedencia local a la transacción en la conexión real.
El actor proviene del contexto autenticado (miembro, clave API o aplicación),
con nombre histórico e identidad estable. Se agrupan las escrituras de una
misma transacción con un UUID de operación. Las rutas de escritura REST,
Lead Distributor, Lead Capture, Commercial Process y workflow marcan su origen
mediante un contexto interno restringido al llamado y conservan el principal
efectivo.
La procedencia no concede permiso ni permite seleccionar un actor desde la
API. La ruta manual usa el contexto humano habitual, y una API key o
aplicación usa su identidad y origen correspondientes. Una llamada GraphQL
con el mismo token humano de Twenty tiene el origen MANUAL porque comparte
la identidad y entrada GraphQL de la interfaz. REST distingue el origen API
también cuando utiliza un miembro humano. Un contexto SYSTEM
genérico carece de procedencia admitida para cambios rastreados. Las rutas
fuera de Common ORM carecen de esa procedencia y fallan de forma cerrada ante
un cambio efectivo rastreado. Operaciones sin cambios rastreados se conservan.

Lead Capture registra la asignación inicial y valores mapeados desde el
momento en que se active el historial. Su rama REENTRY conserva el Lead y
devuelve el recibo vigente sin alterar automáticamente Owner, atribución o
estado comercial. El historial de ingresos de Meta continúa en sus recibos
individuales, únicos por workspace y leadgen_id. REQ-LD-001 y las reglas
definitivas de reingreso siguen fuera de esta implementación.
[Contrato de Lead Capture](INCONNECT_LEAD_CAPTURE.md) ·
[Lead Management integrado](INCONNECT_LEAD_MANAGEMENT_INTEGRATED_MVP.md)

## Consulta y presentación

Historial de cambios es una sección del Lead que se muestra en la ficha
principal y el panel lateral, independiente de Toques. Incluye campo,
anterior/nuevo, fecha y hora, actor, origen y operación.
Hay filtros por campo, nombre/ID de actor y rango de fechas local, además de
paginación por cursor decimal con 30 entradas por página. El orden descendente
por identidad de entrada conserva el orden causal por Lead (las escrituras
concurrentes de una misma fila se serializan en PostgreSQL). Una operación
grande puede continuar en la página siguiente con el mismo UUID.

Los valores se almacenan como cadenas de la representación física para
conservar números/IDs y timestamps con precisión, distinguiendo nulos de
texto vacío. SELECT conserva el valor y etiqueta de opción del momento del
cambio. La relación Workspace Member conserva UUID, y la etiqueta visible se
resuelve con una consulta Common Find Many y permisos vigentes del lector. Si
el nombre de la relación no es accesible, sólo se muestra el UUID de la
relación autorizada. El histórico no supone un permiso de lectura de otros
objetos ni de datos de miembros restringidos.

La consulta backend deriva workspace y principal de autenticación. Exige
READ estándar de Lead y su identidad, permisos de cada campo y una decisión
vigente de Record Access administrado. `not-managed`, SYSTEM, denegaciones o
autoridad ausente no conceden acceso. El EXISTS de Record Access, alcance de
workspace/objeto/registro, unión de metadata vigente, IDs de campos legibles
y filtros están en el SQL antes del límite y orden. Un Lead transferido se
consulta con el alcance del nuevo estado actual. No hay endpoints de edición
de historial, borrado o purga. El frontend obtiene las páginas sin cachear
sus valores en Apollo.

## Validación de fuente

Pruebas ejecutadas con Node Linux v24.16.0, Jest en banda, dobles de
QueryRunner/DataSource y Apollo en memoria. Las suites ORM ejercitan el
builder nativo con transporte simulado, incluyendo la procedencia en el
runner original en UPDATE simple y masivo, transferencias de Owner, permisos,
eventos y rollback simulado. Las pruebas de la migración verifican el SQL
preparado, incluyendo la comparación OLD/NEW, aislamiento, inmutabilidad y
supresión de no-op. No ejecutan PL/pgSQL contra PostgreSQL.

- Backend: 12 suites, 166 casos PASS, incluida la cobertura nueva de Settings,
  lectura y denegaciones, identidad, configuración concurrente por revisión,
  procedencia transaccional y denegación por trigger incorrecto. Se incluyen
  las regresiones de Common ORM, Owner, Commercial Process, eventos,
  Lead Distributor y atribución de Lead Capture. La reejecución de procedencia
  incorporó ocho casos de identidad y rutas REST de escritura.
- Lead Capture: una suite adicional, 9 casos PASS, con transporte de Graph
  simulado y comprobación de identidad, deduplicación, recibo y REENTRY.
- Frontend: una suite, 4 casos PASS, selección dinámica y publicación,
  desactivación conservando selección, sección de Lead, filtros y cursor, y
  representación de Owner, SELECT, texto vacío y número de alta precisión.

El conjunto cuenta 179 pruebas distintas en 14 suites. Las reejecuciones
focales posteriores no se suman dos veces. GraphQL Codegen generó los tres
documentos de operación mediante `codegen-field-history.cjs` usando un SDL
local de las firmas del resolver. La introspección de una API instalada
requiere su autorización posterior. El resultado procede del generador.

Los typechecks globales `tsgo --noEmit --incremental false` reportaron 26
diagnósticos en el servidor y 23 en el frontend en archivos ajenos a esta
entrega. Entre ellos hay flags/tipos de Messaging y tipos de Express o modales.
No hubo diagnósticos en archivos nuevos o modificados por REQ-FHT-001 en la
comprobación final de tipos. El resultado global no acredita PASS.

Formato y lint tipado focales de los dos paquetes pasaron. La única excepción
local de lint en el Fast corresponde al INSERT declarativo dentro de
`CREATE FUNCTION`. Esa definición se ejecuta por trigger después de la
publicación de tracking, y el comando de instalación contiene exclusivamente
DDL.

Evidencia local de la ejecución en `/tmp/inconnect-fht-20261221/`: logs,
JSON de Jest, códigos de salida, scope explícito, HEAD, boot ID y recursos.
Git se utilizó exclusivamente en lectura. La prueba física permanece
pendiente de autorización. Los valores exactos físicos, la carrera concurrente
entre conexiones y el rollback de filas se acreditarán tras el gate de
instalación con la autorización específica correspondiente.

## Gate indispensable para aceptación operacional

Sólo DEV-LOCAL-R1 y autorización específica del operador. Revisar Fast,
registro de comandos, plan exacto de instalación, backup y recuperación,
metadatos/columnas reales, impacto del lock de publicación, volumen y planes
de consulta antes del corte. Ejecutar el Fast y comprobar el registro de
instancia/workspace conforme al procedimiento ya establecido. Regenerar y
contrastar el contrato GraphQL contra la API instalada con autorización. El
comando de fuente no implica instalaciones, migraciones ni activación.

Después del corte y una selección autorizada de campos reales, verificar con
actores de prueba y datos conservables:

1. Activar/desactivar campos, renombrar una etiqueta y agregar un campo
   compatible nuevo. Acreditar que la revisión rechaza una publicación vieja,
   los cambios después de activar aparecen y los anteriores no se inventan.
2. Edición manual con cambio/no-op y NULL, opciones SELECT, fecha, número de
   precisión disponible y Owner. Comparar los valores anterior/nuevo con
   valores persistidos y verificar origen, fecha, agrupación y paginación.
3. Actualización por API autorizada, Common Update Many, Lead Distributor,
   regla comercial y workflow autorizado. Comprobar campos efectivamente
   modificados, principal y origen, conjunto acotado, permisos y Owner
   Integrity. Reintentar la misma operación de dominio y verificar que sus
   entradas no se duplican.
4. En dos conexiones coordinadas y con autoridad aprobada, cambiar el mismo
   campo de un Lead usando A→B y B→C. Correlacionar el OLD/NEW físico y orden
   de entradas. Forzar rollback de la escritura y de un lote parcial y
   verificar ausencia de filas de historial/CRM persistidas o eventos
   emitidos correspondientes.
5. Transferir el Owner y verificar pérdida/ganancia de acceso para Executive,
   Coordinator, Supervisor/Admin según sus permisos vigentes. Revocar READ
   de un campo y probar filtros/páginas; efectuar solicitudes con workspace,
   objeto o registro ajenos, aplicación restringida, miembro no activo y
   administración no autorizada. Verificar también denegación ante trigger o
   procedencia no disponibles.
6. Con un alta autorizada de Lead Capture, confirmar el recibo original y las
   entradas iniciales si los campos están seleccionados. Repetir la admisión
   y el reingreso conservador con su distinto leadgen_id, cotejando recibos,
   Lead, Owner, atribución y estado comercial. No alterar reglas definitivas
   ni activar REQ-LD-001.
7. Verificar desde el navegador autenticado Settings, Historial de cambios y
   Toques, y que ni sus configuraciones ni datos de servicios ajenos se
   modificaron. Revisar planes e índices con la autorización apropiada sin
   establecer purgas automáticas.

PG0, PG1, Stage C5 y exact-upgrade operativo siguen bloqueados. No hay
autorización para STAGING-S2-R2, producción, Salesforce ni Proxmox.

## Verificación operacional · DEV-LOCAL-R1 · 21 de diciembre de 2026

El operador aceptó las 179 pruebas de fuente y autorizó la instalación y
aceptación física de Lead en el entorno dedicado. **Instalado, activado y
verificado operacionalmente para Lead.** El cierre y versionado corresponden
al operador.

### Instalación y correcciones necesarias

- El clúster PostgreSQL 18.7, puerto 55432, base
  `twenty_inconnect_dev_local_r1`, identificador físico
  `7709558439011452493`, y Redis dedicado en 56379 se comprobaron antes
  del corte. Los servicios dedicados de datos, API y Vite estaban detenidos al
  inicio. Se recuperaron los datos existentes, sin reset ni provisionamiento.
- Se hicieron tres respaldos completos en formato custom, con directorios
  privados, SHA-256, inventario de pg_restore, lectura completa del archivo
  hacia /dev/null e identidad PostgreSQL antes/después. Cada ejecución
  oficial de `run-instance-commands` cotejó el inventario legacy y el único
  Fast pendiente. Los tres Fast admitidos terminaron completed en instancia
  y workspace, sin aplicar otros comandos pendientes.
- `1797872400000` creó la infraestructura de historial. El operador autorizó
  `1797872400001` al detectar que el contrato inicial no distinguía INSERT de
  UPDATE desde NULL. Ambos se instalaron antes de activar el seguimiento.
  La lectura real reveló un error de alias de TypeORM al unir metadata.
  Se corrigió la unión mediante FieldMetadataEntity y se reejecutó su suite.
- La transferencia mediante el distribuidor manual integrado encontró
  ausente su almacenamiento previamente propuesto. Con autorización adicional,
  el DDL de `lead-pool-operation.proposed.sql` se probó en una transacción
  revertida en DEV-LOCAL-R1. PostgreSQL 18 expone las restricciones NOT NULL
  en pg_constraint; se corrigió la comprobación de layout para admitir
  exclusivamente las restricciones esperadas de esas columnas. Se registró
  y ejecutó el Fast aditivo `1797872400002` para instalar ese mismo DDL,
  con reversión condicionada a la ausencia de operaciones persistidas.
  El alcance del distribuidor permanece SINGLE/EVEN/MANUAL_QUOTAS sobre
  selección explícita. REQ-LD-001 sigue pendiente.
- Durante el preflight del tercer Fast se encontraron cinco eventos nativos
  de creación del Role/permisos/miembro aislados. Se verificaron tipo,
  workspace y autoridad, cero suscripciones webhook y cero efectos
  externos. El operador autorizó únicamente el consumidor webhook dedicado.
  Los cinco terminaron sin fallos y se detuvo el consumidor antes del Fast.
- El runtime recibió acceso de lectura e inserción a historial y uso de su
  secuencia, sin UPDATE, DELETE o TRUNCATE. Configuración y selección
  recibieron únicamente los permisos necesarios. La tabla del distribuidor
  recibió SELECT/INSERT/UPDATE, sin DELETE/TRUNCATE. El API y Vite se
  verificaron por health directo/proxy y GraphQL autenticado. No se
  modificaron los archivos de configuración privada.

Las regresiones adicionales de FHT pasaron 15 casos en dos suites backend y
5 casos en una suite frontend (dos casos nuevos respecto a los 179 aceptados).
La suite de lectura corregida pasó 12 casos. La suite de layout del
distribuidor pasó 30 casos, incluida la compatibilidad PostgreSQL 18.
Los builds Nest y la compilación Lingui es-ES terminaron correctamente.
GraphQL Codegen volvió a generar sus tres operaciones a partir de la API
instalada y los documentos y firmas de operación coincidieron con la fuente.
Oxlint tipado focal pasó sin warnings ni errores en seis archivos de las
correcciones. Se comprobó la integridad de enlaces documentales y
`git diff --check`; HEAD e índice permanecieron iguales.

### Selección de metadata y resultados

Se activaron 20 campos por IDs reales, revisión 5 final: Owner, Etapa, Fase,
Tipo, Fecha UI, Reingresos, Unidad de negocio, Fuente de Leads, Campaign Id
y Name, Ad Set Id y Name, Ad Id y Name, Page Id y Name, Form Id y Name,
Fecha de envío Meta y Meta Id. Ningún campo comercial tuvo que crearse.
Los 34 campos elegibles del objeto se derivan de la metadata vigente.

Los dos Leads sintéticos `FHT-TEST-5311be40-A` y
`FHT-TEST-5311be40-B` se crearon sin teléfono ni correo.
El Role aislado de prueba y su miembro `FHT Isolated Test` tienen READ Lead, política
ownRecords, sin capacidad de crear/transferir ni administrar Settings, y
READ denegado para Campaign Id. La publicación canónica conservó
semánticamente las cinco políticas previas y añadió sólo la política
aislada (revisión 6). Las definiciones y asignaciones previas de Roles y
permisos se conservaron.

| Comprobación | Resultado físico |
| --- | --- |
| Alta y cambio posterior desde NULL | PASS. INSERT y UPDATE diferenciados; defaults y SELECT iniciales representados. |
| Edición manual | PASS. En navegador autenticado, Campaign Name de FHT-C a FHT-BROWSER-MANUAL, actor Admin y origen MANUAL. |
| Escrituras simultáneas | PASS. Una operación agrupó 12 campos efectivos; dos conexiones concurrentes esperaron el lock y registraron FHT-A → FHT-B → FHT-C en el orden real. |
| Common Update masivo | PASS. Dos Leads con el mismo UUID de operación. |
| API REST | PASS. PATCH autenticado, un cambio efectivo con origen API. |
| Rollback Common ORM | PASS. QueryRunner transaccional real con principal autenticado; 2 entradas antes, 3 dentro de la transacción y 2 después del rollback. También se conservó el valor CRM. |
| Owner por Lead Distributor | PASS. Preview y ejecución persistidos, COMPLETED versión 1. UPDATE, actor real, origen LEAD_DISTRIBUTOR y UUID de Owner anterior/nuevo. |
| Idempotencia/no-op | PASS. Replay de la operación del distribuidor sin nueva entrada; repetir una actualización idéntica tampoco añadió historial. |
| Desactivar/reactivar | PASS. Campo y objeto global conservaron historial previo, no registraron cambios durante desactivación y reanudaron a partir del valor real. Publicación con revisión obsoleta rechazada. |
| Autorización | PASS. Anónimo y Role de prueba sin Settings denegados. Antes de transferir, ambos Leads inaccesibles al perfil aislado; después de transferir A, su historial fue accesible excepto Campaign Id, excluido en filas, metadata y filtro expreso. B permaneció inaccesible. Admin conservó READ. |
| Filtros y paginación | PASS. Actor, fecha y campo por API; cursor de 30 + 19 filas, orden descendente sin duplicados. Tras PATCH REST, navegador autenticado mostró 30 + 20, incluyendo INSERT en segunda página y origen API en primera. |
| UI | PASS. Settings de Lead con 20 campos habilitados, ficha con historial agrupado, tipo de cambio, actor, origen, filtros y controles de páginas; actividad comercial/Toques se mostró independientemente. |

El resultado final de la consulta PostgreSQL fue de 63 entradas,
12 INSERT MANUAL, 49 UPDATE MANUAL, 1 UPDATE API y 1 UPDATE
LEAD_DISTRIBUTOR, exclusivamente en los dos Leads de prueba. Se conservaron
las entradas de creación y modificación; no se fabricó historia previa.

### Extensión futura a Folio ISO

La función instalada `core.inconnectHistoryColumn` se evaluó contra
metadata real de objetos locales activos. Lead tuvo 34 campos compatibles;
Folio ISO (nombre lógico `folio`) tuvo 3. La misma consulta identificó
campos compatibles en company (2), dashboard (2), note (1),
opportunity (4), person (1), task (4) y workflow (3). La comprobación
física confirmó una sola configuración activa y un solo trigger de captura,
ambos de Lead. La API Settings rechazó Folio.

La extensión exige una decisión de admisión explícita por objeto
configurable, sustituir la restricción Lead en `loadHistoryLead`, la
admisión de procedencia de Common ORM y los componentes Settings/ficha por
el criterio de metadata autorizado. Después debe verificarse existencia
física de columnas, compatibilidad con sus tipos y relaciones, identidad
estable de campos, Record Access y Owner independientes, permisos de
lectura actuales, actor y rutas de escritura, locks, rollback, índices,
volumen y paginación para ese objeto. Sólo entonces se publicaría su
configuración y trigger. Se reutilizan las tres tablas, la función SQL,
formato de eventos y lector por workspace/objeto existentes. No se duplicaría
el motor ni se instalaría una tabla de historial por objeto. Folio y los
otros objetos permanecen fuera de la aceptación inicial.

### Conservación, límites y evidencias

Se compararon multiconjuntos de filas de 65 tablas con el respaldo anterior
a FHT, incluyendo 14 Leads originales, Folios, Lead Capture, Voice,
Messaging, reglas comerciales, metadata y seguridad. Todos los originales
de Leads y Folios y las tablas de los módulos comerciales/servicios
protegidos coincidieron. Sólo se añadieron dos Leads, un Role, una asignación
de Role y un permiso de objeto/campo respectivamente. Las diferencias
físicas de las tres tablas Record Access corresponden a la publicación
canónica autorizada; las reglas anteriores fueron cotejadas por contenido.
Los recibos existentes de Meta, atribución original y Outbox se conservaron.
Los dos Leads y el perfil aislado se conservan para verificaciones del
operador; el perfil tiene una política de lectura limitada al Lead A.

Al cierre, los indicadores de efectos externos estaban todos en cero.
El consumidor webhook se detuvo después de los cinco trabajos autorizados.
Quedó un evento nativo interno `workspaceMember.updated` de nombrar el
perfil, con cero suscripciones webhook y sin consumidores. Se conservó
ese trabajo. Los workers de negocio y cron permanecen detenidos como
al inicio, con Voice outbound deshabilitado en el runtime de prueba.
Redis conserva AOF y los demás servicios/configuraciones existentes.

Las rutas Lead Capture y workflow/automatización conservan la evidencia
de fuente aceptada. Esta aceptación no generó nuevos ingresos de Meta,
trabajos de automatización externos ni envíos de proveedores. Tampoco
se creó ni renombró metadata comercial para el piloto. La admisión
dinámica y el manejo de etiquetas conservan la cobertura de fuente y
la comprobación de catálogo real. No se hizo prueba de carga a escala
de producción. Los índices de historial e integridad de permisos se
comprobaron en el catálogo de DEV-LOCAL-R1.

Evidencia privada local en
`/home/alberto/twenty-inconnect-dev-local-r1/backups/fht-20261221.LlCS9y`,
`fht-change-kind-20261221.l5jgJx` y `fht-pool-20261221.2w2KEK`
bajo el mismo directorio de respaldos. Incluye dumps verificados,
inventarios, logs de runner, comprobaciones de catálogo, resultados
`admin-acceptance.json`, `rollback-result.json`,
`owner-access-acceptance.json`, `extended-acceptance.json`,
`rest-acceptance.json`, `extension-acceptance.json`,
`preservation-result.json` y `final-quiescence.json`.
Logs y JSON de Jest, Codegen y builds en
`.cache/fht-install.JRFU0i`. Las credenciales de prueba permanecen privadas.
