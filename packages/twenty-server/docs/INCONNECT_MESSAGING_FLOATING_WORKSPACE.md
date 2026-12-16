# INCONNECT Messaging · REQ-MSG-002-A

Fuente del 16 de diciembre de 2026 sobre el checkpoint `f5d7d2e4ec`.
El alcance mantiene CC-03 y los gates operativos. REQ-MSG-001-C-R1
permanece pendiente.

## Presentación y continuidad

El layout autenticado monta un solo workspace por pestaña. Su Inbox usa la
página de conversaciones autorizada, filtros de servidor, etiquetas CRM
por lotes, historial paginado y estados de trabajo existentes. La lista
compacta conserva canal y remitente cuando existen en la respuesta de
Channels. Transfiere el mismo nodo React entre el Inbox y el dock con un
portal cuyo destino interno permanece estable. Una sola instancia del
composer conserva el texto, los adjuntos y su carga, los valores de plantilla
y el identificador de la intención activa. La posición del historial usa el
ancla existente para conservar la lectura cuando cambia el tamaño. Cambiar
de conversación mantiene la política de descarte de la intención anterior
de Messaging. El cierre explícito del dock descarta la selección y el
borrador. La navegación del CRM y la minimización conservan la intención
en memoria durante la sesión.

El borde inferior alinea WhatsApp con Voice. En un viewport estrecho con
ambas superficies abiertas, el layout acomoda el dock arriba y el softphone
abajo. Voice conserva su montaje, controles y lifecycle. Los modales usan
la infraestructura existente de Twenty. El dock se abre por acción explícita.
El panel de contexto CRM conserva el enlace autorizado al registro. El
detalle financiero mantiene sus comprobaciones actuales. El tablero y la
gestión de tarifas siguen en sus rutas existentes.

## Autoridad y datos sensibles

El workspace usa la conexión Apollo existente y administra una caché de
Messaging en memoria para cada sesión de la superficie. Cerrar sesión o
cambiar workspace, usuario o Workspace Member retira el workspace anterior
y detiene sus consultas. La pérdida detectada del permiso global retira la
superficie. Una denegación de conversación retira el historial y el composer
de esa selección. Las peticiones cancelables usan los mecanismos existentes
de abort y descarte de respuestas. Una operación enviada al servidor conserva
su resolución y sus reglas de idempotencia en el servidor.

La apertura flotante contextual usa `GET /auth/inconnect-messaging/channels/contextual-conversation`.
La ruta es necesaria porque la acción contextual anterior puede crear y
vincular. Reutiliza el guard humano autenticado, el remitente disponible,
el teléfono primario derivado de metadata viva y el scope central de
Messaging para Send. Su consulta exige el vínculo exacto y rechaza ausencia
o ambigüedad. La resolución usa una transacción PostgreSQL READ ONLY con
instantánea repetible y lecturas de remitente y teléfono sin bloqueo de fila.
La opción existente del Inbox conserva los bloqueos del flujo previo.

## Validación de fuente

Pasaron 108 pruebas de interfaz y 13 de servidor en suites focales con
dobles. Cubren navegación, minimización, restauración, continuidad del
composer, selección desde CRM, invalidaciones simuladas, lectura protegida
y aislamiento de sesión. Las suites reutilizadas de Messaging comprueban
reintentos idempotentes, adjuntos, plantillas, emojis y resolución de
etiquetas CRM por lotes. Pasaron el typecheck focal de Messaging, lint con
tipos, la compilación focal y la compilación de los catálogos de idioma.
El typecheck inicial que incluía el layout reprodujo dos diagnósticos de
SettingsPath financiero del checkpoint. La validación del corte regeneró
las declaraciones y el módulo Types de Twenty Shared en staging con su
build nativo. Los nombres y los permisos ya estaban registrados en fuente.
El typecheck más reciente incluyó layout, Inbox, rutas y pantallas de
finanzas y pasó sin sustituciones de tipos. La API agregada es REST y
no cambia operaciones o esquema GraphQL.

