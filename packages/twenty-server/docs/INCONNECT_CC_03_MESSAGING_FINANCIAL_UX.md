# CC-03 · Consolidación de Messaging y Finanzas F3–F10

16 de diciembre de 2026 · DEV-LOCAL-R1 · instalación acreditada

## Aceptación de la versión instalada

El operador confirmó acceso normal al CRM, Emoji Picker, selector de canal
y el nombre del registro CRM vinculado en las tarjetas. Los permisos
financieros son configurables en Roles personalizados. El Role Admin
nativo mantiene la protección del sistema. Voice Test está asignado a
Supervisor INCONNECT con los permisos financieros. Confirmó acceso al
detalle de costos de Messaging, a Messaging Costs y a Messaging Pricing,
y completó recálculos manuales por lotes e individuales.

La conversación mostraba 27 mensajes elegibles, dos con evidencia de
precios, dos gratuitos confirmados, cero facturables confirmados, 25 sin
evidencia, dos con estimación completa y seis pendientes de cálculo.
La cobertura estimada fue 2/27 y la observada 0/27. Estas cifras reflejan
la sesión del operador sobre 001-C. La aceptación financiera sigue siendo
funcional parcial. [Estado canónico](INCONNECT_PROJECT_STATUS.md)

## Cambios en fuente

| Fase | Implementación y decisiones |
| --- | --- |
| F3 | Acción «Abrir {objeto}» en el contexto CRM dentro de una pestaña nueva. Construye la ruta nativa con los identificadores ya autorizados y la metadata actual. Invalida el destino cuando cambia la sesión o la autorización conocida. |
| F4 | Selector adaptable de dos paneles, catálogo y vista previa con variables, búsqueda local por nombre o cuerpo, filtro de idioma y acciones persistentes. El DTO vigente solo acredita nombre, idioma, texto e identidad opaca. El filtro por categoría queda pendiente de una categoría estructurada disponible en el catálogo autorizado. |
| F5 | Diálogo de conversación con subtotales conocidos, cobertura y advertencia de parcialidad. Los indicadores técnicos se abren en una sección avanzada. El recálculo manual mantiene su límite de 20. |
| F6 | Acción compacta junto a la hora del mensaje. El diálogo distingue la calificación, el monto estimado, el observado y el conciliado. Se carga un lote de hasta 50 mensajes para los indicadores y el detalle se consulta al abrirlo. |
| F7 | Catálogos Lingui de inglés y español para 364 mensajes del Inbox, filtros, contexto, plantillas, finanzas, tarifas, permisos y estados. Se conservan los nombres configurados y el contenido original de proveedor. |
| F8 | KPIs, subtotales exactos por moneda, cobertura de evidencia y de estimaciones, actividad diaria con gráfico de Twenty y tabla, y desglose por categoría y componente. Los accesos rápidos de 7, 30 y 90 días usan el día calendario de la zona elegida. La búsqueda de candidatos CRM disponible pertenece a triage sobre una conversación sin vincular. El tablero mantiene un filtro acotado por el par de UUID exactos y su SQL conserva el ámbito autorizado. |
| F9 | Formularios con campos principales y avanzados, selectores para dimensiones acreditadas, ayuda contractual, fuente documental y validación del decimal. El catálogo muestra proveedor, fuente, importe y vigencia. Publicación y revisión siguen siendo altas explícitas que conservan el historial. |
| F10 | Se muestra el cero sin moneda en el componente gratuito acreditado y su desglose por categoría. La agregación monetaria continúa agrupada por moneda. Los importes desconocidos y observados o conciliados permanecen diferenciados. |

Se reutilizan los tokens de Twenty y sus superficies de diálogo. El
encierro de foco se activa para estos diálogos a través de una opción
del componente nativo. Las transacciones, los datos del composer
y los estados de trabajo del Inbox conservan sus entradas originales.

## Investigación F10

