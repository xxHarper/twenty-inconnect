# REQ-LC-001 — Lead Capture / Meta Lead Ads

Alcance de fuente autorizado para DEV-LOCAL-R1. La instalación del Fast,
el aprovisionamiento de autoridad, el arranque de procesos, la exposición
del webhook, la activación y el tráfico de Meta requieren sus autorizaciones
operativas. Las configuraciones y credenciales pertenecen a Lead Capture.

## Configuración y resultados

En **Settings → Lead Capture**, un administrador con `SECURITY` conecta la
cuenta de Facebook y registra las páginas devueltas por Meta. Cada página se
suscribe explícitamente a `leadgen`. El servidor mantiene una sola adscripción
de cada página a un workspace de esta instancia. Los tokens quedan cifrados en
PostgreSQL y se usan únicamente desde el servidor. Reconectar una cuenta y
volver a guardar una página sustituye su credencial. Si se perdió el acceso,
se verifica la suscripción antes de reanudar el procesamiento.

La conexión OAuth abre una ventana separada y mantiene la configuración
del CRM disponible. El retorno se completa automáticamente con el contexto
autenticado y el state cifrado vigente. Se correlaciona la operación por
state en el canal del mismo origen. Entre ventanas sólo se transmite el
resultado y el ID de cuenta, y la ventana se cierra al confirmar la
conexión. Si el navegador bloquea ventanas emergentes, se puede continuar
en la misma pestaña. La cancelación y el vencimiento permiten un nuevo
intento. Cualquier relay HTTPS del entorno debe conservar la URI exacta
aprobada, el state y el código de OAuth, y devolver los errores de Meta
como un motivo general sin exponer su descripción ni registrar queries.

Al consultar páginas, el servidor comprueba los permisos efectivos de
Graph e informa si falta alguno. Si `/me/accounts` devuelve cero páginas,
consulta `debug_token` de la misma app y cruza los destinos de los permisos
granulares de Page. Sólo consulta las páginas coincidentes y comprueba que
Graph devuelva el ID y la credencial de cada una. Si no hay páginas
autorizadas, Settings indica cómo modificar los activos del consentimiento.
La reconexión vuelve a solicitar los permisos. La página se registra
explícitamente desde Settings, con la credencial de la selección actual.

Cada formulario apunta al mismo objeto Lead y a los campos vivos aprobados
para su workspace. Se eligen la pregunta telefónica, la unidad, el Owner fijo
o Commercial Team, y los mapeos restantes. Owner fijo permite recibir todos
los Leads nuevos bajo un propietario autorizado y distribuirlos después con
Lead Distributor; Round Robin directo sigue disponible por formulario.

Cada mapeo elige una única fuente: respuesta del formulario con predeterminado
opcional, valor fijo, o metadata de Meta congelada en el recibo. Se admiten
Campaign ID/Name, Ad Set ID/Name, Ad ID/Name, Form ID/Name, Page ID/Name,
Lead ID, Created Time, Platform e Is Organic. Los IDs se conservan como texto
para preservar todos sus dígitos, Created Time admite texto o fecha-hora e
Is Organic un booleano. Si la metadata no está disponible, se omite el campo.
Los nombres, IDs y demás valores de publicidad ausentes no se inventan.
La vista previa muestra todas las preguntas del formulario, permite muestras
de metadata y aplica el mismo mapeador sin persistir datos.

Los destinos se resuelven desde la metadata activa y editable, cruzada
con los permisos estándar del principal técnico y del administrador.
La revisión autorizada define los campos concretos de cada alta; un campo
nuevo compatible exige añadir explícitamente un mapeo. Un permiso denegado
por el Role técnico o por el administrador excluye el campo. Se excluyen
los campos de identidad, Owner, unidad, sistema y proceso reservados.
Los bindings anteriores con `mappedFieldIds` se siguen leyendo; la selección
de destinos usa la metadata y permisos vivos, sin modificar el binding por
cada campo. Las revisiones antiguas siguen siendo válidas mientras sus campos
y permisos continúen disponibles.
La validación definitiva se ejecuta al crear mediante Common Create y las
reglas publicadas de CI-01 y Commercial Process. Etapa, Fase y los campos de
descarte definidos por CP-04 se reservan al proceso comercial. Se admiten
texto, nombre completo, correo primario, número, booleano, fecha y selección.
Una respuesta múltiple sólo se escribe en un campo de selección múltiple.

