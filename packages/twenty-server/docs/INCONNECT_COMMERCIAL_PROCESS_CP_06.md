# CP-06 — Requisitos de contacto V1

## Configuración desde Twenty

1. Con una sesión humana con permiso **Modelo de datos**, abre **Settings →
   Data Model → Lead → Commercial Process → Requisitos de contacto**.
2. Marca **Exigir contacto antes de salir de una etapa**. Selecciona
   **Pendiente de contactar**, el campo **Fuente de Leads** y **Phone**.
3. Selecciona las opciones exentas disponibles. Las opciones solicitadas son
   **Externo - Referido**, **WhatsApp Getnet**, **BD Externa** y **WA_Getnet**.
   La consulta del 4 de diciembre de 2026 en DEV-LOCAL-R1 encontró
   **Meta**, **WhatsApp** y **Externo - Referido** como las tres opciones
   actuales de ese campo. Solo **Externo - Referido** coincide con lo
   solicitado. La opción **WhatsApp** tiene su propia identidad y no es
   equivalente a **WhatsApp Getnet** ni a **WA_Getnet**.
4. Usa 10 segundos para una llamada larga, una larga o dos cortas.
   Activa las dos excepciones si corresponden. La excepción Folio usa el
   objeto y la relación seleccionados en el proceso.
5. Después de validar la configuración, pulsa **Publicar**. Para desactivar
   solo el requisito, desmarca su casilla y vuelve a publicar. Si la
   configuración se completa, Twenty conserva sus parámetros al desactivarla.
   Si una referencia dejó de existir, se puede publicar la desactivación
   sin esos parámetros. **Desactivar** en la sección principal retira
   todo el proceso CP-04.

La instalación inicial del 4 de diciembre dejó pendiente la publicación
de la regla de Lead. La definición opcional se guarda en el JSON que usa
CP-04 y comparte su revisión
de publicación. Las definiciones previas siguen siendo válidas. La publicación
valida los IDs de campo y de opción activos en el objeto correcto, los tipos
SELECT y PHONES, las opciones sin ambigüedad y los enteros positivos. Se usa
el ID de cada opción, incluso cuando cambia su etiqueta. Los endpoints y
los tipos GraphQL existentes conservan su firma. El cambio no requiere DDL
ni un comando de actualización.

## Cuándo se permite la transición

Solo se comprueba al **salir de la etapa de origen configurada**, incluido
el cambio directo a Concretado y el descarte. Cambiar solo la Fase, reactivar
desde otra etapa y editar campos ajenos mantienen los controles de CP-04.
La salida se permite cuando se cumple cualquiera de las condiciones.

| Condición | Evidencia |
| --- | --- |
| Llamadas largas o cortas | Una fila durable por llamada lógica del Lead exacto. Cuenta todo el historial entrante y saliente. Se reutiliza la clasificación CP-05 de intento comercial y duración confirmada. El umbral es inclusivo para las largas. Los intentos reales finalizados con cero confirmado cuentan como cortos. Llamadas activas o con duración desconocida quedan fuera de ambas categorías. |
| Fuente exenta | Opción SELECT persistida antes de la transición y vinculada por una clave de opción estable. Los valores del formulario sirven para la escritura autorizada, no como evidencia de este requisito. |
| Folio existente | Folio persistido y vigente cuyo vínculo apunta al Lead exacto. Número no vacío y conforme a la validación de texto CP-01 configurada en Número Folio. En DEV-LOCAL-R1 el patrón vigente es `^(ISO\|INC)-[0-9]{6}$`. El Folio del mismo intento de concretar se crea después de la comprobación y no satisface la excepción. |
| Teléfono corto | Primario del campo PHONES configurado. Un número mexicano reconocible de uno a nueve dígitos nacionales, sin el `+52` explícito, con metadatos de país y prefijo ausentes o congruentes con México. El código de llamada independiente de PHONES no se concatena al evaluar su longitud. |