El fixture de navegador con red desactivada comprobó apertura por teclado,
navegación CRM, minimización, restauración y traslado del borrador al Inbox.
Se midieron ambas ventanas sin superposición en escritorio claro
(1366 × 900) y móvil oscuro (390 × 844), a escala 1, con una llamada ficticia.
Las suites de 108 pruebas frontend conservaron su evidencia. Se repitieron
las dos suites de servidor afectadas por el refuerzo de solo lectura.
Pasaron 14 pruebas, el typecheck y el lint focal de servidor.

Un segundo fixture de navegador sin red usó el composer real. Con una
carga sintética pendiente, minimizó, restauró y trasladó la conversación
a Inbox. Conservó texto, archivo e identidad de carga y sólo inició una
carga. Conservó la selección y las variables de plantilla al regresar al
dock. Un reintento explícito de resultado incierto conservó el mismo
clientRequestId y las mismas variables. Se observó una sola suscripción
activa y cero lecturas por la señal simulada mientras estaba minimizada.
No hubo despachos a proveedores. El fixture se comprobó a escala 1.

## Preparación de instalación y rollback

1. Con autorización posterior para DEV-LOCAL-R1, preparar y verificar los
   artefactos de Nest y frontend de la misma revisión. Capturar la identidad
   y ubicación de los artefactos activos como punto de rollback, y comprobar
   que el nuevo build sólo agrega la ruta contextual de lectura a la API.
2. En la ventana aprobada por el operador, promover primero Nest para que
   el GET contextual exista antes de publicar el frontend. Aplicar el
   mecanismo documentado de corte de DEV-LOCAL-R1 y sus verificaciones de
   salud, sesión y denegación. No se requieren migraciones, grants o cambios
   de workers, proveedor y configuración.
3. Verificar el recorrido autorizado del Inbox y del dock en DEV-LOCAL-R1
   con el alcance operativo autorizado para ese corte.
4. Para rollback, restaurar primero el artefacto previo del frontend y
   después el artefacto previo de Nest. Comprobar salud del CRM, acceso al
   Inbox y operación del softphone con los permisos del corte. No hay
   transformación de datos que revertir.

## Ensayo físico de resolución contextual

Se copió el PostgreSQL del ensayo anterior de 001-C a un directorio nuevo
con namespace de red y de montaje aislados. Se sembraron únicamente
fixtures sintéticos antes de la prueba. Se ejecutaron el controlador,
el directorio, Messaging Authorization y el facade Record Access compilados,
con sesión, caché y descifrado de prueba. El endpoint devolvió la
conversación exacta para cada uno de dos remitentes y denegó otro remitente,
otro canal o workspace, registros ajenos, sin vínculo y con teléfono
compartido, así como la falta de permisos de Messaging, Send, objeto,
campo o Record Access. Las huellas de datos de resolución y Outbox
coincidieron. La copia se detuvo y no se ejecutaron migraciones o grants.

## Instalación acreditada en DEV-LOCAL-R1

El corte autorizado terminó el 16 de diciembre de 2026. Quedaron activos
Nest PID 1281410 y Vite PID 1284414 con los artefactos promovidos de
`candidate-98a6_raa`. PostgreSQL 55432, Redis 56379, el worker dedicado,
los proxies de Voice y Meta y el túnel twenty-dev conservaron sus PID.
El runtime se verificó contra los grants existentes. TypeORM descubrió
entidades desde el árbol promovido con billing activo e inactivo, sin
conectar servicios durante esa comprobación.

`/healthz` y `/client-config` respondieron HTTP 200 en 33000 y 33001.
El GET contextual respondió HTTP 403 anónimo directo y por proxy.
La sesión autenticada verificó navegación CRM, Inbox completo, dock
persistente y minimizable, apertura desde el Lead exacto, traslado al Inbox,
Voice disponible, actividad diaria de Messaging Costs y consulta de
Messaging Pricing sin publicar tarifas. La conversación de prueba ya
estaba leída. El corte no hizo llamadas, envíos ni recálculos.