La evidencia histórica de 001-A documenta tres observaciones Meta del
mensaje saliente de las 16:15:04 CDMX, `PMP / service /
free_customer_service / free_tier` y `billable=false`. El cálculo puro
del build anterior de 001-B produjo un cero en memoria. En ese momento
todavía no había una estimación persistida para ese mensaje.
[Pricing histórico](INCONNECT_MESSAGING_PRICING_EVIDENCE.md#verificación-operacional-de-pricing-real)
· [Contrato financiero](INCONNECT_MESSAGING_COST_ACCOUNTING.md)

La consulta focal ejecutada en DEV-LOCAL-R1, puerto 55432, fue
`READ ONLY` con timeout de conexión, consulta y proceso. Buscó el cuerpo
literal `ga` dentro del segundo local indicado y devolvió cero
coincidencias. El resultado deja sin verificar la revisión persistida,
su importe y su moneda. La revisión automática rechazó una segunda
variante basada solo en el timestamp histórico a microsegundos por no
acotar también por el cuerpo del mensaje. Ninguna escritura ni recálculo
se ejecutó.

En fuente se acreditaron dos omisiones distintas. El detalle ocultaba un
importe cuando faltaba la moneda. El SQL del grupo de categoría descartaba
ese importe aunque el motor admite guardar `FREE` con monto exacto cero y
moneda nula. El DTO ya tiene campos independientes para importe y moneda.
La corrección conserva el cero sólo para la estimación `FREE` vigente
dentro de ese grupo. La evidencia de gratuidad por sí sola puede seguir
teniendo importe nulo. Un cero conciliado requiere su propia evidencia
y moneda. El subtotal parcial sólo cubre los importes conocidos y nunca
combina monedas. Se mantiene el denominador de mensajes elegibles.

## Autorización

El destino CRM se construye únicamente para el vínculo autorizado que
devuelve la consulta de contexto. Se preservan las verificaciones de
workspace, conversación, canal, permisos OSS y Record Access. La ficha
CRM vuelve a autorizar la lectura y edición en sus entradas nativas.
Las respuestas atrasadas se descartan en contexto y plantillas. El catálogo
de plantillas conserva aprobación, transporte autorizado y revalidación
al enviar.

El servidor conserva sus filtros antes de agregar. El Inbox sólo solicita
costos con Messaging y View. El recálculo individual o por lote requiere
View, Manage y el acceso actual al registro. Pricing conserva el permiso
administrativo explícito de gestión. Los formularios sólo inician escrituras
mediante acciones de confirmación del usuario.

## Archivos

- Contexto y composer en `packages/twenty-front/src/modules/inconnect-messaging`, incluidos el selector de plantillas, estilos, hook de contexto y pruebas.
- Inbox y costos en `InconnectMessagingConversationView.tsx`, `InconnectMessagingMessageBubble.tsx`, `components/financial/` y `utils/messagingFinancialAmounts.ts`.
- Tablero y tarifas en `packages/twenty-front/src/pages/settings/messaging/`.
- Foco de diálogos en `packages/twenty-front/src/modules/ui/layout/modal/` y `packages/twenty-ui/src/surfaces/Modal/`.
- Catálogos de origen `packages/twenty-front/src/locales/en.po` y `es-ES.po`.
- Agregación de categoría y fixture SQL en `packages/twenty-server/src/modules/inconnect-messaging/accounting/`.
- Contratos de contexto, entrega y contabilidad, backlog, operaciones y estado canónico.

## Pruebas y evidencia visual

| Comprobación | Resultado |
| --- | --- |
| Jest frontend | 78 pruebas en seis suites. Incluyen navegación CRM, denegación, catálogo de 100 plantillas, descartar resultados obsoletos, conservar el borrador, comportamiento financiero, filtros, tarifas y español compilado. |
| Jest servidor | 22 pruebas en tres suites. Cubren contrato de contexto autorizado, permisos, proyección financiera y filtro de costos en SQL con fixtures. |
| Formato, lint y tipos | Prettier y lint focales. Typecheck acotado a las dependencias de las superficies modificadas. |
| Lingui y GraphQL | Catálogos inglés/español compilados. Codegen financiero offline coincide byte por byte con el documento generado existente. La forma pública de GraphQL se conserva. |
| Compilación | SWC focal y Vite de la página estática de fixtures. El paquete completo de instalación queda para el corte autorizado. |

La evidencia técnica está en `.cache/inconnect-cc03-f3-f10/`. Contiene
comandos, hashes de entrada, salidas, códigos de regreso, resultados Jest y
recursos antes y después. Los chequeos de integridad de Git se ejecutaron
en lectura sobre el worktree acumulado. La compilación no instala los
artefactos.

Se guardaron cuatro capturas de Chrome sobre una página estática en
español. El selector de 100 plantillas se probó a 1366 × 900 en tema oscuro
y a 390 × 844 en tema claro. El resumen de costos se probó en los mismos
tamaños con los temas invertidos. En las cuatro capturas se verificó escala
1, botones visibles, ausencia de desborde horizontal, Tab dentro del
diálogo y cierre por Escape. Se comprobó que el desplazamiento del
catálogo no mueve el pie. Los nombres y montos de las capturas son
ficticios. El [recorrido en DEV-LOCAL-R1](#instalación-acreditada-en-dev-local-r1)
corresponde al corte posterior.

## Instalación y rollback

Procedimiento del corte autorizado y referencia para un rollback posterior. Agrupa
Nest, frontend, Twenty UI y catálogos como una sola versión de aplicación.
Se reutilizan las tablas, permisos, grants y definiciones de 001-C.

1. Inventariar el punto de partida activo, incluyendo 001-C, reparación
   TypeORM y F2. Registrar entradas, hashes y artefactos del Nest y
   frontend actuales, además de la identidad del rollback anterior.
   Conservar las copias anteriores y reservar un rollback independiente
   para este corte. Registrar con las lecturas autorizadas para esa
   intervención las huellas de receipts, eventos y de las tres tablas
   financieras. Conservar las asignaciones y definiciones existentes.
2. Preparar en staging los artefactos concordantes de la misma fuente y
   lockfile. Compilar Twenty UI antes de ensamblar el frontend. Incluir
   ambos catálogos compilados y la misma versión de operaciones GraphQL.
   Registrar hashes del árbol Nest, sourcemaps, frontend y manifest. El
   descubrimiento TypeORM debe partir del DataSource del árbol que se
   pondrá activo. Acreditar offline la identidad de las entidades
   descubiertas, incluida `KeyValuePairEntity`, con billing habilitado y
   deshabilitado. Confirmar que 001-C y F2 están incluidos en la imagen.
3. Con autorización de corte, verificar salud base y ausencia de
   operaciones pendientes. Aplicar juntos Nest y frontend mediante el
   procedimiento local de promoción con rollback preparado. El worker,
   PostgreSQL, Redis, proveedores, proxies y túneles conservan su
   configuración. Este corte de aplicación no necesita Fast Commands,
   DDL, migraciones o grants. Mantener acceso de rollback disponible
   durante toda la verificación.
4. Exigir HTTP 200 para `/healthz` y `/client-config` en Nest directo y
   vía proxy. Validar el contenido de la configuración de cliente, la
   metadata GraphQL y la denegación anónima en las rutas protegidas.
   Abrir el CRM con una sesión real autorizada, comprobar Inbox, registro
   CRM en otra pestaña sin perder el borrador, costos con View y sin
   controles Manage, costos con View + Manage y acceso a tarifas. Verificar
   teclado, Escape, zoom 100 %, temas claro y oscuro y un viewport
   estrecho. Los recálculos y tarifas requieren su propia autorización.
   Cotejar las huellas de datos y los artefactos de rollback. El acceso,
   salud y artefactos concordantes son condiciones de aceptación del
   corte.
5. Ante una discrepancia, restaurar juntos los artefactos anteriores
   comprobados de Nest y frontend. Mantener las tablas de 001-C, sus
   datos, el historial e inventario de corte. Volver a comprobar ambas
   rutas directas y vía proxy, una sesión real y la conservación de
   huellas. Preservar el rollback anterior y registrar manifest, motivo
   y resultado del retroceso.

001-C-R1 sigue pendiente para la automatización durable del cálculo.
CC-04 y los gates físicos históricos conservan su estado.

## Aceptación visual por el operador

El 16 de diciembre de 2026 el operador aceptó visualmente F3–F10 en las
superficies probadas de DEV-LOCAL-R1. El recorrido autenticado acreditó
Messaging, apertura del Lead vinculado en otra pestaña, modal de costos,
tablero con actividad diaria y catálogo de tarifas. La evidencia con
fixtures del selector de plantillas y el resumen financiero conserva
sus condiciones de prueba documentadas.

La aceptación financiera es funcional parcial. Quedan pendientes
REQ-MSG-001-C-R1, tarifas comerciales reales, validación de mensajes
facturables, conciliación financiera, verificación exacta de la estimación
de «ga», typecheck general, empaquetado completo de producción, revisión
final de permisos financieros y REQ-MSG-002. CC-03 permanece abierto.

Para repetir el recorrido, usar la sesión autorizada de Supervisor
INCONNECT y una conversación de prueba ya leída a zoom 100 %.

| Fase | Qué comprobar |
| --- | --- |
| F3 | Abrir el Lead desde Contexto CRM. Verificar que se abre la ficha correcta en otra pestaña y que el chat y el borrador siguen en la original. |
| F4 | Si la lectura del catálogo del proveedor está autorizada para esa sesión de aceptación, abrir el selector, buscar texto y filtrar por idioma, revisar la vista previa y cerrar con Escape o Cancelar. La categoría requiere metadata estructurada. Durante un corte sin llamadas a proveedores, usar los fixtures aprobados. |
| F5–F6 | Abrir los costos con el botón de la cabecera y expandir detalles avanzados. Cerrar, abrir el indicador de un mensaje y verificar que el chat conserva su espacio y posición. |
| F7 | Usar los locales ya disponibles en la sesión de prueba para comprobar el texto en español e inglés. Los nombres de objetos, registros y plantillas conservan su nombre de origen. |
| F8 | Abrir Costos de Mensajería. Revisar actividad, cobertura y monedas, y aplicar uno de los periodos rápidos. El filtro CRM usa el par exacto objeto/registro. |
| F9 | Abrir Tarifas de Mensajería, seleccionar una conexión y examinar el catálogo y los campos básicos y avanzados. Cancelar el formulario sin publicar. |
| F10 | Comparar en fixtures un componente gratuito sin estimación, uno con cero estimado sin moneda y uno con importe desconocido. Revisar que los subtotales parciales no sumen monedas distintas. |

## Cómo obtener el UUID de «ga»

En Messaging, con el usuario autorizado, abrir la conversación de prueba
ya identificada y localizar visualmente la burbuja saliente exacta. Usar
**Inspeccionar** sobre esa burbuja y subir en el árbol de Elementos hasta
el contenedor con el atributo `data-message-id`. Copiar sólo el UUID de
ese atributo. Confirmar que el contenedor incluye el texto exacto y que
la burbuja es saliente. La hora visible sirve como corroboración.

Como alternativa, inspeccionar la respuesta ya obtenida por
`InconnectMessagingMessages` en la pestaña Red del navegador autorizado.
El `edges[].node.id` del nodo de esa misma burbuja es el identificador.
No copiar cookies, tokens, cuerpos de otros mensajes ni un HAR completo.
Conservar la referencia de forma privada. La revisión persistida, el
importe y la moneda requieren autorización adicional para una consulta
SQL focal por ese UUID.

## Ensayo físico y primer intento de corte

El ensayo focal leyó los fixtures ya persistidos de 001-C en una copia
desechable de PostgreSQL con el namespace de red aislado y las
transacciones en solo lectura. El SQL candidato conservó el cero
estimado sin moneda, el importe desconocido, los decimales separados por
moneda, el subtotal parcial y el filtro CRM autorizado. La copia se
detuvo al terminar. No se repitieron las 100 pruebas focales.

El primer corte pasó /healthz, /client-config y GraphQL directo y vía
proxy. Cargó Messaging, el resumen de conversación y la ficha Lead
correcta desde otra pestaña. El dashboard falló cuando los datos de varios
días montaron el gráfico nativo. Settings omitía el contexto de instancia
que requiere el gráfico. El controlador restauró primero Vite F2 y luego
Nest F2. El primer sondeo de Nest agotó su plazo durante el arranque.
La comprobación posterior confirmó ambos builds F2, acceso autenticado al
CRM y las huellas intactas de datos, roles, asignaciones y tracking.

Se añadió el contexto de instancia de Twenty al gráfico con un
identificador por montaje. Una regresión de dos días comprobó que el
dashboard llega al gráfico con el estado de instancia disponible.
Pasaron el typecheck y el lint acotados y la transformación Vite
de la corrección. El backend y el SQL del ensayo focal son los mismos.

## Instalación acreditada en DEV-LOCAL-R1

El segundo corte terminó con Nest en 33000, PID 655536, y Vite de
desarrollo con frontend congelado en 33001, PID 655569. Se promovió
únicamente la proyección SQL de Nest con su sourcemap, junto con el
frontend, Twenty UI y los catálogos concordantes. El esquema y los grants
existentes sirvieron para el corte. PostgreSQL 55432, Redis, los proxies
Meta y Voice, el worker y el túnel twenty-dev conservaron sus procesos.

- **Salud y esquema.** /healthz y /client-config devolvieron 200 directo
  y vía proxy. La configuración coincidió con la línea base y TypeORM
  descubrió las entidades desde el árbol preparado. GraphQL reconoció
  contexto, nombres F2, tablero y tarifas y denegó las lecturas anónimas.
- **Navegador autenticado.** Cargaron Messaging, el Lead vinculado en
  otra pestaña, el modal de costos, el tablero corregido con actividad
  diaria y el catálogo para la conexión de prueba. El composer
  permaneció en la pestaña original. La cobertura estimada seguía en
  2/27. El catálogo carecía de versiones publicadas.
- **Conservación.** Las huellas solo lectura coincidieron antes y después
  para Roles y asignaciones, definiciones, tracking, 49 WebhookReceipt,
  33 ProviderStatusEvent, 21 estimaciones, cero tarifas y cero filas
  de evidencia financiera individual o agregada. Se conservaron las
  ocho asignaciones financieras. No hubo escrituras de instalación,
  cambios de permisos, recálculos, publicaciones ni envíos de prueba.
- **Rollback y límites.** Se verificaron en disco los builds F2 de
  frontend y Nest con la reparación TypeORM. La herramienta privada
  `.cache/inconnect-cc03-install/rollback.py --check` valida sus huellas
  sin acciones operativas. El modo `--apply` requiere la autorización del
  rollback posterior y sigue el orden frontend, Nest y verificación.
  Se conserva el rollback anterior de 001-C. La vía Vite de desarrollo
  puede necesitar calentamiento de caché y no representa un paquete
  de producción. El typecheck general sigue pendiente.

La evidencia privada del corte queda en `.cache/inconnect-cc03-install/`.
Incluye `artifacts-r2-ready.json`, `result-r2.json`,
`snapshot-r2-confirmed.json`, `rollback-recheck.json`, hashes de los
artefactos y la regresión focal del dashboard. La consulta por UUID de
«ga» queda pendiente de autorización focal. 001-C-R1 y CC-04 no se
iniciaron.