El primario vacío, nulo o compuesto solo por presentación no exime. Se
aceptan espacios, guiones y paréntesis completos de presentación. Ante un
país extranjero, un prefijo distinto a `+52`, incoherencia entre el primario
y su metadata, extensiones, texto o un formato sin interpretación inequívoca,
el teléfono no exime. Se descartan las secuencias nacionales que empiezan
con cero, que pueden representar códigos de marcación. Se consulta primero
la función F13 de identidad canónica, que reconoce los números válidos y
la forma mexicana histórica `+521` completa. Los formatos históricos
completos de 10 o más dígitos no pasan por la excepción de número corto.
El prefijo `52` sin signo dentro de un valor truncado no se elimina.
Los teléfonos secundarios no participan en V1.

Un usuario que tenga permiso y alcance para editar el Lead puede guardar
por separado un cambio de Fuente o Phone. La transición posterior evalúa
ese nuevo valor persistido. CP-06 conserva los permisos de edición y la
validación de campo existentes. La regla mide el estado actual, sin una
política adicional de procedencia o antigüedad de esos dos campos.

## Autoridad y concurrencia

- La transacción CP-04 autoriza y bloquea el Lead con el repositorio
  existente. Revalida la versión del Lead y las revisiones del proceso y las
  reglas de campo. Lee la configuración y metadata vigentes y mantiene un
  bloqueo compartido sobre las filas de configuración y metadata mientras
  se confirma. La publicación concurrente usa la revisión esperada.
- CP-06 lee la evidencia del Lead ya bloqueado, antes de Common Create, del
  recibo y de Common Update. Si el requisito depende de un Folio o de llamadas
  terminadas, esas filas se leen con bloqueo compartido dentro de la
  transacción. El alcance del criterio usa la identidad exacta de workspace,
  objeto y registro. Los errores no satisfacen la condición.
- La lectura interna solo aporta un resultado comercial. La respuesta
  humana no identifica el Folio, la Fuente, el teléfono ni la llamada
  que permitió el cambio. Para mostrar contadores, el estado vuelve a
  aplicar la autoridad actual de historial de Voice en SQL, incluida la
  visibilidad que depende de participación. Las cifras describen únicamente
  llamadas visibles y pueden ser un subconjunto de la evidencia interna.
- La escritura sigue usando Common ORM con los permisos, Record Access,
  Owner Integrity y eventos de CP-04. El trigger publicado exige el recibo
  del mismo registro y transacción para modificar Etapa o Fase. Una
  actualización directa, incluso si también cambia Fuente o Phone, no
  puede generar ese recibo. El alcance cubre los caminos que escriben sobre
  la fila protegida, incluidos GraphQL, REST, tabla, Kanban, UpdateMany, la
  rama UPDATE de un upsert, importación y workflow. El INSERT ordinario
  sigue la política de CI-01. Con CP-06 activo, el default de Etapa debe
  corresponder al origen publicado. Las excepciones se comprueban al
  confirmar la transición.
  [Contrato de alta ordinaria](INCONNECT_CREATE_INTEGRITY_CI_01.md)
- Un intento bloqueado no crea Folio, recibo, historial ni evento. El
  Folio, el Lead y el historial de éxito conservan la atomicidad de CP-04.
  Repetir un intento confirmado devuelve el recibo original si se conserva
  la autorización y la misma identidad y contenido. Un intento sin recibo
  se vuelve a comprobar.

## Probar desde la ficha

En un Lead sintético en la etapa de origen, abre **Cambiar etapa y fase**,
selecciona un destino y una fase. Con evidencia insuficiente, el modal
muestra el requisito y bloquea el botón de confirmar. Con acceso al historial
Voice, muestra los intentos visibles, y avisa si alguno sigue en curso o sin
duración confirmada. **Actualizar comprobación** consulta el servidor
sin recargar la ficha. Una vista previa favorable no sustituye la nueva
validación al confirmar. Para una prueba de servidor, usar fixtures de
Voice o un Folio válido existente. Conservar las demás reglas del proceso
al probar descarte, fase y Concretado.

## Evidencia