Los preflights solo lectura mostraron cero llamadas, transferencias,
capturas incompatibles, despachos o procesamiento de webhooks. Coincidieron
las huellas antes y después para 56 receipts, 39 eventos, 22 estimaciones,
cero tarifas y evidencia financiera, dos definiciones financieras, ocho
asignaciones, Roles, permisos y tracking. Los builds previos de F3–F10
se cotejaron por hash y siguen disponibles. El rollback automático preparado
restaura frontend y después Nest y vuelve a comprobar salud y conservación.
El operador registró posteriormente la aceptación parcial indicada abajo.

La evidencia privada está en `.cache/inconnect-req-msg-002-a-install/`.
`physical-run-xMbQY4` conserva el ensayo y la parada aislada.
`cut-5yiapxi8` conserva gates, huellas, evidencia del navegador y rollback.
`rollback.py --check` coteja nuevamente los artefactos instalados y los
anteriores en disco.

## Aceptación del operador

**Aceptación parcial del 16 de diciembre de 2026.** El operador confirmó
apertura, minimización, restauración, navegación por el CRM, envío real,
actualización de estados y acceso permanente en la esquina inferior derecha.
La aceptación manual se limita a esos puntos. La recepción minimizada, la
lectura después de restaurar, el traslado del borrador, la apertura desde
un Lead, las pruebas de llamadas y la convivencia durante una llamada
conservan la cobertura específica del corte o de fixtures donde se documenta.

### Guion para verificaciones manuales

1. Con la sesión de prueba autorizada, usa **Abrir WhatsApp flotante**
   desde el layout del CRM. El botón de la bandeja completa abre el mismo
   workspace en modo flotante.
2. Usa **Minimizar WhatsApp** y **Restaurar WhatsApp** en la cabecera.
   Abre un Lead vinculado y pulsa **Abrir en WhatsApp flotante**. Si
   aparecen varios remitentes, elige el remitente de esa conversación.
3. En el dock, pulsa **Abrir en la bandeja completa** para trasladar la
   conversación. Usa **Abrir WhatsApp flotante** para volver. El draft
   actual permanece durante el traslado.
4. Abre **Teléfono** desde la navegación de Twenty para verificar Voice
   junto al dock. Conserva cada superficie en su zona y alterna la vista
   mediante sus controles propios.
5. Con un destino de prueba autorizado, minimiza WhatsApp antes de
   recibir un mensaje. Al restaurarlo, verifica **Sin leer**. Abre la
   conversación visible y comprueba la lectura en Twenty. Las llamadas
   y envíos reales forman parte de la prueba manual del operador.

## REQ-MSG-002-A-R1 · indicadores y accesos permanentes

El punto azul representa al menos una conversación sin leer accesible al
miembro autenticado. Aparece en el botón cerrado, la barra minimizada y la
cabecera expandida. El estado incluye texto accesible en español e inglés.
El acceso se mantiene al navegar por el CRM y se abre por una acción del
usuario. El Inbox completo conserva sus indicadores por conversación.

La operación GraphQL existente `inconnectMessagingConversations` recibe
`workState: UNREAD` y `paging: { first: 1 }`. Solicita únicamente la
presencia de un edge. El SQL vigente aplica workspace, actor, permiso
Messaging, canal, triage y Record Access antes de aplicar `UNREAD` y paginar.
El SQL conserva la semántica de cursor personal, recepción y marcado manual.
La consulta existente ejecuta su conteo interno aunque el cliente sólo pida
la primera página. La petición no itera por canal, remitente o conversación.

