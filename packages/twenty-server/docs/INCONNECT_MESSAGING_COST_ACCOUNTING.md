# REQ-MSG-001-B · Contabilidad de costos de Messaging

## Contratos de proveedor revisados el 15 de diciembre de 2026

- Meta Cloud API de INCONNECT admite Graph **v24.0/v25.0**; la prueba de 001-A
  usó **v25.0**. Meta describe cobro por mensaje entregado, con categoría y
  mercado del destinatario. Los callbacks de pricing carecen de tramo. La
  referencia pública de Pricing Analytics consultada muestra v27.0 y permite
  datos agregados por intervalo y dimensiones como país, teléfono, categoría,
  tipo y tramo. El contrato interno de importación conserva esas dimensiones
  y requiere importes decimales en texto. La compatibilidad física de Analytics
  para una versión o cuenta queda para su propia verificación autorizada.
  [Pricing de Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/) · [Pricing Analytics](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/pricing_analytics/)
- Twilio WhatsApp separa conceptualmente el cargo propio por manejo del importe
  de Meta que traslada al cliente. En Messages REST **2010-04-01**, `price` es
  texto, puede llegar después del envío o recepción y se expresa en la moneda
  ISO de `price_unit`. Los ejemplos del recurso muestran débitos negativos. La
  especificación del recurso carece de un desglose fiable de esos dos conceptos
  para WhatsApp. El adaptador offline conserva el signo original, interpreta un
  débito negativo como costo positivo y deja un signo positivo sin interpretación
  contable hasta recibir una fuente que lo explique. Un precio ausente queda
  pendiente. Un importe disponible se registra como observado y combinado sin
  cobertura certificada. Una línea de factura acreditada puede declarar cobertura
  total, componentes exactos o ajustes con signo.
  [Tarifas WhatsApp de Twilio](https://www.twilio.com/en-us/whatsapp/pricing) · [Messages resource](https://www.twilio.com/docs/messaging/api/message-resource)

## Catálogo, estimaciones y evidencia

PostgreSQL conserva tres tablas `core` con columnas tipadas, checks, claves
compuestas y restricciones de borrado referencial. Se usan INSERT y SELECT SQL
focales para conservar exactitud, autorizaciones correlacionadas y semántica de
revisión. Las observaciones de 001-A siguen en WebhookReceipt. Las tablas
financieras son operacionales y quedan fuera de la sincronización de metadata CRM.

| Tabla | Autoridad durable |
| --- | --- |
| `inconnectMessagingCostRate` | Versión de tarifa por workspace, conexión, componente y alcance exacto. El alcance incluye canal WhatsApp por conexión, mercado, categoría, modelo, tipo, tramo, contrato, dirección y moneda. Cada tarifa registra importe decimal, intervalo `[desde, hasta)`, fuente, actor y posible versión reemplazada. El publicador y el trigger serializan por conexión y rechazan traslapes entre vigencias activas del mismo alcance, sin extensiones adicionales. |
| `inconnectMessagingCostEstimate` | Revisión por Message y componente. Conserva clasificación, importe o causa de ausencia, revisión anterior, referencia compuesta a la tarifa e insumos. El mismo conjunto de entradas es idempotente bajo el lock del Message. Revisar un Message con nueva evidencia o tarifa conserva el cálculo anterior. |
| `inconnectMessagingFinancialEvidence` | Evidencia de calificación, observación, conciliación individual o agregado. Identidad del proveedor y línea documental, huella, autor, fecha, moneda, signo y corrección explícita cuando corresponde. Una identidad de origen repetida devuelve el mismo registro si su contenido coincide. Una corrección deja disponible el registro original para auditoría. |

Los importes se validan en texto y se guardan como `numeric` con máximo de
20 dígitos enteros y 12 fraccionarios. PostgreSQL suma por moneda y devuelve
texto. Las diferencias fuera de SQL usan unidades `bigint`. Los instantes
efectivos canónicos se comparan en UTC con seis decimales y las lecturas
devuelven texto para preservar la precisión registrada.

La estimación de Meta directo utiliza únicamente receipts de 001-A procesados,
ligados al evento y al Message exactos. Puede usar la fecha de un DELIVERED
con evidencia de pricing, o una fecha acreditada
en una calificación de alcance exacto. READ por sí solo no establece la fecha de
facturación. Para estimar un cargo faltan datos si el mercado, moneda, tramo o
contrato son ambiguos. El sistema requiere una calificación del alcance exacto
con fuente acreditada. Un ámbito `GLOBAL` es un valor contractual explícito.
El motor conserva `FREE` con cero exclusivamente en el componente cuya gratuidad
se acreditó, con moneda nula si se desconoce. Distingue `BILLABLE_UNRATED`,
`INSUFFICIENT`, `CONTRADICTORY` y `ESTIMATED`. Una tarifa activa nueva no
reescribe cálculos históricos. Su aplicación requiere una revisión expresa.

Los fixtures sin valor comercial incluyen una tarifa Utility de
`0.123456789012 USD` en el tramo `FIXTURE`. Devuelve exactamente ese decimal
para el ámbito y la vigencia acreditados. Un mercado distinto conserva
`BILLABLE_UNRATED`. Otro fixture compara `0.100000000002 USD` de evidencia
agregada contra `0.1 USD` estimado y produce una diferencia de
`0.000000000002 USD` en el mismo periodo y dimensiones.

| Componente | Transporte | Origen | Factura |
| --- | --- | --- | --- |
| `META_DIRECT` | Meta | Meta | Meta |
| `META_PASSTHROUGH` | Twilio | Meta | Twilio |
| `TWILIO_HANDLING` | Twilio | Twilio | Twilio |
| `TWILIO_COMBINED` | Twilio | Importe sin desglose acreditado | Twilio |

La evidencia combinada y la desglosada pueden coexistir para auditoría. La
proyección monetaria usa la representación combinada de Twilio una sola vez
cuando existe. Una observación combinada sin certificación conserva cobertura
incompleta; si la suma de los componentes completos y comparables difiere de un
total de igual moneda certificado, el sistema marca un conflicto. Los agregados
de proveedor requieren periodo, dimensiones, moneda, origen y cuenta acreditada;
su `messageId` queda nulo. Un SID de Message y una línea de factura acreditada
pueden sustentar conciliación individual. La comparación de agregados requiere
una población completa, mismo volumen, cuenta, periodo, granularidad, moneda y
dimensiones; cualquier diferencia conserva ese nivel de agregación.

## Autoridad y contrato interno para 001-C

- `VIEW_INCONNECT_MESSAGING_COSTS` es un permiso de herramienta y
  `MANAGE_INCONNECT_MESSAGING_PRICING` un permiso de Settings. Ambos requieren
  concesión explícita. Los comodines `canAccessAllTools` y
  `canUpdateAllSettings`, el contexto de API key o aplicación, y un contexto
  de sistema con bypass carecen de autoridad financiera en este dominio.
  Puede gestionarse un catálogo de workspace con Manage. Registrar evidencia
  para un Message o recalcularlo exige además View, Messaging y ámbito vigente
  de Conversation, canal y Record Access. Leer costos exige View y ese mismo
  ámbito de conversación. Ni Messaging ni Send implica View.
- `MessagingAccountingCatalogService` publica tarifas y registra evidencia
  individual o agregada de fuentes acreditadas. El adaptador `normalizeTwilioMessagingPrice`
  recibe un recurso ya obtenido por un importador autorizado y valida versión e
  identidad. `MessagingCostEstimationService.refreshEstimates` recalcula bajo
  lock y reautoriza cada INSERT en SQL. Ningún servicio se conecta a proveedores.
- `MessagingCostQueryService.findForMessage` lee el estado actual por componente,
  fuente monetaria, diferencia comparable y conflictos. `summarize` aplica en SQL
  las condiciones de autorización antes de contar o sumar. Admite filtros por
  Message, Conversation, canal, remitente, transporte, intervalo de creación del
  Message y vínculo CRM por ObjectMetadata y registro. Expone cobertura, ausencia,
  gratuidad, facturabilidad Meta, conflictos, falta de tarifa, y subtotales
  estimados y observados por moneda y componente. Los resultados distinguen
  observados de conciliados. Si una estimación queda desactualizada por nuevas
  entradas, deja de contribuir al total hasta su revisión. Los agregados amplios
  de proveedor quedan fuera de esta lectura humana porque pueden incluir registros
  fuera de su alcance. 001-B entregó estos servicios internos. 001-C agrega
  las operaciones y superficies descritas abajo.

## Instalación y rollback preparados

El primer ensayo acreditó el esquema y detectó que el refresh de caché por sí
solo no publicaba definiciones para workspaces existentes. R1 creó mediante
el runner de metadata OSS únicamente las definiciones faltantes. El reensayo
limpio completó el Fast, el refresh Voice y el Workspace Command. Verificó las
dos definiciones en el workspace restaurado y en el sintético, cero
asignaciones financieras, caché coherente y reejecución idempotente. Las
pruebas focales R1, typecheck acotado, lint, formato y compilación pasaron.
El respaldo, el tracking y la evidencia del ensayo inicial se conservaron.
[Resultado físico R1](INCONNECT_MESSAGING_ACCOUNTING_TRIAL.md#reensayo-físico-r1-del-15-de-diciembre-de-2026)

**Estado de instalación.** 001-B + R1 está activo en DEV-LOCAL-R1 desde el 15
de diciembre. Completaron los tres comandos autorizados. El principal runtime
recibió `SELECT` e `INSERT` sobre las tres tablas financieras, con cero
asignaciones de permisos funcionales. Se preservaron los receipts de 001-A.
[Instalación y evidencia de recuperación](INCONNECT_MESSAGING_ACCOUNTING_TRIAL.md#instalación-operacional-del-15-de-diciembre-de-2026)

`MessagingCostEstimationService.refreshEstimates` es el punto interno bajo
demanda. Exige autoridad de lectura financiera y de gestión de tarifas, más
el ámbito vigente del Message antes de persistir. El build operativo de 001-B
lo registra y exporta como servicio interno. Recibir o procesar un callback
no crea una estimación. Con las tres observaciones conservadas del
mensaje Meta de las 16:15:04, el cálculo puro de la build activa devolvió
`META_DIRECT`, `FREE` e importe `0` en memoria. La verificación consultó
PostgreSQL en solo lectura y mantuvo cero estimaciones y conciliaciones
persistidas para el mensaje.

**Validación de fuente**: 31 pruebas en cuatro suites focales, typecheck acotado,
Oxlint con tipos y Prettier. Se compilaron 21 módulos Nest con sourcemaps y las
dos constantes compartidas en staging. Las pruebas del SQL usan dobles de
repositorio y QueryRunner. El typecheck general conserva su estado inconcluso
anterior. Evidencia en `node_modules/.cache/inconnect-req-msg-001-b/`.

1. Autorizar el ensayo dedicado, revisar el inventario y el orden efectivo del
   checkout, verificar un respaldo restaurable y preparar el build de
   `twenty-shared` con las dos definiciones nuevas antes del build Nest y CLI.
   Confirmar los Fast anteriores de CC-03, CC-03-META y las condiciones de
   upgrade documentadas. El ejecutor exacto operativo permanece bloqueado.
2. Cotejar el tracking y la secuencia oficial desde cada baseline. Un `upgrade`
   directo puede reanudar después del Fast nuevo. La vía focal con el baseline
   habitual requiere primero `run-instance-commands` y después `upgrade`, que
   repite el comando Voice antes de publicar las definiciones financieras.
   Acreditar primero el ensayo en la copia. Para una instalación en
   DEV-LOCAL-R1, aprobar específicamente los pasos que resulten pendientes en
   su propio inventario antes de invocar cualquiera de los runners.
   [Vía focal y gate del ensayo](INCONNECT_MESSAGING_ACCOUNTING_TRIAL.md) · [Guía de upgrades](INCONNECT_OPERATIONS_AND_UPGRADES.md#registro-de-comandos-cadena-base-y-extensión-c2)
3. Revisar los permisos mínimos del principal de runtime de DEV-LOCAL-R1 en
   intervención separada. Se requieren `SELECT, INSERT` en las tres tablas y el
   privilegio para generar la identidad de revisión si el principal lo necesita,
   además de los accesos existentes sobre Message y ProviderConnection para los
   locks. Restringir `UPDATE`, `DELETE` y `TRUNCATE` financieros. El Fast no
   concede grants ni asigna flags a roles. Verificar FK, checks, trigger,
   tracking, permisos publicados sin asignaciones y ausencia de datos sembrados
   antes del cambio coordinado de build. Instalar, cargar catálogos, constituir
   el alcance de tarifas reales y conceder permisos son decisiones separadas.
4. Para revertir código, restaurar el build anterior conservando las tres
   tablas, el tracking y los receipts. El build de 001-A puede seguir capturando
   receipts con el esquema aditivo. Deben retirarse o suspenderse las asignaciones
   financieras si se necesita exponer Settings de un build que desconoce esos
   flags. El `down` transaccional del Fast bloquea las tablas y se detiene si
   existe cualquier tarifa, estimación o evidencia. Revertir tablas vacías o
   retirar asignaciones requiere autorización propia. Las claves referenciales
   preservan Message y conexión mientras sostengan evidencia financiera. Una
   política de retención o borrado financiero necesita un contrato separado.

## REQ-MSG-001-C · experiencia financiera en fuente

El resolver de metadata expone `inconnectMessagingMessageCost`,
`inconnectMessagingConversationMessageCosts` (hasta 50 mensajes),
`inconnectMessagingConversationCosts` e `inconnectMessagingCostDashboard`.
Las consultas requieren View, Messaging y ámbito vigente de canal y CRM.
SQL aplica el ámbito autorizado antes de obtener evidencia, contar o sumar.
GraphQL expone campos explícitos y decimales como texto. Los receipts y los
identificadores de proveedor quedan fuera de la API financiera pública.
El detalle usa el clasificador Meta de 001-A cuando hay evidencia nueva y
falta una estimación vigente. La clasificación y el importe tienen estados
independientes.

`refreshInconnectMessagingMessageCosts` llama a `refreshEstimates`.
`refreshInconnectMessagingConversationCosts` procesa hasta 20 mensajes por
petición con cursor UUID. Las dos mutaciones requieren View, Manage y el
ámbito del registro que revalida el motor. Una página con errores conserva
el cursor y permite reintentar. Las revisiones ya persistidas son idempotentes.
El Inbox carga datos financieros al abrir el panel de costos. Estimar requiere
una acción explícita. La automatización queda pendiente de una autoridad
técnica financiera durable y acotada. El Outbox de entrega conserva su
autoridad actual.

En Settings, **Messaging pricing** consulta el catálogo y el historial en
páginas de 25 y publica versiones mediante `publishInconnectMessagingTariff`.
Manage habilita el catálogo del workspace. Una revisión conserva el ámbito
y la vigencia de la versión anterior. El servicio de 001-B verifica vigencia,
unidad decimal, moneda, fuente, trazabilidad y colisiones. Una tarifa nueva
deja intactas las estimaciones previas hasta su actualización. Roles muestra
las dos concesiones explícitas aun bajo un comodín de Actions o Settings.

**Messaging costs** filtra por periodo de creación, proveedor de transporte,
canal, remitente, categoría y par ObjectMetadata/registro CRM. El intervalo es
semiabierto y se limita a 93 días. La agrupación diaria usa una zona IANA
seleccionada. La página propone la zona del navegador, ya que el Workspace
actual carece de una zona contable canónica. Las listas muestran hasta 100
canales y remitentes autorizados del ámbito del reporte. Las cifras de
gratuidad, facturabilidad y contradicción cuentan un mensaje una vez. Usan
la clasificación vigente y, cuando falta un cálculo, aplican el clasificador
de 001-A a grupos de observaciones Meta deduplicadas. Los casos con evidencia
insuficiente se cuentan aparte. Los importes
se agrupan por moneda y componente. El cero acreditado que carece de moneda
cuenta para cobertura sin asignarse a una moneda arbitraria. El reporte
separa los importes observados y conciliados individuales acreditados. La
evidencia agregada de proveedor permanece en el registro de 001-B.

### Cobertura acreditada el 16 de diciembre

- El universo parte de los mensajes WhatsApp de conexiones Meta y Twilio
  admitidos por Messaging, canal y Record Access, después de los filtros del
  reporte. Cada Message cuenta una vez, tenga o no recibos o estimaciones.
- Con y sin evidencia de pricing son grupos complementarios. La evidencia
  comprende receipts Meta correlacionados y calificaciones de componentes.
  Una conciliación monetaria por sí misma no constituye una clasificación.
- Las clasificaciones de mensaje son excluyentes. Prima la contradicción.
  Es facturable si hay un componente acreditado y facturable. La gratuidad
  integral requiere que todos los componentes esperados estén acreditados
  como gratuitos. Las observaciones Meta no calculadas usan la misma regla
  de clasificación que el detalle. Una calificación ajena a Meta sin cálculo
  que permita evaluarla queda como evidencia sin clasificar.
- Pendiente de cálculo significa que falta una evaluación vigente de uno o
  más componentes. La cobertura monetaria completa requiere importes
  vigentes en todos ellos. Sin tarifa aplicable cuenta casos detectados
  durante el cálculo y se muestra como no disponible antes de la primera
  evaluación del ámbito. Los subtotales conservan componente y moneda.
- Si un reporte rebasa 1.000 combinaciones de día y observaciones Meta
  pendientes, sus cifras de clasificación se muestran como no disponibles.
  Los denominadores y subtotales monetarios siguen disponibles.

Se reprodujo y corrigió un error de alias en la unión de canal que PostgreSQL
interpretaba en minúsculas. El ensayo ejecutó las consultas y mutaciones de
001-C sobre una copia privada del clúster R1, aislada por namespaces y usando
el workspace sintético. Pasaron las consultas por mensaje y conversación,
una exclusión CRM y otra por canal, el filtrado antes de agregar, la ausencia
de escrituras en lecturas, la precisión decimal, la creación y revisión de
tarifas, el recálculo idempotente y la paginación de 25 tarifas. La autoridad
y el predicado de Record Access procedieron de fixtures, y PostgreSQL
ejecutó el SQL final de producción. El preflight de DEV-LOCAL-R1 confirmó la
identidad, los grants runtime existentes y las dos definiciones con cero
asignaciones. Evidencia privada en `.cache/inconnect-001c/`.

### Validación de fuente de 001-C

Pasaron 43 pruebas focales en tres suites, nueve de servidor y 34 de
frontend. Cubren el alcance y los filtros SQL con dobles, la invocación
explícita y el reintento por página, y la interfaz con fixtures del Inbox y
Settings. Pasaron el typecheck focal, Oxlint con tipos, Prettier, la
compilación focal SWC y la generación del cliente a partir de SDL Nest
obtenido offline. Evidencia en `.cache/inconnect-001c/`. El typecheck general
conserva su estado inconcluso. Quedan pendientes la comprobación física de
las nuevas consultas, el empaquetado de despliegue y la aceptación visual
de los temas claro y oscuro.

### Instalación y recuperación de 001-C

1. Verificar el checkpoint operativo de 001-B + R1 y preservar en privado el
   respaldo recuperable y las distribuciones activas. Preparar artefactos en
   el orden `yarn nx build twenty-shared`, `yarn nx build twenty-server` y
   `yarn nx build twenty-front`. El cliente generado queda versionado. Para
   regenerarlo con el SDL del mismo build, ejecutar desde
   `packages/twenty-front` el comando
   `MESSAGING_FINANCE_SCHEMA=/ruta/al/schema.graphql yarn graphql-codegen --config codegen-messaging-finance.cjs`.
   En DEV-LOCAL-R1, el frontend admitido también puede usar una copia
   identificada de Vite en el mismo modo de desarrollo del runbook operativo.
   Antes del corte se fija su manifiesto y se comprueban las rutas y la
   transformación de GraphQL, Roles y CSS en un listener privado con proxy
   desconectado de los servicios reales. En el corte solo se cambia el
   destino del proxy al Nest dedicado.
2. En una ventana autorizada, comprobar llamadas, transferencias y despachos
   según el [procedimiento operativo](INCONNECT_MESSAGING_ACCOUNTING_TRIAL.md#instalación-operacional-del-15-de-diciembre-de-2026).
   Cambiar primero Nest, comprobar salud, `/client-config` y el esquema
   GraphQL, y publicar el frontend compatible. Volver a consultar
   `/client-config` por el proxy y comprobar que el navegador carga Twenty.
   Mantener los demás componentes activos. Esta fase
   reutiliza tablas, definiciones y grants de 001-B + R1. El cambio de
   instalación se limita a artefactos de código.
3. Verificar el Inbox normal, la denegación financiera y la disponibilidad
   de Settings y Roles. La aceptación positiva con permisos, una actualización
   sobre datos reales o la publicación de una tarifa requieren autorización
   separada. Revisar primero en fixtures ambos temas, el alcance por canal y
   CRM, y los estados parcial, vacío y de error.
4. Para revertir código, restaurar primero el frontend y luego Nest de
   001-B + R1. Conservar tablas, tracking, definiciones, receipts, tarifas,
   estimaciones, conciliaciones y asignaciones legítimas. El rollback de esta
   fase consiste en el cambio de artefactos.

### Aceptación por el operador

1. Con un usuario sin permisos financieros, abrir el Inbox y confirmar que
   la acción de costos está oculta. Las rutas directas de Settings deben
   redirigir al perfil.
2. Abrir **Settings → Roles** en `/settings/members/roles` y elegir un Role
   administrativo editable. En la pestaña de permisos marcar
   **Actions → View Messaging costs** y, si corresponde,
   **Settings → Manage Messaging pricing**. Guardar el Role e iniciar
   una sesión nueva para comprobar la actualización de permisos.
3. Abrir **Settings → Messaging costs** en `/settings/messaging/costs`
   y **Settings → Messaging pricing** en `/settings/messaging/pricing`.
   Verificar ambos temas, navegación con teclado, filtros, cobertura y
   estados vacíos. El catálogo operativo puede estar vacío.
4. Desde el Inbox en `/inconnect-messaging` abrir el panel de costos de la
   conversación y el detalle del mensaje Meta de referencia de las 16:15:04.
   Leer la evidencia de
   gratuidad acreditada. La primera actualización real, si la decide el
   operador con ambos permisos y ámbito de registro, se inicia con
   **Update estimate**. Comprobar que la clasificación y los recibos se
   conservan y que el importe pertenece al componente Meta directo.

### Resultado del corte del 16 de diciembre de 2026

001-C quedó instalado. Nest cargó el directorio nuevo verificado en
el expediente `.cache/inconnect-001c/cut-001c-3lwcvce5/`. Vite sirve la copia
congelada `.cache/inconnect-001c/frontend-dev-feukrsv6/frontend/` en el modo de
desarrollo ya admitido para DEV-LOCAL-R1. Los dos intentos de empaquetado
completo se detuvieron al agotarse el margen de RAM y swap de WSL. La prueba
del artefacto de desarrollo comprobó en loopback la transformación de los
módulos financieros, el cliente GraphQL, Roles y el CSS con tokens de Twenty.
Pasaron las rutas HTTP, la operación GraphQL y su denegación anónima. La
introspección anónima conserva la política de DEV-LOCAL-R1.

Los conteos antes del corte, con Nest detenido y después del reinicio fueron
seguros. PostgreSQL dedicado, Redis, Meta, Voice, el worker y `twenty-dev`
conservaron sus procesos. Las huellas de los 49 receipts, 33 eventos, tres
tablas financieras vacías, Roles, asignaciones y tracking coincidieron.
El workspace conserva dos definiciones y cero asignaciones financieras.
Quedan pendientes la comprobación con sesión de navegador y la aceptación
positiva por el operador.

Para recuperar la versión anterior, verificar el preflight, detener el Vite
de la copia y reactivar el Vite de `packages/twenty-front` con el comando
dedicado del runbook operativo. Después, detener solo el Nest de 001-C y
ejecutar desde `packages/twenty-server`
`node --env-file="$HOME/twenty-inconnect-dev-local-r1/app.env" dist/main.js`
con los límites de DEV-LOCAL-R1. Se cotejó la huella de ese `dist` antes y
después del corte. El expediente contiene los manifiestos de los artefactos,
el estado de los servicios y los conteos de preservación.

### Aceptación del 16 de diciembre y ajustes focales

El Admin nativo tiene `isEditable=false`. La validación OSS de asignaciones
de permission flags rechaza cambios en ese Role del sistema. Sus comodines
de Actions y Settings quedan fuera de la autoridad financiera. Sin la
asignación explícita, la API y la navegación deniegan cada permiso
financiero de forma independiente. Esta intervención conserva esa regla.

Para dar acceso financiero a un administrador humano, desde
`/settings/members/roles` elegir un Role personalizado editable asignable
a usuarios, o crearlo con **Create Role**. Habilitar **Actions → View Messaging costs** para
lectura y, cuando sus funciones lo requieran, **Settings → Manage Messaging
pricing**. Para lectura o recálculo conservar el permiso Messaging,
visibilidad del canal, permisos de objeto y campos y alcance de Record
Access que correspondan. Asignar manualmente ese Role al miembro mediante
Roles. Mantener únicamente las funciones administrativas que la persona
necesite. Verificar en una sesión renovada la autoridad efectiva; Manage
solo habilita el catálogo y el recálculo requiere también View y el alcance
del registro.

Para instalar el ajuste de nombres del Inbox, preparar artefactos compatibles
de Nest y frontend con el cliente GraphQL generado. Conservar en el build la
corrección que ancla el DataSource de TypeORM al árbol cargado. Antes del
corte verificar la procedencia del módulo de arranque, las entidades y el
DataSource, y aplicar el preflight de DEV-LOCAL-R1 con autorización
operativa. Tras el cambio, son obligatorios `/healthz` y `/client-config`
directos y vía proxy, más acceso efectivo en navegador y el Inbox en ambos
temas. Comprobar nombre, truncamiento, fallback y tarjeta sin vínculo.
El ajuste usa el esquema existente. Para revertir, restaurar primero el
frontend compatible anterior y luego Nest con la corrección TypeORM
vigente, conservando los datos.

El cliente se regenera desde `packages/twenty-front` con
`MESSAGING_CONTEXT_SCHEMA=/ruta/al/schema.graphql yarn graphql-codegen --config codegen-messaging-conversation-labels.cjs`.
Usar el SDL del resolver de CRM Context correspondiente al build candidato.

La validación focal del ajuste de nombres incluyó 10 pruebas del servicio,
cinco del frontend y tres regresiones de selección, cursor y lista. Una
prueba confirmó una sola consulta de valores CRM para 30 tarjetas. Las
tarjetas se renderizaron con fixtures en Light Mode y Dark Mode. Nest,
GraphQL Code Generator y Vite/Linaria produjeron artefactos focales sin
servidor. El typecheck acotado, lint y formato cubrieron las superficies
modificadas. La aceptación visual desde DEV-LOCAL-R1 requiere que se
instale el ajuste.

### Instalación F2 del 16 de diciembre de 2026

El ensayo F2 usó una copia privada del clon acreditado de R1 en un
namespace sin red externa, sin procesos de aplicación. Creó únicamente
fixtures sintéticos de Messaging y CRM en el workspace de ensayo. La
autoridad del actor de prueba se inyectó como fixture. Se ejecutaron
el servicio compilado, los predicados OSS de Messaging y Record Access
y el SQL real en PostgreSQL. El ensayo encontró que TypeORM interpretaba
el nombre calificado del JOIN como una relación. La corrección usa
una fuente de subconsulta y conserva los predicados de alcance en el
SELECT final.

| Tarjetas | Muestras | SQL de nombres | SQL totales | p95 servicio | p95 ejecución PostgreSQL |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 25 | 1 | 5 | 13,978 ms | 0,226 ms |
| 30 | 25 | 1 | 5 | 5,681 ms | 0,335 ms |
| 100 | 25 | 1 | 5 | 4,708 ms | 0,394 ms |

Las medidas son del entorno aislado con caché caliente y datos sintéticos
de baja cardinalidad. Incluyen metadatos y la consulta final; el p95 de
PostgreSQL corresponde a la ejecución del batch medida con EXPLAIN ANALYZE.
No reflejan tráfico concurrente ni tiempos de un navegador remoto. El ensayo
verificó objeto, campo, canal, workspace, transferencia de propietario,
restricción de aplicación, etiquetas ausentes y límite del batch. No hubo
N+1. Las pruebas del hook verificaron invalidación de permisos o sesión,
rechazo de respuestas tardías, fallo de revalidación y cese de consultas
al perder el foco, incluso tras un rerender. Sin una señal inmediata, la
ventana residual es de hasta 20 segundos desde el inicio de la última
petición que autorizó el nombre, con la planificación normal del navegador.
Hasta 100 tarjetas vinculadas requieren tres batches por minuto en estado
estable, más las revalidaciones provocadas por señales activas. Una
pantalla inactiva no consulta, y el fallback se conserva tras errores.

Pasaron 10 pruebas del servicio y seis del frontend. Pasaron también el
typecheck acotado, lint, formato, SWC de Nest y Vite/Linaria del frontend
congelado. Las fixtures de tarjeta cubren ambos temas. Se reutilizó el
cliente GraphQL generado y se verificó la operación contra Nest en el
corte. El typecheck general conserva su estado inconcluso.

El primer corte se revirtió automáticamente al vencer el timeout de una
ruta SPA durante el calentamiento de Vite. El segundo corte, con timeout
de 30 segundos para las rutas SPA, pasó tras volver a confirmar la
inactividad. Se cambiaron únicamente Nest y el frontend. El descubrimiento
de TypeORM se verificó en el árbol candidato con billing habilitado y
deshabilitado. `/healthz` y `/client-config` respondieron 200 directos
y vía proxy, con configuración equivalente. GraphQL reconoció F2 y 001-C
y denegó las consultas anónimas. El navegador autenticado abrió el Inbox,
mostró una tarjeta con el nombre CRM autorizado y conservó los accesos
All, Unread, Favorites y Pending. El fallback se verificó con fixtures.
Se conservaron las huellas de 49 receipts, 33 ProviderStatusEvent, Roles,
ocho asignaciones financieras preexistentes y las tres tablas financieras.
Worker, PostgreSQL, Redis, proxies y twenty-dev conservaron sus procesos.

Evidencia privada en `.cache/inconnect-001c/f2-physical-jaV2ju/` y
`.cache/inconnect-001c/f2-install-j3pfp3_v/`. El expediente de rollback
verificado del primer corte está en `.cache/inconnect-001c/f2-install-fgnow56b/`.
Los manifiestos identifican el frontend congelado y el bundle de Nest
anterior, incluido el arreglo vigente de TypeORM. Desde la raíz del
repositorio, `python3 .cache/inconnect-001c/f2-operational-rollback.py --check`
verifica ambos artefactos sin acceso a PostgreSQL. Con autorización para
revertir, el mismo comando con `--apply` realiza el preflight READ ONLY,
restaura primero el frontend anterior y después Nest con el arreglo de
TypeORM, y comprueba configuración, GraphQL y preservación. Antes de
instalar o revertir, abortar si existen operaciones activas o pendientes
incompatibles. El rollback es de código y conserva el esquema y los datos.

Pendiente del operador la aceptación visual de ambos temas y del fallback
en una tarjeta real donde corresponda. 001-C-R1 queda fuera de este corte.



## CC-03 · Consolidación de Messaging y Finanzas

El Inbox presenta costos de conversación y detalle por mensaje en diálogos
independientes. La lectura del detalle comienza al abrirlo. El indicador
compacto usa una sola consulta autorizada en lote para hasta 50 mensajes
recientes del historial disponible. Abrir o cerrar un diálogo conserva el
composer y el historial. View habilita la lectura y View junto con Manage
habilita el recálculo explícito, con el límite de 20 mensajes por lote.

Un componente gratuito acreditado puede tener un estimado exacto de cero
sin moneda. El detalle presenta el cero y señala que su moneda es
desconocida. El desglose por categoría conserva el cero exclusivamente
para un componente gratuito con estimación vigente. Los subtotales por
moneda siguen excluyendo importes sin moneda. Un componente sin importe
queda como desconocido. Un cero observado o conciliado conserva su
moneda y estado. Ninguna de estas representaciones atribuye un agregado
de proveedor a un Message.

El tablero grafica conteos diarios autorizados y conserva sus datos
tabulares. Los subtotales estimados se muestran por moneda con aritmética
decimal exacta. El filtro CRM conserva el par exacto de identificadores
dentro de una sección desplegable. La búsqueda de candidatos del Inbox se
limita a su flujo de triage y no constituye un selector de Finanzas.

[Informe de fuente, comprobaciones e instalación](INCONNECT_CC_03_MESSAGING_FINANCIAL_UX.md)
