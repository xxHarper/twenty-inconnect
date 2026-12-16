# REQ-MSG-001-A · Evidencia durable de pricing de WhatsApp

## Contrato de Meta verificado el 15 de diciembre de 2026

El cliente de CC-03-META usa el `graphVersion` de la aplicación y admite
`v24.0` y `v25.0`. La referencia vigente de los callbacks de estado es común
para esas versiones. Sus changelogs no publican una retirada de `billable`.
Meta sigue documentando el booleano y anuncia su retirada en una versión
futura. Para interpretar PMP documenta `type` junto con `category`, y usa
`subtype` para el motivo de gratuidad de Service (`free_tier` y `paid_exempt`).
El webhook puede incluir pricing con SENT y con uno de DELIVERED o READ.
La versión configurada de cada aplicación se deriva de su configuración
existente. Esta verificación de fuente no consultó la selección de una cuenta
activa ni verificó físicamente el cuerpo recibido por DEV-LOCAL-R1.
[Webhook de estado](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/messages/status/) · [Graph v24.0](https://developers.facebook.com/documentation/development/graph-api/changelog/version24.0) · [Graph v25.0](https://developers.facebook.com/documentation/development/graph-api/changelog/version25.0)

Meta documenta `PMP` para pricing por mensaje y `CBP` para callbacks enviados
antes del 1 de julio de 2025. En PMP, `regular` indica facturabilidad y
`free_entry_point`, `free_customer_service` y `free_group_customer_service`
indican gratuidad. La categoría describe la tarifa aplicable y es una dimensión
distinta. Las reglas de Utility y Service cambiaron el 1 de octubre de 2026.
El cobro monetario depende de la entrega y de la política vigente de Meta.
`pricing_analytics` agrega volumen y costo por dimensiones como mercado, tipo,
categoría y tramo. El callback carece de datos de tramo y de importe monetario.
[Pricing de Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/) · [Pricing Analytics](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/pricing_analytics/)

## Persistencia, correlación y lectura

- La ruta autenticada de CC-03-META resuelve la aplicación, el WABA y el
  `phone_number_id` contra la conexión del workspace. Conserva únicamente
  `billable`, `pricing_model`, `category`, `type` y `subtype` dentro de
  `WebhookReceipt.normalizedMetadata.pricing`. Distingue una clave ausente,
  `false`, `true`, un valor de formato inválido (`null`), un token futuro
  válido y un objeto inválido (`malformed`). Los cuerpos originales quedan
  fuera de la retención de pricing.
- El evento existente `ProviderStatusEvent` vincula el Receipt autenticado
  con el Message OUTBOUND exacto tras verificar workspace, conexión, WAMID y
  destinatario. El hint firmado permite el vínculo antes de finalizar el intento
  cuando la solicitud ya está marcada y satisface las comprobaciones de Dispatch.
  Message y Conversation conservan el vínculo a la conexión y el canal de
  CC-03. Las referencias y timestamps ya existen. El recibo conserva hora del
  proveedor, recepción y creación. El evento conserva la hora de correlación.
  Se guarda cada observación en el recibo y se reutiliza su relación con
  Message. Una tabla duplicaría esas relaciones sin mejorar la atribución.
- La identidad de recibo conserva la clave anterior para callbacks sin
  pricing. Los callbacks con pricing añaden un SHA-256 de la observación
  canónica. La restricción existente del recibo resuelve duplicados exactos
  por conexión. El `providerEventKey` original, comprobado bajo lock del
  Message, evita repetir el efecto de estado entre variantes. Una variante
  puede guardar evidencia con `appliedToProjection = false`. Un estado tardío
  o de menor progreso sigue las transiciones existentes. El vínculo, la
  transición cuando corresponde, su Outbox y la finalización del Receipt
  comparten transacción. Si todavía falta Message, el Receipt queda disponible
  a los reintentos y a la recuperación de WebhookReceipt existentes. En una
  instalación con cron deshabilitado, después de agotar los reintentos de la
  cola se requiere el recorrido de recuperación autorizado o una retransmisión
  auténtica de esa observación por Meta.
- `InconnectMessagingPricingQueryService` devuelve una lista de observaciones
  y un resumen por Message Meta. `NO_EVIDENCE` distingue la falta de evidencia
  de `FREE`, `BILLABLE`, `UNKNOWN` y `CONTRADICTORY`. PMP necesita tipo y
  categoría conocidos para una clasificación positiva. `billable` ausente
  permite clasificar por esos dos campos. Un booleano inválido, un valor futuro
  o la semántica histórica CBP dejan la clasificación en desconocido. Si las
  observaciones discrepan en campos explícitos se conservan y el resumen
  indica contradicción. La clasificación describe señales del proveedor y no
  calcula un importe. Los nueve recibos históricos siguen sin evidencia.
- La consulta aplica en SQL la autorización de Conversation, incluidos
  workspace, canal y Record Access con metadata viva cuando hay vínculo CRM.
  Cada observación requiere hacer coincidir workspace, conexión y WAMID al
  llegar al recibo. También requiere una autoridad financiera independiente.
  El punto de integración queda denegado por defecto, sin permiso asignado ni
  endpoint GraphQL o REST. La respuesta interna omite identificadores de routing,
  credenciales y cuerpo del mensaje. La captura se limita a los callbacks de
  CC-03-META actualmente admitidos por el adaptador.

## Validación de fuente

Pasaron 121 pruebas unitarias en nueve suites focales de Meta, WebhookReceipt,
procesamiento, Dispatch y autorización. El typecheck acotado, Oxlint con análisis
de tipos y Prettier pasaron para los diez archivos TypeScript afectados. El
typecheck acotado extendió la configuración del servidor e incluyó las
declaraciones de Express, GraphQL Yoga y `Object.hasOwn` de Node 24. Los fixtures
de atomicidad y de autorización usan dobles de repositorio. La evidencia local
queda en `node_modules/.cache/inconnect-req-msg-001-a/`, con el HEAD, hashes,
comandos, recursos, salidas, estado final y JSON de Jest.

## Instalación del 15 de diciembre en DEV-LOCAL-R1

El operador aceptó la fuente. El corte terminó a las **16:13:49 CDMX** con
Nest PID **265559** y el worker PID **265244**, ambos en Node **v24.16.0**
y en el mismo `dist`, basado en `dd87a5e1fe` y los hashes de la fuente
aceptada. Se compilaron los seis módulos listados abajo con el SWC configurado
por Nest en staging y se verificaron los doce artefactos y su alcance antes de
parar procesos. El `dist` anterior se conservó mediante intercambio atómico
en `node_modules/.cache/inconnect-req-msg-001-a/install-GJBBXW/candidate`.
Ese directorio debe conservarse mientras se admita el rollback.

Los dos preflights PostgreSQL `READ ONLY` devolvieron cero llamadas, reservas
de transferencia, recuperaciones de Voice, intentos de despacho pendientes,
mensajes en cola o sin aceptación y eventos Outbox de creación pendientes.
Redis DB 15 estaba sin trabajos ejecutables antes del corte y confirmó el
único consumidor `webhook-queue` después. Nest y Vite respondieron 200 en
`/healthz`. El proxy Meta devolvió el 404 esperado en `/`. Vite, el Named
Tunnel, ambos proxies, PostgreSQL dedicado y Redis conservaron sus PID.

El intento anterior de typecheck general alcanzó los 240 segundos con
presión de memoria y 2.047 de 2.048 MiB de swap ocupados. La edición del
script durante la ejecución interrumpió el cierre de la evidencia, por lo
que falta el código de salida de tsgo. No se observó un diagnóstico del
compilador en stdout o stderr. Sigue inconcluso. Se reutilizó el typecheck
acotado aprobado. El build focal terminó con código 0, sin cambiar los
recursos de WSL ni repetir las suites aprobadas.

## Verificación operacional de pricing real

El operador envió y abrió manualmente el mensaje de prueba de las
**16:15:04 CDMX**. La conexión Meta tenía configurado Graph API **v25.0**.
La consulta `READ ONLY` encontró un Message OUTBOUND en `READ` y tres
WebhookReceipt procesados, correlacionados al mismo Message por workspace,
conexión y WAMID mediante sendos ProviderStatusEvent. Los tres conservaron
`pricing_model = PMP`, `category = service`, `type = free_customer_service`,
`subtype = free_tier` y `billable = false`. La clasificación del Message
fue **FREE**.

El orden físico de procesamiento fue `SENT`, `READ`, `DELIVERED`. El último
receipt conservó pricing con `appliedToProjection = false`. Se verificaron
tres claves distintas y cero claves repetidas en PostgreSQL. Ese intercambio
no acreditó una retransmisión exacta del proveedor. El chequeo offline del
build instalado verificó la clave estable para una repetición exacta y la
compatibilidad del formato previo sin pricing. El PDF histórico y los demás
recibos históricos quedan intactos. Evidencia de instalación y prueba en
`node_modules/.cache/inconnect-req-msg-001-a/install-GJBBXW/`.

## Procedimiento de instalación y rollback

El prerrequisito de catálogo es CC-03 y CC-03-META instalados. Esta instalación
usa solo artefactos de aplicación y conserva el catálogo, la configuración y
el historial persistido.

1. Identificar y registrar la API Nest y el worker activos, el build previo
   y la identidad de los destinos dedicados según la guía de operaciones.
   Preparar una copia de respaldo del build y un build Nest en un directorio
   de staging privado, con Node v24.16.0, las dependencias locales existentes y
   el mismo checkout. Usar `../../node_modules/.bin/nest build --path
   ./tsconfig.build.json` desde `packages/twenty-server` en la copia de staging.
   Comparar hashes de fuente,
   JavaScript y sourcemaps. Para la instalación focal, aplicar sobre una copia
   del `dist` activo únicamente estos módulos del build, en
   `dist/modules/inconnect-messaging/`, con sus sourcemaps:
   - `inconnect-messaging.module.js`
   - `providers/messaging-provider.js`
   - `providers/meta/meta-whatsapp-webhook.js`
   - `providers/meta/meta-whatsapp-pricing.js`
   - `services/inconnect-messaging-webhook-processing.service.js`
   - `services/inconnect-messaging-pricing-query.service.js`
2. En la ventana autorizada, después de confirmar que los procesos dedicados
   pueden detenerse, cerrar la API y el worker por `SIGTERM` a sus PID
   verificados. Promover el directorio preparado con ambos procesos detenidos.
   Conservar activos el Named Tunnel, PostgreSQL, Redis, Vite y los proxies.
   Arrancar los dos procesos desde el mismo build. Para Nest usar
   `node dist/main.js` con el `app.env` privado y los destinos de DEV-LOCAL-R1.
   Para el worker usar `node dist/queue-worker/queue-worker.js` y el bloque
   dedicado de [DB 15](INCONNECT_OPERATIONS_AND_UPGRADES.md#arranque-y-detención-con-redis-db-0-en-cuarentena).
   Conservar `DISABLE_DB_MIGRATIONS=true`, `DISABLE_CRON_JOBS_REGISTRATION=true`,
   `PG_INSTALL_EXTENSIONS=false` y `WORKER_ENABLED_QUEUES=webhook-queue` en
   el worker. Verificar la salud local de Nest y la conexión dedicada del worker.
3. En la aceptación física separada, usar un nuevo intercambio aprobado por el
   operador. Comparar la observación autenticada y su vínculo exacto al Message
   en una consulta PostgreSQL de solo lectura dedicada y previamente autorizada.
   Si Meta omite pricing para ese callback, registrar la ausencia y mantener
   pendiente la prueba de captura positiva. Dejar intacto el PDF histórico.
4. Si se necesita rollback, detener la API y el worker de forma coordinada y
   intercambiar de vuelta los directorios `dist` y `candidate` del registro
   `install-promoted.json`. Verificar por inode y hash antes de arrancar. Conservar todos los recibos y eventos
   durables. Antes de volver a consumir con el build anterior, drenar con el
   build nuevo los recibos de pricing correlacionables y revisar cualquier
   recibo de pricing pendiente o en proceso. Si queda trabajo de pricing
   pendiente, mantener detenido el worker hasta resolver su disposición con
   autorización. El worker anterior carece de la deduplicación por evento base
   para esas nuevas claves. La evidencia ya vinculada permanece en PostgreSQL.

## REQ-MSG-001-B

La implementación en fuente se describe en el
[contrato de contabilidad de Messaging](INCONNECT_MESSAGING_COST_ACCOUNTING.md).

Definir primero el permiso financiero y su alcance. Usar las observaciones
por Message y los vínculos existentes a Conversation, sender, canal, actor y
registro CRM exacto por metadata para cualquier atribución posterior. Incorporar
fuentes versionadas de tarifa, vigencia, mercado, categoría, volumen y moneda
original. Mantener los importes futuros en decimal exacto y con procedencia,
distinguir estimación de conciliación y mantener separados Meta y cargos de
Twilio. Una conciliación de `pricing_analytics` por periodo mantiene su alcance
agregado. Las observaciones de este requisito quedan disponibles como evidencia
para ese trabajo.