El workspace autenticado conserva una sola suscripción de Messaging por
pestaña. Los eventos de creación y actualización de conversación, la
reconexión, la recuperación de foco o visibilidad y los cambios confirmados
de lectura de la propia pestaña invalidan la consulta. Las ráfagas se agrupan
y una generación invalida cualquier respuesta anterior. La consulta se
ejecuta sin caché ni polling. Cerrado o minimizado, el dock suspende las
consultas e invalidaciones de lista e historial y la lectura automática.
Un error transitorio conserva el último resultado confirmado. Una denegación
explícita o un cambio de autoridad conocida retira ese resultado. La sesión
y el workspace delimitan la consulta y su suscripción. Los cambios personales
externos a la pestaña se observan con una revalidación posterior disponible.

Phone y la navegación lateral comparten la comprobación `phone-access` y
la apertura del mismo softphone. El botón compacto sustituye a la ventana
cuando el proveedor permite cerrarla. El launcher sólo presenta la acción
de apertura. El registro, la disponibilidad, el micrófono, el routing y los
controles de llamada conservan el lifecycle de Voice. En escritorio se
reservan anchos según el modo de Voice. En pantallas estrechas se distribuyen
las superficies en vertical cuando hace falta. WhatsApp cerrado o minimizado
queda en la zona inferior y los controles de la llamada siguen accesibles.

### Validación de R1

Pasaron 98 pruebas en tres suites focales con dobles, el formato, el lint con
tipos, el typecheck focal, la compilación de módulos frontend y la de los
catálogos español e inglés. El typecheck reutilizó las declaraciones de
Twenty Shared verificadas para REQ-MSG-002-A. Jest emitió avisos de `act`
por actualizaciones asíncronas de los dobles. La evidencia de fuente se
conserva en `.cache/inconnect-req-msg-002-a-r1/`.

El fixture estático de Chrome, con red desactivada, comprobó 21 estados de
coexistencia a escala 1 en 1366 × 900 claro, 390 × 844 oscuro y 320 × 400
oscuro. Verificó el teclado, los launchers del mismo tamaño, los límites de
ambas superficies y la visibilidad de Contestar y Colgar durante llamadas
simuladas.

### Instalación y rollback de R1

El procedimiento captura la identidad y huellas del frontend de
REQ-MSG-002-A, coteja Twenty UI y Twenty Shared, prepara los catálogos y
promueve únicamente Vite. La API existente cubre R1. El rollback restaura
el frontend previo y comprueba salud, configuración y las rutas de
aplicación. El backend continúa sirviendo el GET contextual de REQ-MSG-002-A.

### Corte de R1 del 16 de diciembre de 2026

El operador aceptó la fuente de R1 sobre `f5d7d2e4ec`. El corte instaló
`candidate-kjof3nui/frontend` en DEV-LOCAL-R1 a las 16:04:05 CDMX.
El proceso Vite `1586329` reemplazó exclusivamente al frontend previo.
Nest, worker, PostgreSQL, Redis, proxies de Meta y Voice y el Named Tunnel
`twenty-dev` conservaron sus PID. El candidato mantuvo la distribución de
Twenty UI que resolvía el artefacto anterior, el mismo Twenty Shared y los
catálogos compilados de español e inglés. El manifiesto contiene 21
diferencias de frontend. El backend, el esquema, GraphQL y los grants
quedaron fuera del delta.

Pasaron `/healthz` y `/client-config` directamente y vía proxy. Las
comprobaciones anónimas de `UNREAD` y `phone-access` denegaron el acceso.
En la sesión real se comprobaron Leads, Inbox completo, el dock y su
minimización, la coexistencia de ambas ventanas, Phone flotante y lateral,
Messaging Costs con actividad diaria, y Messaging Pricing en consulta.
El filtro autorizado `Sin leer` estaba vacío y el punto no aparecía. El
softphone mantuvo Desconectado y Sin conexión al abrir desde ambos accesos
y al navegar, sin solicitud de micrófono. Los dobles aprobados cubren la
ausencia de registros adicionales y el descarte de respuestas al cambiar
autorización, usuario o workspace. La sesión real se conservó.