Un `leadgen_id` nuevo para un teléfono existente y la misma unidad registra
`REENTRY` en la bitácora, con una referencia al Lead. Equivale a dejar evidencia
de una nueva solicitud. El propietario, Etapa, Fase, Fecha IU, datos, historial
y contadores de CRM se conservan. CP-04 y Common Update siguen rigiendo
cualquier transición comercial que se autorice en el futuro. Una unidad
distinta o ausente, una identidad ambigua o eliminada y un mapeo inválido
quedan en revisión. La configuración admite la distinción normal/Edenred
mediante la opción o el valor del campo de unidad aprobado. El índice vigente
de identidad sigue aplicándose sobre todo el objeto cualquiera que sea la
unidad.

El historial filtra por página, formulario, estado y fechas. Muestra el ID de
Meta, origen, revisión, intentos, duplicados y motivos sin publicar respuestas
del formulario ni teléfonos. El botón para abrir el Lead solicita el acceso
actual de Twenty y Record Access al registro exacto. El reintento normal
conserva la revisión del recibo. Aplicar la revisión vigente requiere marcar
esa opción y deja un evento de auditoría. Los estados finalizados se conservan.

Cada recibo fija página y formulario con sus nombres al ingresar, conserva las
referencias suministradas por el webhook y fija la primera observación válida
de Graph con campaña, conjunto de anuncios y anuncio, sus identificadores y
nombres, plataforma y procedencia orgánica cuando Meta los entrega. El primer
snapshot se conserva frente a reenvíos y reintentos. Un `leadgen_id` distinto
mantiene su propia procedencia aunque coincidan Lead y valores. Si Meta omite
los atributos o restringe su consulta, el historial muestra su disponibilidad
sin deducir valores a partir del Lead. IDs incompatibles requieren revisión.
[Campos oficiales de Lead en Meta](https://github.com/meta/facebook-python-business-sdk/blob/main/facebook_business/adobjects/lead.py)

## Persistencia y recuperación

El webhook verifica el desafío y HMAC de los bytes originales. El identificador
de Meta se conserva como cadena aunque llegue como entero JSON. El endpoint
responde 200 tras el commit de PostgreSQL. La clave `(workspaceId, leadgenId)`
se comparte entre el webhook, conciliación y carga histórica. Los recibos
ingresan con la revisión vigente al momento de su admisión. El worker toma
leases con vencimiento y locks con `SKIP LOCKED`. Graph se consulta fuera de
la transacción de escritura. El worker revalida lease, formulario, credencial,
autoridad, metadata e índice en una transacción fresca antes de aplicar el
resultado. El lock de teléfono usa la misma clave canónica de workspace,
objeto y teléfono que F13. Un conflicto `23505` permite una sola re-resolución
después de rollback. El alta o reingreso, el recibo, la auditoría, el Outbox y
el cursor comercial comparten commit. Para las altas Common Create genera los
eventos estándar del CRM. El historial usa el Outbox como evidencia de
resultado confirmado y el consumidor BullMQ programado toma trabajo de la
tabla de recibos. Redis transporta el disparo periódico en la cola dedicada
`inconnect-lead-capture-queue`.

La conciliación recorre Graph por formulario con límites de tiempo, páginas
y un solapamiento de diez minutos. El cursor durable avanza al completar el
intervalo. La recuperación de Graph sólo abarca los registros todavía
disponibles para esa página y el acceso otorgado. El historial muestra hasta
qué punto llegó el escaneo. Las caídas del worker y los errores transitorios
permiten reintentos con espera progresiva. Ante falta de Owner elegible el
recibo espera y vuelve a evaluarse. Una pausa detiene las nuevas admisiones y
la ejecución. Al reactivar, se retoma el trabajo ya admitido y se inicia una
nueva ventana de captación desde esa reactivación.

La carga histórica comparte el recibo idempotente y congela la revisión del
formulario al solicitarla. Se limita a un intervalo explícito de hasta 90 días
por solicitud y a lo que Graph realmente devuelva. Exige activar el gate
independiente y confirmar el intervalo con una sesión autorizada. Desde
Settings se puede consultar el avance. Los recibos de una importación se
procesan mientras su gate siga activo.

## Instalación y prueba autorizadas en DEV-LOCAL-R1

1. Confirmar el destino, backup, rollback de artefactos y compatibilidad del
   runner oficial. Mantener `INCONNECT_LEAD_CAPTURE_ENABLED` y
   `INCONNECT_LEAD_CAPTURE_WORKER_ENABLED` en `false` durante el corte.
   Aplicar sólo con autorización el Fast `1797526800000`, versión `2.32.0`,
   usando el procedimiento vigente de DEV-LOCAL-R1. El `down` se detiene al
   detectar conexiones o auditoría. Con datos, el rollback operativo consiste
   en desactivar esta integración y restaurar código, conservando sus tablas.
   [Operaciones y gates](INCONNECT_OPERATIONS_AND_UPGRADES.md#dev-local-r1--operación-del-crm-real)
   · [Upgrade Commands](UPGRADE_COMMANDS.md)
2. Acreditar metadata activa de Lead, el campo PHONES primario y su índice
   único físico no parcial, el campo Owner vigente, y el campo de unidad.
   Aprovisionar por separado un miembro técnico activo sin login externo,
   correo del dominio reservado `lead-capture.invalid`, sin contraseña,
   verificación de correo ni permiso de impersonación. Asignarle en exclusiva
   un Role dedicado sin asignación a agentes ni claves API, con escritura
   acotada a Lead y a los campos aprobados,
   incluidos Owner, teléfono primario, unidad y posición requerida por el
   ORM. Usar política INCONNECT de Owner obligatorio, transferencia denegada,
   `ownRecords` y una política CREATE que admita el Owner explícito elegido.
   La autoridad técnica carece de permiso estándar de lectura de Lead. Guardar
   en `INCONNECT_LEAD_CAPTURE_WORKSPACES` un arreglo JSON con un elemento por
   workspace que tenga `workspaceId`, `objectId`, `phoneFieldId`, `ownerFieldId`,
   `unitFieldId`, `automationUserWorkspaceId`, `automationRoleId` y el arreglo
   `mappedFieldIds` (compatibilidad del binding inicial). El binding de
   despliegue no otorga permisos por sí mismo. Cada revisión autoriza su
   selección de campos entre los destinos compatibles permitidos por el Role
   técnico y el administrador.
   La activación falla ante metadata, índice o autoridad inadecuados.
3. Configurar, tras autorización de uso de Meta, la app dedicada con
   `INCONNECT_LEAD_CAPTURE_META_APP_ID`, `INCONNECT_LEAD_CAPTURE_META_APP_SECRET`,
   `INCONNECT_LEAD_CAPTURE_META_GRAPH_VERSION`, `INCONNECT_LEAD_CAPTURE_META_VERIFY_TOKEN`
   y `INCONNECT_LEAD_CAPTURE_META_REDIRECT_URI`. El URI HTTPS de retorno es
   `/settings/integrations/lead-capture` en el host autorizado. El callback
   HTTPS de Page Webhooks es `/webhooks/inconnect-lead-capture/meta`. Usar la
   clave hexadecimal de 32 bytes `INCONNECT_LEAD_CAPTURE_CREDENTIAL_KEY` desde
   la custodia de secretos. API y worker necesitan la misma clave, app y
   binding. Acreditar acceso de la app, permisos oficiales de Page/Lead Ads
   y configuración de Leads Access cuando aplique. Mantener
   `INCONNECT_LEAD_CAPTURE_HISTORICAL_ENABLED=false` salvo autorización expresa.
4. Publicar los builds compatibles de Twenty Shared, API, frontend y worker que consume
   `inconnect-lead-capture-queue`. Registrar `cron:inconnect-lead-capture` con el entrypoint
   operativo habitual sólo tras autorizar ese registro. Habilitar primero API
   y verificar el desafío sin suscribir páginas ajenas. Habilitar el worker
   cuando estén comprobados el esquema, la autoridad y el registro periódico.
5. En Settings completar la conexión de una cuenta autorizada, registrar su
   página de prueba, suscribir y elegir un formulario de prueba. Seleccionar
   unidad, Owner o equipo y mapeo, verificar la vista previa y activar. Generar
   un envío con la herramienta oficial de Meta. Confirmar un único recibo y
   Lead, la unidad y el Owner correctos, acceso a la ficha para el perfil
   autorizado, y reenvío sobre la misma clave. Corroborar la segunda unidad con
   la regla conservadora, la denegación a un perfil sin acceso y la recuperación
   con datos permitidos. [Webhooks de Meta](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/webhooks-for-leadgen/)
   · [Recuperación de leads](https://developers.facebook.com/documentation/ads-commerce/marketing-api/guides/lead-ads/retrieving)
   · [Pruebas de Meta](https://developers.facebook.com/documentation/ads-commerce/marketing-api/guides/lead-ads/testing-troubleshooting)

La prueba sintética acredita comportamiento de fuente y SQL emitido con
dependencias simuladas. La aceptación física requiere un ensayo autorizado
que confirme el Fast, transacciones con dos conexiones, separación de
workspaces, ausencia de efectos parciales, permisos y el recorrido real de
Settings. El versionado corresponde al operador.


## Verificación del mapeo publicitario · 18 de diciembre de 2026

Corrección publicada en DEV-LOCAL-R1 sobre los artefactos acreditados de
OAuth. Se conservaron el Fast instalado, la unicidad física, el principal
técnico, Voice, Messaging, Redis, los demás consumidores y los proxies.
La revisión 5 del formulario exclusivo **Twenty Lead Capture DEV - Prueba 1**
de **Inconnect Soluciones** sigue activa, con Owner fijo y unidad Normal.
El usuario autorizó probar campos personalizados mediante el modelo de
datos de Twenty. Se crearon Giro de Lead Capture (TEXT) y Fecha de envío Meta
(DATE_TIME), ambos disponibles en Lead Capture sin modificar el binding.
El editor permitió agregar mapeos, guardar revisiones y seleccionar las
tres fuentes. La vista previa acreditó la pregunta ¿Cuál es tu giro?, la
fuente fija Meta y el tiempo de envío sintético normalizado a UTC.
Siete pruebas focalizadas pasaron (cuatro de atribución y tres de frontend);
diagnósticos TypeScript focalizados: cero.

El primer lead real de prueba `1480441646875404` fue creado por conciliación
a las 20:43 UTC, con teléfono MX, Owner fijo, unidad Normal y fuente Meta.
Su recibo conserva página y formulario, fecha original de envío e
identificador individual. Graph confirmó el carácter orgánico y no devolvió
IDs ni nombres de campaña, ad set ni anuncio. El alta de esa revisión
escribió nombre, correo, teléfono, unidad, Owner y fuente según la configuración.

El panel de la app independiente confirmó la prueba del webhook oficial
`leadgen` v27.0 a las 15:31 CDMX. La muestra de Meta incluía una página y
formulario ficticios; PostgreSQL confirmó cero recibos para ese identificador.
Un replay HTTPS controlado, firmado con la clave custodiada de la app
y usando exclusivamente el ID de la primera prueba, fue aceptado con HTTP
200. El contador de duplicados pasó de 0 a 1. Se conservaron el recibo,
la atribución, el Lead, un único intento de procesamiento y un único Outbox.
La entrega oficial de una solicitud de Lead real mediante webhook queda
condicionada a la disponibilidad que Meta otorga a la app. El panel informa
que una app sin publicar recibe únicamente los webhooks de prueba del panel.
Salesforce Lead Capture conserva la suscripción observada previamente.

El operador autorizó expresamente la escritura de 12 campos publicitarios
TEXT preexistentes: IDs y nombres de campaña, conjunto de anuncios, anuncio,
formulario y página, Meta Id y Plataforma. La gestión ordinaria de
FieldPermissionService rechazó el Role técnico por no ser editable. Se
aplicó el mecanismo de aprovisionamiento dedicado ya acreditado mediante una
transacción acotada y se actualizaron las cachés estándar de permisos de
campo. Se conservaron el Role protegido, la ausencia de READ del objeto,
la asignación al principal exclusivo, los permisos de objeto, las demás
restricciones de campo y las políticas de Record Access. Settings guardó la
revisión 5 con 17 mapeos y el mismo Owner fijo.

El operador autorizó retirar únicamente los tests desechables de Meta del
formulario exclusivo, dado que Meta admite uno a la vez. Antes de retirar
`1480441646875404` y `1559479042896180`, se verificó cada ID en la lista
de tests del formulario, su nombre, teléfono, correo sintéticos y su recibo
CRM creado. Las dos eliminaciones afectaron solamente los tests del proveedor;
los Leads, recibos y evidencias de Twenty se conservaron.

La prueba `1559479042896180` ingresó a través de HTTPS con un aviso
`leadgen` firmado y controlado por el equipo de pruebas, cuya admisión
devolvió HTTP 200 a las 21:53 UTC. El worker leyó las respuestas reales de
Meta y creó el Lead a las 21:54 UTC. Se verificaron 17 mapeos configurados,
la escritura de giro, fecha de envío (21:52:37 UTC), Meta Id, Page Id/Name,
Form Id/Name, teléfono, nombre, correo, fuente Meta, Owner fijo y unidad
Normal. Las propiedades no disponibles de campaña, ad set, anuncio y
plataforma permanecieron nulas. Graph confirmó que el test era orgánico.
El aviso HTTPS controlado acredita la admisión y creación por webhook;
la entrega nativa de Meta de un Lead sigue condicionada por el estado de
publicación de la app.

El nuevo ID `2586147438538272` se generó con el mismo teléfono y valores de
nombre, correo y giro distintos. El ciclo ordinario de conciliación lo
admitió a las 21:58:01 UTC y registró `REENTRY` a las 21:58:02 UTC. El
cotejo de PostgreSQL de solo lectura finalizó a las 21:58:18 UTC.

| Evidencia | Alta con mapeo completo | Reingreso |
| --- | --- | --- |
| Identificador Meta | `1559479042896180` | `2586147438538272` |
| Recibo | `0aa6ea47-1166-4f5e-8e94-1dae29e8387d` | `d0047171-5d16-4560-8011-e2dd7ed4766b` |
| Origen de admisión | WEBHOOK (aviso firmado controlado) | RECOVERY (conciliación ordinaria) |
| Fecha de envío UTC | 2026-12-18 21:52:37 | 2026-12-18 21:54:46 |
| Resultado | CREATED | REENTRY |
| Intentos | 1 | 1 |
| Outbox | CREATED | REENTRY |

Ambos recibos se vincularon al mismo Lead sintético
`a1422b4c-bf71-405d-95de-86409e1483c3`. La identidad telefónica canónica
conservó un único registro. La comparación del Lead antes y después del
reingreso confirmó igualdad de su snapshot verificado, incluido nombre,
correo, giro, Owner, unidad, etapa, fase, tipo, Fecha IU, fecha de entrada,
contador de reingresos, última modificación y la atribución publicitaria
del alta, incluido el Meta Id inicial. Se conservaron dos recibos y
dos resultados Outbox independientes, con los respectivos identificadores
y tiempos de envío. Graph confirmó el carácter orgánico de ambos ingresos.
El contador y los campos comerciales conservan las reglas de reingreso
aprobadas, sin transiciones ni escrituras adicionales.

### Cierre operacional y gates previos a producción

El operador aceptó los resultados operacionales de REQ-LC-001. El Fast
1797526800000, la unicidad física, la protección transaccional, la instancia
local, el worker dedicado, OAuth, Settings, los permisos específicos,
los mapeos, el alta y el reingreso quedan acreditados en DEV-LOCAL-R1.
La revisión 5 continúa activa para el único formulario de prueba
autorizado. La entrega oficial de una muestra de Meta y la admisión
controlada firmada acreditaron el webhook, y la conciliación ordinaria
acreditó recuperación y reingreso legítimo. La integración existente de
Salesforce Lead Capture y los servicios locales se preservaron. El
versionado en Git corresponde al operador.

Antes de producción quedan pendientes la revisión de la app y los accesos
necesarios por Meta, su publicación autorizada y la acreditación de un
evento `leadgen` nativo emitido por Meta para un Lead real del formulario
autorizado, con reconciliación e idempotencia. La app permanece sin
publicar; el panel informó que en ese estado solo entrega webhooks de
prueba generados desde el propio panel. Las muestras oficiales,
el aviso HTTPS controlado y la recuperación Graph tienen evidencia
independiente; la entrega nativa real sigue pendiente. Las pruebas
orgánicas tampoco acreditan atribución de un anuncio pagado.
La revisión, publicación, uso productivo y carga histórica requieren
autorizaciones independientes.

La evidencia privada de la revisión, permisos, eliminaciones de tests,
alta, reingreso y replay se conserva en
`.cache/req-lc-001-install/final-mapping-20261218/`, incluidos
`authorized-ad-fields.json`, `first-before-reentry.json`,
`reentry-verification.json`, `final-acceptance-result.json`,
`signed-replay-result.json` y `final-continuity.json`.
No se incorpora a Git. REQ-FHT-001 y REQ-LD-001 quedan en backlog, sin
implantar esos requisitos en este cierre.