- Instalado el 4 de diciembre de 2026 en DEV-LOCAL-R1. Se reconstruyó el
  backend y se instaló el conjunto de módulos compilados de CP-06 sobre
  los recursos estáticos del runtime previo. Un primer candidato no incluía
  un recurso estático de Nest. Se recuperó el build anterior antes de
  instalar el candidato corregido. Nest y su proxy Vite respondieron
  `200` y se verificó la misma huella de los procesos publicados. Vite
  sirvió los componentes del modal y de Settings.
- Se validó la metadata del proceso activo y la disponibilidad de las
  opciones de fuente en PostgreSQL dedicado, en solo lectura.
- La API con una sesión administrativa existente confirmó que CP-06
  sigue sin publicar y que un Lead inexistente no entrega estado. Rechazó
  una publicación anónima y también una definición incompleta en una
  sesión con permiso administrativo, sin modificar el proceso.
- Pasaron 52 pruebas focalizadas de servidor y ocho de frontend. Las
  pruebas de transición verificaron el rechazo antes de las escrituras en
  los destinos normal, Concretado y Descartado, una fase compatible sin
  cambio de etapa, reactivación, revisión vencida y el orden de creación
  de Folio y guardado del Lead cuando se permite la salida.
- TypeScript de frontend y la comprobación acotada a los 12 archivos
  de servidor de CP-06 pasaron. La comprobación completa de tipos
  de servidor quedó sin acreditar al alcanzar el límite de memoria.
- La prueba física de la función de evidencia y el guard existente ejecutó
  26 comprobaciones con llamadas, Leads y Folios sintéticos. Cubrió cero,
  nueve y diez segundos, intentos mixtos, histórico, duración desconocida,
  llamada activa, legs de Conference, fuente exenta y no exenta, teléfono,
  Folios y una actualización directa con Fuente y Phone simultáneos.
  El rollback retiró los fixtures y se verificó la misma definición y
  revisión del proceso publicado antes y después.
- La aceptación física con sesión limitada requiere una credencial válida
  y autorizada. La cifra de la prueba de evidencia no acredita por sí sola
  un recorrido del modal en navegador ni la ejecución independiente de
  cada superficie alternativa.

## CP-06 R1 · Recuperación del estado comercial

El 7 de diciembre, la consulta de configuración devolvió la revisión 11
publicada, con Contact Requirements activo y los umbrales de 10 segundos,
una larga o dos cortas. En la misma sesión administrativa, la consulta
`inconnectCommercialRecordState` devolvió `INTERNAL_SERVER_ERROR` para
cuatro Leads y el mensaje `Request constructor: 1 argument required, but 0
found.` El panel muestra **Commercial process is unavailable for this
record.** cuando esa consulta falla y no tiene estado disponible.

CP-06 introdujo el argumento decorado `@Context('req') request: Request`.
En el build SWC, su metadato de parámetro se resolvía al `Request` global
de Fetch en Node. `ResolverValidationPipe` delegaba en `plainToInstance`,
que intentaba crear ese constructor sin los argumentos que requiere.
El error ocurría antes de entrar al resolver y de evaluar permisos, Lead,
metadata comercial o llamadas.

R1 declara el contexto GraphQL como un objeto estructural y pasa su
request autenticado existente al servicio. La validación de argumentos,
el guard y la autoridad de CP-04 y Voice conservan sus contratos. Se
instaló únicamente el resolver recompilado sobre el build dedicado. Nest
y el proxy Vite devolvieron `200`, y los cuatro Leads de la muestra
volvieron a entregar estado. Un ID inexistente siguió devolviendo
`NOT_FOUND`. Se verificó la misma huella de la publicación antes y
después del reinicio. No se ejecutó una migración.