Los preflights acotados de solo lectura registraron cero llamadas activas,
transferencias, transiciones de grabación, cargas o borradores adjuntos
vigentes, y despachos incompatibles. La huella de estado personal de lectura
coincidió antes y después de abrir y minimizar el dock sin seleccionar una
conversación. No se repitieron las 98 pruebas ni las 21 comprobaciones
visuales. Se revisaron los 14 avisos de `act` de las pruebas ya aprobadas.
Corresponden a resoluciones asíncronas de los dobles fuera del bloque
`act`. Las aserciones de descarte, cierre, reconexión y resultados tardíos
se verificaron en el código y en los resultados registrados. La revisión
no acreditó un defecto que requiriera cambios de fuente.

El conteo interno de `UNREAD` puede evaluar todas las conversaciones
candidatas del alcance autorizado. La página de tamaño uno limita el
resultado, aunque el conteo y sus predicados de canal, Record Access y
estado personal conservan su costo. El trabajo depende del volumen, los
índices y el plan PostgreSQL. La invalidación agrupa ráfagas y mantiene una
consulta en vuelo por ciclo de sesión. El corte no midió planes ni ejecutó
ensayos de carga sobre PostgreSQL operativo.

La evidencia está en `.cache/inconnect-req-msg-002-a-r1-install/`.
`cut-f114ijjh` contiene el resultado, las huellas y el manifiesto de
rollback. Se cotejó el artefacto anterior
`.cache/inconnect-req-msg-002-a-install/candidate-98a6_raa/frontend`.
El guard del corte dispone de rollback automático de Vite durante los
gates. Para una reversión posterior autorizada, ejecutar desde el workspace
el comando siguiente. El cotejo del rollback se realizó sin ejecutar la
reversión.

~~~sh
python3 -B .cache/inconnect-req-msg-002-a-r1-install/cut.py rollback-installed .cache/inconnect-req-msg-002-a-r1-install/cut-f114ijjh
~~~

### Aceptación manual de R1

1. En el CRM, deja WhatsApp cerrado y recibe un mensaje de prueba. Comprueba
   el punto azul en el icono y navega a otro objeto para verificar que sigue.
2. Abre WhatsApp, deja la lista visible y minimízalo. Recibe otro mensaje
   de prueba y verifica el punto en la barra minimizada.
3. Restaura WhatsApp y atiende las conversaciones de prueba desde `Sin leer`.
   Comprueba que el punto desaparece al quedar vacío el filtro.
4. Abre, cierra y vuelve a abrir Phone desde el icono permanente. Abre
   también WhatsApp y verifica que ambos paneles dejan sus controles accesibles.

El 16 de diciembre de 2026 el operador confirmó WhatsApp flotante,
minimización, restauración, envío real, actualización de estados, el
indicador azul, el launcher permanente de Voice y la coexistencia visual
de ambas ventanas. La confirmación del indicador se registra en el alcance
descrito por el operador. Los pasos específicos de recepción con el dock
cerrado o minimizado, limpieza del último sin leer y cambio de autoridad
conservan su cobertura técnica documentada.

## REQ-MSG-002-A-R2 · acción contextual de WhatsApp

La cabecera del registro presenta un único botón **WhatsApp** junto a
**Llamar** cuando esta acción de Voice está disponible. Las acciones
comparten una fila con espacio suficiente y pueden ajustarse en pantallas
estrechas. La ficha permanece abierta al resolver y abrir la conversación.

El botón obtiene los remitentes elegibles del directorio contextual. Con
un remitente resuelve directamente. Con varios solicita una selección
explícita en un diálogo fuera de la cabecera. El GET existente resuelve
solamente una conversación ya vinculada al registro exacto. La petición
conserva el alcance de usuario autenticado, workspace, canal, permisos y
Record Access. Un resultado denegado, ambiguo o ausente muestra un mensaje
sin revelar la causa de autorización. El indicador global conserva su
revalidación autorizada de R1.

