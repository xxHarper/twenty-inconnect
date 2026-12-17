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

## REQ-MSG-001-C-R1 · estimación automática durable

Fuente sobre el checkpoint `63efef4d8b3d04ddda78c585d54e503c30587e2e`
del 16 de diciembre de 2026. El build anterior de 001-C fue el baseline
antes del corte híbrido. El Fast y el consumidor se instalaron y activaron
con autorizaciones independientes en DEV-LOCAL-R1.
[Corte híbrido](#instalación-y-activación-en-dev-local-r1-del-16-de-diciembre-de-2026)

### Captura, ejecución y autoridad

- Tres triggers transaccionales anexan intenciones al Outbox existente.
  Cubren la inserción de Message WhatsApp de conexión Meta o Twilio, la
  finalización de un receipt Meta de pricing enlazado al evento y Message
  exactos y la inserción efectiva de una calificación individual acreditada.
  El receipt se evalúa aunque `appliedToProjection=false`. La intención
  confirma o revierte con el dato causal. El índice único de deduplicación
  usa workspace, tipo de origen e ID causal. La clave del webhook y la
  unicidad física del vínculo receipt/evento evitan multiplicar intents
  al recibir el mismo callback. Una observación monetaria o un agregado
  afecta sus lecturas contables y queda fuera de los insumos de estimación.
- Cada intención conserva referencias a workspace, conexión, Message
  y origen. El job recibe un aviso vacío y obtiene la autoridad de una
  fila durable con lease vigente. El motor valida en SQL el tipo, el
  origen, la relación Conversation/Message/ProviderConnection y sus
  workspaces. Un receipt debe estar procesado y coincidir con el Message
  de proveedor. Una calificación se verifica contra el Message, la
  conexión, la cuenta, la dirección y el componente compatible. La
  sentencia de INSERT vuelve a exigir ese mismo ámbito. Los nuevos
  registros automáticos llevan `automaticOutboxEventId` y miembro nulo.
  Los registros humanos conservan exclusivamente su miembro. La
  restricción de origen exige exactamente una de esas procedencias.
- Ambas vías comparten el lock del Message y el mismo motor.
  Después del lock, el motor relee receipts, calificaciones vigentes,
  tarifas y última revisión. Los fingerprints quedan independientes de
  la procedencia. Ante el mismo conjunto de entradas, manual, automático
  y recuperación convergen en una sola revisión. La procedencia se
  registra cuando se inserta la revisión. Los nuevos insumos pueden
  crear una revisión con puntero a la anterior. Un worker rezagado usa
  los hechos vigentes, incluso para callbacks tardíos. Se conservan los
  estados de clasificación, la precisión decimal y temporal, los tres
  componentes estimables y la separación de monedas. El estado procesado
  de la intención y el INSERT de las revisiones confirman juntos. Si el
  proceso muere antes del commit, se recupera el lease. Después del
  commit, la intención ya figura procesada.
- La recepción, el envío, el despacho, los estados, los adjuntos, el
  enlace CRM y realtime de Messaging siguen en sus rutas previas.
  El cálculo corre en el consumidor de `cron-queue`, fuera de
  `webhook-queue`. Una excepción de cálculo modifica únicamente el
  estado de su intención. La captura añade una escritura local al
  compromiso causal y requiere que el Outbox forme parte de la misma
  transacción. Las consultas financieras existentes siguen siendo de
  solo lectura. Una consulta autorizada posterior refleja la revisión
  nueva con los permisos View y Manage existentes. C-R1 usa las
  superficies y consultas actuales.

### Recuperación, retraso y tarifa pendiente

`InconnectMessagingOutboxRecoveryCronJob` conserva su cadencia de un minuto.
Encola `MessagingAutomaticCostJob` en la cola cron existente cuando
`INCONNECT_MESSAGING_AUTOMATIC_COSTS=true` en el worker. Las dos ramas de
recuperación se ejecutan con resultados independientes. Si el aviso falla,
el siguiente tick vuelve a solicitar trabajo. El job recupera hasta diez
intenciones por tick mediante el índice de trabajo exigible y
`FOR UPDATE SKIP LOCKED`. Usa hora PostgreSQL, lease de dos minutos y
token para confirmar o liberar. Hay un máximo de cinco intentos y espera
creciente de un minuto por intento. Un lease expirado del último intento
queda terminal. La reclamación vencida pierde la facultad de confirmar.
La retención de jobs BullMQ carece de autoridad sobre las intenciones.

| Indicador | Fuente operativa |
| --- | --- |
| Pendiente y retraso | Outbox de tipo `MESSAGE_COST_ESTIMATION_REQUESTED`, estados `COST_PENDING` y `COST_PROCESSING`. Observar edad desde `createdAt`, siguiente elegibilidad en `availableAt` y expiración en `leaseExpiresAt`. |
| Procesado | `COST_PROCESSED`, timestamp `publishedAt` y retraso desde `createdAt`. Una evaluación idempotente puede completar sin insertar revisión. |
| Reintentos | `attemptCount`, categoría sanitizada `COST_CALCULATION_FAILED` y próximo `availableAt`. Una sesión interrumpida conserva el lease hasta su vencimiento. |
| Fallo terminal | `COST_FAILED` con `ATTEMPTS_EXHAUSTED` o `INVALID_COST_INTENT`. Conservar fila, referencias y revisiones. Investigar por ID y autorizar por separado cualquier restitución acotada del mismo trabajo. |
| Sin tarifa | `BILLABLE_UNRATED` en las consultas autorizadas de 001-C, separado del trabajo del consumidor. |

Los logs del worker contienen categorías y, para resultados individuales,
ID de Outbox y número de intento. Supervisar también ticks sin éxito,
incluido `MESSAGING_COST_RECOVERY_ENQUEUE_FAILED`. Si se pierde el scheduler
Redis, restaurar el registro habitual de recuperación Outbox bajo su gate
operativo. El próximo tick retoma desde PostgreSQL, incluso si la cola
perdió todos sus jobs.

Las próximas evaluaciones consideran la tarifa vigente en el instante
financiero acreditado del mensaje y sus dimensiones. Publicar una versión
carece de fanout. El recálculo manual autorizado puede seleccionar casos
pendientes de tarifa. Una campaña posterior requeriría autorización propia,
un manifiesto de alcance con tarifa, workspace, conexión, componente y
vigencia, un límite explícito de mensajes, cursor durable y seguimiento de
resultados y fallos. El Fast instala triggers deshabilitados y carece de
backfill. Un Message histórico puede entrar por evidencia nueva elegible
tras habilitar la captura. Los mensajes históricos sin trabajo nuevo
permanecen disponibles para consulta y recálculo manual.

### Validación de fuente del 16 de diciembre

Pasaron 121 pruebas de ocho suites focales con fixtures y dobles
de persistencia y cola. La prueba de composición verifica el registro
de los providers de Messaging y resuelve el job, el servicio y el
motor real con Nest. Las pruebas cubren precios ficticios de precisión
decimal, gratuidad, ausencia y contradicción, evidencia tardía,
concurrencia simulada, rechazo de referencias fuera de ámbito,
recuperación ante fallos y revisión manual autorizada. Las suites de
regresión abarcan consultas financieras, webhook processing, Send,
Dispatch, media y publicación autorizada. La barrera de activación y
los triggers se comprobaron en el contrato SQL emitido por el Fast.

Pasaron typecheck acotado, Oxlint con tipos, Oxfmt, Prettier del Fast,
compilación focal SWC de trece módulos y `git diff --check`. Los checks
focales aplicaron un alias temporal a las constantes de permisos de
Twenty Shared desde la fuente porque el artefacto local estaba
desactualizado. Los archivos del artefacto compartido se conservaron.
Evidencia local en `.cache/inconnect-001c-r1/`.

### Ensayo físico, instalación, activación y rollback

1. Revisar y autorizar por separado el Fast
   `1797462000000`, registrado después de las tablas contables de 001-B
   para 2.32.0. Amplía el CHECK del Outbox, añade un índice parcial para
   las intenciones exigibles, incorpora la procedencia automática con
   referencia al Outbox por ID, workspace y Message y prepara tres
   triggers deshabilitados. Carece
   de cambios de Roles, permisos de producto, catálogo, API o frontend.
   Verificar tracking y runtime con los grants existentes, incluidos
   INSERT/SELECT de las tablas financieras y SELECT/INSERT/UPDATE del
   Outbox. Los triggers son invoker y usan los accesos operacionales
   existentes de los productores. Confirmar permisos con los principales
   reales del entorno de ensayo.
2. Construir Nest, CLI de upgrades y queue-worker desde el mismo checkout.
   El worker de cola cron debe cargar la composición real de Messaging
   y el scheduler registrado para `InconnectMessagingOutboxRecoveryCronJob`.
   El worker dedicado a `webhook-queue` por sí solo carece de consumo
   financiero. Conservar Redis y la ruta de webhook existente. Ensayar en
   copia aislada con fixtures ambos proveedores y dos workspaces.
   Verificar grants, descubrimiento efectivo del worker, triggers con
   commit/rollback, concurrencia manual y automática, pérdida de lease,
   caída de Redis, commit incierto, agote y recuperación. Inyectar
   fallos financieros y comprobar entrega, recepción, media, realtime y
   linking de forma independiente. Medir el plan del índice de trabajo
   exigible y el costo de la captura en los tres productores.
3. Instalar sólo con autorización posterior, respaldo recuperable y
   builds de rollback. Con el Fast instalado, la captura permanece
   deshabilitada y la variable del worker se deja ausente o en
   `false`. Comprobar `/healthz`, `/client-config` directo y por proxy,
   denegación anónima, acceso autenticado en navegador y lectura y
   recálculo manual bajo permisos existentes. Verificar integridad de
   filas y procesos protegidos antes y después del corte.
4. Activar bajo gate separado. Habilitar en una transacción validada
   `inconnect_cost_after_message` en Message,
   `inconnect_cost_after_priced_receipt` en WebhookReceipt e
   `inconnect_cost_after_qualification` en FinancialEvidence.
   Habilitar el flag del consumidor cron y confirmar la próxima
   ejecución. Se puede pausar el consumo dejando la captura habilitada
   para acumular intenciones legítimas durante una pausa. Deshabilitar
   los tres triggers detiene la captura futura. Los leases de trabajo en
   curso se completan o se recuperan al reanudar.
5. Para rollback operativo, pausar el consumidor y restaurar los builds
   anteriores aprobados. Conservar esquema, tracking, intenciones y
   revisiones. Los estados financieros quedan fuera de la selección de
   recuperación del Outbox anterior, y su recálculo manual conserva la
   compatibilidad con la columna nueva. La captura puede quedarse
   habilitada para continuidad o deshabilitarse explícitamente si se
   detiene la automatización. El `down` se reserva para un ensayo
   vacío y se detiene si existe trabajo o procedencia automática.

DDL de activación para revisión en el ensayo autorizado. Para detener la
captura, la operación inversa sustituye `ENABLE` por `DISABLE` en las
tres sentencias de la misma transacción.

```sql
BEGIN;
ALTER TABLE core."inconnectMessagingMessage" ENABLE TRIGGER inconnect_cost_after_message;
ALTER TABLE core."inconnectMessagingWebhookReceipt" ENABLE TRIGGER inconnect_cost_after_priced_receipt;
ALTER TABLE core."inconnectMessagingFinancialEvidence" ENABLE TRIGGER inconnect_cost_after_qualification;
COMMIT;
```

Los gates PG0/PG1, Stage C5 y exact-upgrade conservan su estado. El PDF
histórico y la verificación exacta de «ga» permanecen pendientes.
[Ensayo físico de C-R1 y evidencia](INCONNECT_MESSAGING_AUTOMATIC_COST_PHYSICAL_TRIAL.md)

## REQ-MSG-001-C-R1-R1 · frecuencia periódica y solicitud explícita

El operador aprobó el modelo híbrido el 16 de diciembre de 2026.
La captura sigue operando en las transacciones causales acreditadas.
El procesamiento ordinario se programa cada hora UTC y la actualización
bajo demanda usa el mismo Outbox, motor y tablas. El Fast
`1797462000000` conserva íntegramente su fuente y su tracking.

El CLI de recuperación existente registra dos schedulers de `cron-queue`.
El job ordinario es `MessagingPeriodicCostJob`. El minuto existente
sirve a la publicación de Messaging y a la recuperación financiera
de trabajo admitido. Una intención automática recién capturada queda
en `COST_PENDING` hasta su ciclo ordinario. Una intención admitida con
lease vigente queda en `COST_PROCESSING`. Al liberar un intento para
reintento se conserva `COST_PROCESSING` con lease nulo y `availableAt`
futuro. Las solicitudes explícitas sin lease usan ese mismo estado.
El minuto técnico consulta primero si hay trabajo admitido exigible
mediante el índice de estado y disponibilidad. Si lo hay, encola una
recuperación acotada. Ante rollback desde una versión que había
liberado reintentos a `COST_PENDING`, el siguiente ciclo ordinario
puede retomar esas filas.

| Parámetro | Valor inicial |
| --- | --- |
| Frecuencia ordinaria | 1 hora UTC. `INCONNECT_MESSAGING_COST_PERIOD_HOURS` acepta 1, 2, 3, 4, 6, 8, 12 y 24. Se aplica al registrar el scheduler. |
| Tamaño de lote | 10 evaluaciones por lote. `INCONNECT_MESSAGING_COST_BATCH_SIZE` admite hasta 25. |
| Capacidad total por ejecución | Hasta 100 intenciones, incluidas las agrupadas. `INCONNECT_MESSAGING_COST_MAX_INTENTS` admite hasta 500. |
| Presupuesto | 20 segundos para seguir admitiendo grupos, ajustable hasta 40 mediante `INCONNECT_MESSAGING_COST_BUDGET_SECONDS`. El grupo en curso conserva sus timeouts de sentencia y lock. |
| Solapamiento | Un ciclo ordinario a la vez mediante advisory lock transaccional PostgreSQL. Cada ciclo usa una conexión para mantener el lock y otra para procesar. |
| Recuperación | Un minuto, hasta 10 intenciones por aviso y ocho segundos para admitir trabajo. Lease de 120 segundos y máximo de cinco intentos. |

El valor inicial admite hasta 2.400 intenciones al día si cada ciclo
alcanza su capacidad. Es un techo nominal que depende de la carga y de
la duración de las evaluaciones. Antes de producción se debe probar el
volumen representativo por workspace, contención de locks, ocupación del
pool PostgreSQL, latencia de Redis y retraso durante la recuperación de
una interrupción prolongada. El presupuesto deja margen
para otros jobs de la cola cron y no afecta los consumidores de entrega.

Cada grupo periódico toma hasta ocho intenciones exigibles del mismo
workspace y Message. Bajo el lock del Message, valida cada referencia
y relee los insumos persistidos una vez. La revisión y los estados
procesados del grupo confirman juntos. Las nuevas intenciones que
llegan después de congelar el grupo conservan su estado y se atienden
por separado. Se conserva la procedencia del ancla de la revisión y
el estado de cada intención asociada. Fingerprints y revisiones siguen
siendo la garantía ante una reevaluación equivalente. La recuperación
y las solicitudes humanas conservan el procesamiento individual.

El dashboard presenta el conteo de mensajes con trabajo durable exigible
o en espera, la última revisión confirmada en la vista y el estado de
solicitudes atribuibles a la sesión. Los subtotales y la cobertura
incompleta conservan su semántica. La próxima ejecución se presenta
cuando el scheduler de BullMQ acredita un instante futuro. La lectura
tiene una espera acotada y queda ausente durante fallos o calendarios
desconocidos.
Abrir o filtrar el dashboard consulta el estado sin iniciar trabajo.

La mutación `requestInconnectMessagingCostUpdate` requiere View, Manage
y el ámbito SQL vigente del dashboard. Admite hasta 100 intenciones
de origen por pulsación dentro de ese ámbito. Crea referencias durables
deduplicadas por membresía e intención. En el minuto técnico, el
worker reconstruye la identidad no delegada y revalida ambos permisos,
el ámbito de conversación, canal y Record Access y la procedencia
causal exacta. La escritura de una revisión humana usa ese ámbito
también en el INSERT. La intención original y la solicitud se
confirman junto con la revisión. Si el ciclo periódico ya atendió el
origen, la solicitud concluye sin recálculo. Permisos revocados dejan
pendiente el trabajo ordinario. Se conservan los recálculos manuales
individual y por conversación y la política sin backfill.

### Instalación y rollback de la revisión

Tras el gate físico, instalar juntos Nest, CLI, worker y frontend con las
operaciones GraphQL regeneradas. Conservar los grants y el inventario
aprobados para C-R1. Con la captura y consumo pausados, actualizar el
registro de ambos jobs mediante `cron:inconnect-messaging:outbox-recovery`
y confirmar el calendario en Redis del entorno aprobado. Verificar el
pool de la cola cron, salud, configuración, navegación autenticada,
permisos y denegaciones. Tras la autorización de activación, habilitar
primero los triggers, luego el flag de consumo del worker y finalmente
el flag en Nest para admitir solicitudes. La captura acumula intenciones
durables mientras el consumo sigue pausado. La aplicación financiera
sigue sujeta a los gates existentes.

Para revertir a un binario anterior, detener admisiones humanas pausando
el flag en Nest y pausar el consumidor financiero antes del corte.
Retirar el calendario periódico con
`cron:inconnect-messaging:outbox-recovery --remove-financial-periodic`
y conservar el scheduler de recuperación de Messaging.
La captura puede seguir anexando hechos durante la pausa. Conservar
intenciones, leases, revisiones y tracking. Mantener deshabilitado el
consumidor financiero antiguo mientras existan solicitudes de este
formato en espera. Al restaurar el binario híbrido, registrar ambos
schedulers y reanudar el consumo. La atención técnica recupera los
leases vencidos y el siguiente ciclo periódico visita el trabajo nuevo.

### Ensayo focal de la revisión híbrida

El ensayo reutilizó una copia detenida del clon que ya tenía
`1797462000000` registrado y conservó los namespaces privados para
PostgreSQL, Redis y el worker real. No requirió ejecutar el Fast de
nuevo. El scheduler oficial registró la cadencia horaria UTC junto
al minuto técnico. La consulta del dashboard obtuvo el siguiente
instante desde BullMQ. El ensayo de reversión del calendario retiró
sólo el scheduler financiero.

Con 24 intenciones sintéticas y un máximo de 12 para el fixture,
una ejecución atendió 12 con 10 invocaciones al motor en 164–327 ms
entre dos corridas. Tres intenciones del mismo Message quedaron cubiertas
por una sola evaluación y una sola confirmación. Las otras 12 quedaron
pendientes hasta el siguiente ciclo. Entre ambos ciclos el minuto técnico
dejó intacto el trabajo nuevo. Un ciclo vacío no invocó el motor. El
ensayo sostuvo el advisory lock desde otra sesión y comprobó que la
ejecución competidora no reclamó trabajo.

En una variante sintética con presupuesto de un segundo, un lock de
Message agotó el timeout SQL. El ciclo cerró en 1.142 ms y dejó intacta
la siguiente intención ordinaria. El siguiente ciclo atendió esa
intención y la recuperación técnica completó el intento contendido.

Los fixtures de autoridad comprobaron denegación con View únicamente,
deduplicación de solicitudes, revocación de Manage antes del worker y
alcance por workspace, conversación y remitente. La consulta financiera
no creó registros financieros. El cálculo a petición quedó atribuido
al miembro de fixture. La concurrencia con el ciclo periódico mantuvo
una revisión. Una evidencia tardía recibió su propia confirmación
durable. Un lease vencido se recuperó mientras una intención nueva
seguía pendiente. Estas comprobaciones usan PostgreSQL y BullMQ reales
con un adaptador de políticas de fixture acotado a los registros de
ensayo. La caída Redis, muerte del worker y atomicidad frente a fallos
de C-R1 conservan su evidencia histórica.

La validación focal pasó 30 pruebas de servidor en dos suites y 11 de
frontend. Pasaron el typecheck y lint focales, la compilación de Nest
con CLI y worker, la compilación focal del frontend, GraphQL codegen y
la compilación de los catálogos en español e inglés. Las comprobaciones
usaron las declaraciones del build nativo de Twenty Shared.

Queda pendiente certificar capacidad con volumen representativo antes de
producción. El corte de DEV-LOCAL-R1 se registra en la sección siguiente.
[Ensayo físico de referencia de C-R1](INCONNECT_MESSAGING_AUTOMATIC_COST_PHYSICAL_TRIAL.md)

### Instalación y activación en DEV-LOCAL-R1 del 16 de diciembre de 2026

El operador aceptó la fuente y el ensayo híbrido y autorizó el corte con
gates. El preflight de lectura verificó PostgreSQL dedicado en `55432`,
Redis dedicado en `56379` con BullMQ en DB 15, el principal CLI
`dev_local_r1_admin` con autoridad de propietario y el principal Nest y
worker `twenty_inconnect_dev_local_r1_app` con los privilegios PostgreSQL
requeridos. El inventario dejó únicamente el Fast `1797462000000`, sin
Legacy ni Slow pendientes. La comprobación de quietud encontró cero
llamadas, transferencias, despachos, receipts en curso y jobs ejecutables
en las colas verificadas. Salud y configuración devolvieron 200 en los
puertos directo y por proxy. Se comprobó una sesión autenticada en Inbox.
El respaldo privado se restauró con el procedimiento de 001-B en un
clúster nuevo con namespaces privados, sin listeners al concluir.

**ACL Redis.** El preflight detectó denegaciones de `HGETALL` para el
calendario y de `BZPOPMIN` para el consumidor. El operador autorizó y el
corte persistió el selector aditivo para `~bull:cron-queue:*`. `ACL
DRYRUN` confirmó ambas operaciones y preservó la denegación fuera del
prefijo y de `SELECT 0`. El consumidor se verificó en DB 15. El cambio
replicó los comandos del selector acreditado para `webhook-queue`.

```text
~bull:cron-queue:* +smembers +srem +zrangebyscore +zrevrange +zpopmin
+bzpopmin +zremrangebyrank +zremrangebyscore +hgetall +hdel +hincrby +lrem
+ltrim +rpoplpush +pexpire +pttl
```

**Instalación.** El runner oficial completó `1797462000000` en el primer
intento de instancia y workspace. Se validaron las cuatro constraints, el
índice parcial de pendientes, las columnas de procedencia y los tres
triggers inicialmente deshabilitados. Se promovieron Nest, Vite y el
worker de `webhook-queue`, con el CLI concordante y el rollback disponible.
El descubrimiento TypeORM acreditó 98 entidades con billing deshabilitado
y 106 con billing habilitado. Los grants PostgreSQL existentes cubrieron
las operaciones requeridas. `/healthz` y `/client-config` devolvieron 200
directo y por proxy y GraphQL denegó en ambos la consulta y la mutación
financieras anónimas.

**Gate de navegador.** En el CRM autenticado se comprobaron Inbox y su
filtro de no leídos, la apertura y el cierre de WhatsApp flotante y del
panel de Voice, y el acceso a Costs y Pricing. Costs mostró el reporte
con un período distinto tras aplicar filtros. En Pricing se consultó el
catálogo de la conexión y se observó el control de gestión de tarifas.
Las huellas financieras y los dos cursores de lectura coincidieron antes
y después del gate.

**Activación.** A las 18:30 CDMX se registraron los dos calendarios
aprobados en BullMQ, se habilitaron los tres triggers, arrancó el worker
dedicado de `cron-queue` y se habilitó la admisión en Nest, en ese orden.
La recuperación ejecutó su ciclo real de minuto. El próximo ciclo
ordinario registrado al corte fue el **16 de diciembre a las 19:00 CDMX**
(17 de diciembre a las 01:00 UTC). La huella global coincidió tras la
activación y se observaron cero intenciones financieras y cero
revisiones nuevas. Se conservaron PostgreSQL, Redis, los proxies y el
Named Tunnel. Los parámetros iniciales permanecen como se documentan en
la tabla de esta revisión. La evidencia está en
`.cache/inconnect-001c-r1-r1-install/`.

La hora del primer ciclo programado se comprobó directamente en BullMQ.
El operador verificó el calendario y el control de solicitud en Messaging
Costs durante la aceptación del 17 de diciembre.

La activación usa los procesos dedicados del corte. En un arranque en
frío se debe restablecer el mismo artefacto concordante y las variables
efectivas en Nest y el consumidor de `cron-queue`, y verificar el
calendario antes de reabrir la admisión. El launcher general anterior
continúa orientado a `webhook-queue`. Para rollback se conserva el esquema
del Fast, su tracking y cualquier intención o revisión legítima posterior.

### Observación de la operación híbrida

- Consultar en sólo lectura `MESSAGE_COST_ESTIMATION_REQUESTED` por
  estado. `COST_PENDING` espera el ciclo, `COST_PROCESSING` está admitido
  y `COST_FAILED` requiere revisión. Usar `createdAt` para medir antigüedad
  y `availableAt`, `leaseExpiresAt` y `attemptCount` para explicar el retraso.
- Correlacionar cada ejecución de `MessagingPeriodicCostJob` en BullMQ
  con las finalizaciones `COST_PROCESSED` y `publishedAt` dentro de su ventana.
  Excluir solicitudes humanas y reintentos mediante su origen y los logs
  de recuperación. Para diagnóstico, un timestamp de confirmación común
  aproxima un grupo procesado. Los contadores de evaluaciones y de salidas
  por presupuesto aún no tienen métricas exactas por ciclo. Duración
  cercana a 20 segundos y pendientes al cierre identifican ciclos para
  revisión, con posibles extensiones por el último grupo en curso.
- Buscar `RETRY_PENDING`, `ATTEMPTS_EXHAUSTED` e `INVALID_COST_INTENT`
  por ID de Outbox. Para restaurar trabajo terminal, usar el gate de
  autorización acotada de C-R1. Mantener el ensayo con volumen comercial
  representativo como gate previo a producción. El techo nominal inicial
  es de 2.400 intenciones ordinarias al día.

### Aceptación operacional del 17 de diciembre de 2026

El operador aceptó el comportamiento visual y funcional de
REQ-MSG-001-C-R1-R1 en DEV-LOCAL-R1 tras dos pruebas reales. Las horas de
la tabla corresponden a Ciudad de México.

| Prueba | Messaging Costs | Comprobación persistida |
| --- | --- | --- |
| Ciclo ordinario a las 10:00 | Pendientes 1 → 0, cobertura 2/46 → 3/46 y próximo ciclo a las 11:00. El operador dejó correr el calendario. | Una intención de Message y tres de receipts Meta finalizaron juntas en `COST_PROCESSED`. Una revisión automática quedó vinculada a la intención de Message. |
| Solicitud bajo demanda a las 10:09 | Pendientes 1 → 0, cobertura 3/47 → 4/47, próximo ciclo conservado a las 11:00 y botón deshabilitado al terminar. | Cuatro intenciones de origen y sus cuatro solicitudes `HUMAN_REQUEST` finalizaron en `COST_PROCESSED`. Las solicitudes referenciaron sus orígenes exactos y quedó una sola revisión atribuida a la membresía solicitante. |

La comprobación PostgreSQL autorizada se ejecutó en una transacción
`REPEATABLE READ READ ONLY`. Se obtuvo una coincidencia exacta por marca
en el workspace de prueba, limitada a salientes WhatsApp del mismo día.
Cada revisión referenció tres receipts Meta coherentes con los eventos
`sent`, `delivered` y `read`. En ambos mensajes, los tres receipts
acreditaron `service` y condición gratuita. Quedó una única revisión
vigente de `META_DIRECT` por mensaje, con importe cero y moneda nula,
sin duplicación económica. Ambos mensajes conservaron `READ`. Su última
escritura coincidió con el evento de lectura anterior a la revisión
financiera y se conservaron los timestamps de entrega y lectura.
Los UUID, los receipts y la evidencia detallada quedan en el registro
privado local del checkpoint.

La aceptación de REQ-MSG-001-C-R1-R1 dejó abierta la comprobación del
catálogo público y de un mensaje facturable. Ambos puntos se retomaron en
el cierre de CC-03 del mismo día.

### Cierre operacional de CC-03 del 17 de diciembre de 2026

El operador aceptó CC-03-FIN-RATES-R1/R2 en DEV-LOCAL-R1. El CLI oficial
registró los Fast `1797519600000` y `1797523200000` en ese orden. El
inventario elegible y el tracking reconciliado acreditaron exclusivamente
esos dos comandos. Se verificó la integridad del respaldo previo.
El cotejo físico preservó los 28 UUID, importes, vigencias y fuentes del
catálogo, con 14 versiones en MXN y 14 en USD, cero duplicados y cero
solapamientos de alcance exacto.

La acreditación de InWhats persistió `MXN` a las 13:29:39 CDMX mediante
Meta Graph v25.0 y confirmó la correspondencia con el WABA. La zona
acreditada es `America/Mexico_City` (ID 94). Las versiones públicas para
mercado MX rigen desde `2026-10-01T06:00:00Z`. Las tarjetas MXN y USD se
verificaron como publicaciones independientes en las reproducciones de
Gupshup. Meta respaldó la metodología y la vigencia. USD queda como
referencia pública para cuentas cuya moneda acreditada sea USD.

| Prueba real | Resultado del ciclo automático de las 14:00 CDMX | Evidencia |
| --- | --- | --- |
| Inbound `FIN-R1-INBOUND-171226`, recibido a las 13:39:40 | `META_DIRECT` · `FREE` · importe `0`, moneda y categoría nulas | Recibo inbound autenticado y correlacionado, revisión `28` y una intención en `COST_PROCESSED` |
| Plantilla Marketing, enviada a las 13:36:17 | `META_DIRECT` · `ESTIMATED` · `0.7298 MXN` | Meta confirmó entrega facturable y se conservó `READ`. Una calificación automática, revisión `26`, cuatro intenciones en `COST_PROCESSED` y versión `META-2026-10-01-MX-MXN-MARKETING` |

Cada mensaje tuvo una sola identidad económica y una sola revisión,
vinculada a la intención original de Message. No hubo solicitudes
humanas de actualización para estas dos pruebas. Las comprobaciones
usaron PostgreSQL dedicado en modo `READ ONLY`. La recuperación de WSL
dejó el CRM estable durante 603 segundos consecutivos, con un consumidor
por función, ambos calendarios financieros activos, el túnel Meta
`twenty-dev` operativo y Twilio Voice preservado.

La evidencia local se conserva en los expedientes ignorados
`.cache/cc-03-fin-rates-2026-12-17/`,
`.cache/cc-03-fin-rates-r2-recovery-install-2026-12-17/` y
`.cache/cc-03-fin-rates-r2-recovery-install-2026-12-17/closure/`.
`ddl-installed.json` y `catalog-before.json` / `catalog-after.json`
documentan tracking y catálogo. `closure/cc-03-ciclo-1400.json`
documenta moneda, callbacks, tarifas e intenciones.
`closure/postboot-paired-10min.json` y
`closure/postboot-meta-sanitized.txt` respaldan la recuperación.

#### Limitaciones y pendientes residuales

- **Service facturable.** La derivación está validada en fuente y la
  tarifa pública está publicada. La comprobación con tráfico real queda
  para una oportunidad natural con `billable=true` acreditado por Meta.
- **Utility y Authentication.** Se conservan los tiers publicados y la
  selección requiere evidencia exacta del tramo individual. Pricing
  Analytics aporta datos agregados. Sin tier individual acreditado, el
  resultado permanece `BILLABLE_UNRATED`.
- **Procedencia y conciliación.** El importe de Marketing es una
  estimación de catálogo. Quedan pendientes el costo observado,
  la conciliación con facturación y el cotejo binario con las tarjetas
  descargables de Meta.
- **WhatsApp Twilio.** El workspace carece de esa conexión. Quedan
  pendientes moneda de facturación, fee propio, traslado Meta, cargos
  condicionales de Failed, costos observados y conciliación.
- **Gates y seguimiento.** Siguen pendientes la carga comercial
  representativa, la revisión final de permisos financieros, la
  verificación histórica de «ga», el PDF histórico, el typecheck general
  y el empaquetado completo de producción. El incidente de WSL quedó
  recuperado en DEV-LOCAL-R1, con causa posterior al OOM inicial
  indeterminada. Producción exige sus gates vigentes. CC-04 requiere
  una instrucción posterior al versionado de CC-03.

### Procedimiento de aceptación posterior a un corte autorizado

1. **Ciclo ordinario.** En una conversación de prueba autorizada, enviar
   un mensaje nuevo marcado con un identificador de prueba único. Reservar
   la hora de envío con zona horaria, canal y conversación, y esperar el
   próximo ciclo indicado en Messaging Costs. Consultar el resultado sin
   pulsar «Actualizar estimación» ni «Solicitar actualización de costos».
2. **Solicitud explícita.** Enviar otro mensaje de prueba. Antes del
   próximo ciclo, abrir Messaging Costs con VIEW y MANAGE y acotar por
   fecha, canal, remitente y vínculo de prueba disponibles. Pulsar
   «Solicitar actualización de costos» sólo si la vista acotada muestra
   un mensaje pendiente y corresponde al caso. Esperar el minuto técnico
   y consultar nuevamente la vista.
3. Para la correlación posterior, conservar el UUID exacto de Message de
   la respuesta autorizada de Inbox, o pedir una búsqueda de sólo lectura
   acotada por UUID de conversación, canal, ventana UTC breve y marca de
   prueba. Confirmar una única coincidencia antes de leer por UUID. Con
   autorización focal posterior, cotejar receipt, evidencia, intenciones,
   lease y resultado del worker, revisión y procedencia. Verificar que el
   fingerprint y el historial descartan duplicaciones. Informar el importe
   y la moneda cuando la evidencia los acredite. El operador realiza ambos
   envíos y la solicitud.