| Comprobación en DEV-LOCAL-R1 | Resultado |
| --- | --- |
| Meta y WhatsApp en Pendiente de contactar sin evidencia | Ambos rechazos con `INCONNECT_COMMERCIAL_CONTACT_REQUIRED`. Se conservaron Etapa, Fase, versión e historial. |
| Externo - Referido | Se verificó como fuente exenta de la publicación vigente. Salida e historial confirmados sin llamadas. |
| Meta con una llamada de 10 segundos | Una llamada sintética finalizada y confirmada habilitó la transición y generó una sola entrada de historial. |
| Otros cambios comerciales | Salida entre otras etapas sin exención, descarte con campos requeridos y reactivación. La actualización directa de Etapa por GraphQL siguió rechazada. |
| Limpieza | Se retiraron los tres Leads sintéticos, su llamada y sus recibos. Se verificó que la configuración publicada conservó su definición y revisión. |

Ocho pruebas focalizadas de servidor cubrieron el metadato del resolver
y la transición. Seis pruebas de frontend cubrieron la ficha y el modal.
Se verificó en el renderizado automatizado que el mensaje explica las
alternativas de una llamada larga de al menos 10 segundos o dos cortas,
el guardado queda deshabilitado y la comprobación puede actualizarse
desde el modal. El operador confirmó personalmente en navegador el
7 de diciembre que el proceso volvió a mostrarse y bloqueó el cambio de
etapa de un Lead de Meta sin llamadas ni excepciones. Esa aceptación
visual cubre el bloqueo y el panel. El 8 de diciembre el operador confirmó
que una llamada saliente real de 12 segundos satisfizo CP-06 en
un Lead del piloto y permitió el cambio a Contactado. La sesión limitada
sigue pendiente. Ese mismo día se
confirmó que las dos reservas salientes canceladas del día anterior
no tenían rama de destino ni duración confirmada. La autoridad compartida
las excluye de CP-05 y del requisito de CP-06.
La etapa de origen publicada tenía una sola Fase compatible. El cambio
de solo Fase con múltiples opciones está cubierto por prueba de fuente.
[Incidente de Voice](INCONNECT_VOICE_INCIDENT_2026-12-07.md)

## Excepción por Folio existente

La comprobación del 8 de diciembre en DEV-LOCAL-R1 confirmó que un
Folio creado manualmente, con número válido y ligado al Lead exacto,
puede satisfacer la excepción publicada. CP-06 evalúa el vínculo y el
número persistidos al confirmar. Su evidencia se limita al Folio
vigente y no exige una procedencia de creación, antigüedad ni una
llamada asociada.

Un usuario que pueda crear un Folio y escribir su relación con un Lead, o
editar la relación en un Folio existente para el que tenga autorización,
puede usar esa capacidad para satisfacer CP-06. Cambiar de etapa conserva
la exigencia independiente de permiso y alcance sobre el Lead. RC-01
comprueba el destino bajo la autoridad del actor en la creación manual.
CP-04 R2 limita su alta contextual a Leads que ya están en Concretado. La
excepción y las demás vías autorizadas conservan sus reglas vigentes.
[Evidencia de RC-01 R3](INCONNECT_RECORD_CREATION_FORMS_RC_01.md#rc-01-r3--sincronización-de-tablas-y-editores)

Tras instalar CP-04 R2 el 8 de diciembre, Chrome autenticado comprobó
el requisito pendiente en un Lead sintético de Meta. Un Folio válido
creado desde su propia tabla mediante RC-01 R3 quedó ligado a ese Lead
y la comprobación devolvió `satisfied`. Se retiraron las dos muestras
y se verificó la misma revisión publicada de CP-06.
[Validación de CP-04 R2](INCONNECT_COMMERCIAL_PROCESS_CP_04.md#instalación-y-validación-de-r2-en-dev-local-r1--8-de-diciembre-de-2026)

La integración de CI-01 volvió a comprobar por API que un Folio
manual válido satisface el requisito para el Lead exacto y permite la
transición posterior por CP-04. Comprobó también que una fuente
exenta sigue sujeta al par inicial durante el alta. La revisión 11
del proceso permaneció publicada.
[Resultados de integración de CI-01](INCONNECT_CREATE_INTEGRITY_CI_01.md#instalación-y-comprobaciones-completadas)