La bandeja completa se abre desde la navegación lateral o desde **Abrir en
la bandeja completa** en el dock. La acción de Voice conserva su activación
y su propio softphone.

### Validación focal de R2

Pasaron nueve pruebas focales, el lint con tipos, el formato, el typecheck,
la compilación frontend y la compilación de catálogos. Los dobles cubrieron
apertura exacta con la ficha abierta, uno y varios remitentes, denegación,
vínculo ausente, bandeja completa y continuidad del indicador de R1. El
navegador sin red verificó tres anchos a escala 1, los temas claro y oscuro,
los nombres en español e inglés y la apertura, selección y confirmación por
teclado. La cabecera mantuvo WhatsApp y Llamar en una fila a 1366 y 390 px,
y conservó el acceso a ambas acciones a 320 px.

### Candidato y rollback de R2

El candidato `candidate-0qw4ugfl/frontend` pasó las transformaciones
de Vite en staging. Contiene tres diferencias de frontend frente a R1.
Reutiliza Twenty UI, Twenty Shared y los catálogos aprobados. El preflight
en DEV-LOCAL-R1 acreditó salud y configuración directa y por proxy,
denegación anónima y cero operaciones incompatibles con un corte.
Se cotejaron 9456 archivos del frontend R1 que sirve de rollback.
El preflight inicial encontró la conversación de prueba sin leer. El
operador autorizó la lectura normal de esa conversación al reanudar el
corte.

### Corte de R2 del 16 de diciembre de 2026

El corte terminó a las 16:41:12 CDMX. Vite sirve
`candidate-0qw4ugfl/frontend` con PID `1704140`. Se verificaron las
huellas aprobadas del candidato y se reutilizó la evidencia de fuente.
Nest, worker, PostgreSQL, Redis, los proxies y `twenty-dev` conservaron
sus PID. `/healthz` y `/client-config` devolvieron HTTP 200 directo y vía
proxy. La petición contextual anónima devolvió HTTP 403 en ambas vías.

Al revalidar en la sesión autenticada, la conversación exacta figuraba
sin leer. Antes del corte se abrió únicamente esa conversación con la
autorización del operador y el mecanismo normal de lectura. Su acción
pasó a **Marcar como no leído**. En R2 se comprobó una sola acción
**WhatsApp** junto a **Llamar**. El dock abrió la conversación sin
navegar fuera de la ficha. El traslado a Inbox conservó el identificador
exacto y la conversación seguía leída.

Las consultas de control fueron de solo lectura. Entre el inicio y el
fin del corte coincidió la huella del estado de lectura. No se registró
actividad incompatible de llamadas, transferencias, adjuntos ni envíos.
La evidencia de la reanudación está en
`.cache/inconnect-req-msg-002-a-r2-install/cut-z3id6ef7/`.
El manifiesto de rollback conserva el frontend R1
`candidate-kjof3nui/frontend`. Para revertir con autorización posterior:

~~~sh
python3 -B .cache/inconnect-req-msg-002-a-r2-install/cut.py rollback-installed .cache/inconnect-req-msg-002-a-r2-install/cut-z3id6ef7
~~~

El inventario de checkpoint A, R1 y R2 está en
`.cache/inconnect-req-msg-002-a-r2/CHECKPOINT.md`. Incluye la lista cerrada
de rutas, las huellas SHA-256, las exclusiones y los comandos para el operador.

[Operación y upgrades](INCONNECT_OPERATIONS_AND_UPGRADES.md) ·
[Autoridad](INCONNECT_MESSAGING_AUTHORITY_CONTRACT.md) ·
[Estado y realtime](INCONNECT_MESSAGING_WORK_STATE_CONTRACT.md) ·
[Contexto CRM](INCONNECT_MESSAGING_CRM_CONTEXT_CONTRACT.md) ·
[Entrega e idempotencia](INCONNECT_MESSAGING_DELIVERY_CONTRACT.md)
