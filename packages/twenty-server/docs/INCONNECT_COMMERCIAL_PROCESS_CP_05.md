# CP-05 — Commercial Activity / Toques V1

## Layout y uso

Toques es un tipo de widget de la ficha de registros de Twenty OSS. En
DEV-LOCAL-R1, abrir una ficha de Lead, entrar en **Editar layout** desde el
menú de la ficha, elegir o crear una pestaña y usar **Añadir widget → Toques**.
La opción se llama **Commercial activity** en inglés. Guardar desde el editor. La instalación deja que el operador elija la ubicación. En el widget,
**Historial** alterna el detalle y **Actualizar** vuelve a consultar el registro.
El historial usa páginas de 20 elementos y mantiene el orden de más reciente a
más antiguo, con desempate de canal e ID. La instalación no crea filas widgets.

## Fuentes y definición de contadores

| Indicador | Definición |
| --- | --- |
| Total de llamadas | Una fila por llamada lógica exacta en `core.inconnectVoiceCall`. Incluye entrantes persistidas y salientes reclamadas con vínculo persistido al destino o participante externo de Conference. Incluye llamadas activas y finalizadas, incluso si la duración es desconocida. Las reservas y las conexiones solamente del navegador se excluyen. |
| Entrantes y salientes | Partición del total por la dirección persistida en la llamada principal. |
| 10 segundos o más, menos de 10 segundos | Solo llamadas finalizadas con duración confirmada. Diez segundos exactos pertenecen al grupo largo. Cero y nueve pertenecen al grupo corto. |
| Duración total confirmada | Suma de segundos de conversación confirmados. Los intentos finalizados sin conexión confirmados por resultados no-answer, busy, canceled o declined aportan cero. Una llamada iniciada, un fallo sin evidencia o una llamada contestada sin duración disponible quedan sin clasificar. Si todas tienen duración desconocida se muestra no disponible. Si no hay llamadas, el total confirmado es cero. |
| Duración sin confirmar | Total de llamadas menos largas y cortas. Incluye activas y finalizadas sin evidencia suficiente. |
| Total de mensajes | Una fila por Message persistido en una Conversation vinculada al workspace, objeto de metadata y registro exactos. Incluye todos los estados. |
| Mensajes entrantes y salientes | Partición del total por la dirección persistida de Message. |
| Mensajes con error | Subconjunto saliente con estado definitivo FAILED. UNKNOWN permanece en salientes y en el total. Los DispatchAttempts y callbacks no crean filas en el resumen. Un reenvío comercial con un nuevo ID de Message cuenta una vez. |
| Última actividad disponible | Máxima fecha visible entre creación de la llamada y cronología de Messaging. Para entrantes se usa effectiveInboundAt y para salientes createdAt. Un cambio de estado actualiza la actividad existente. |

Conference conserva la identidad de la llamada de Voice. Para las contestadas
y finalizadas se suman únicamente intervalos persistidos y cerrados de tipo
`conversation` antes de redondear hacia abajo al segundo. Los intervalos
disjuntos son de la llamada lógica y cubren los relevos entre agentes. Hold,
consulta, timbrado y conexiones internas carecen de duración comercial. El
widget tampoco usa la duración de grabaciones ni el total de Calls que incluye
Hold y consulta. Voice directo usa la duración de puente persistida por sus flujos
de confirmación. El resumen abarca todo el historial vinculado sin filtro de
etapa, reingreso o Fecha IU.

Correo queda como **No disponible**. El timeline OSS
`getTimelineThreadsFromObjectRecord` busca participantes mediante relaciones
hacia Person y calcula la visibilidad de hilos por cuenta. Su recorrido de
relaciones usa autoridad de sistema. Este contrato de presentación no aporta
una asociación de mensajes entrantes y salientes con identidad exacta del Lead
y alcance humano verificable para un agregado. CP-05 tampoco infiere vínculos
por dirección. El detalle de Toques usa estado, dirección, fecha y duración
autorizadas. Las vistas existentes no publican una ruta estable al elemento
original para este uso y los DTO prescinden de contenido, teléfono, participantes,
adjuntos, grabaciones e identificadores de proveedor.

## Autorización, consultas y actualización

La ruta de lectura humana autoriza el registro por Common Find One y vuelve
a aplicar Record Access correlacionado dentro de la consulta de cada canal.
Voice conserva el permiso, la pertenencia y las restricciones del historial
de llamadas actual. Messaging usa su permiso funcional y aplica la autoridad
SQL central de Conversations vinculadas. El guard deriva workspace y actor
del token de sesión. Las credenciales de aplicación, API e impersonación
carecen de acceso a este endpoint humano. No hay contadores persistidos,
caché de autorización del widget ni nuevas rutas de escritura.

Voice reduce las filas del registro mediante su índice de historial
`(workspaceId, objectMetadataId, recordId, createdAt, id)`. La evidencia
de destino usa el índice de identidad de legs sin incorporarlos al conjunto
contado. WhatsApp usa el índice de Conversation vinculada y la unión de
Message por workspace, conversación y conexión. Cada consulta de resumen
devuelve una fila por fuente. El detalle consulta hasta 21 filas por fuente
para formar un máximo de 20 en el servidor. La paginación por clave conserva
microsegundos de PostgreSQL y aplica los filtros de identidad y autorización
antes de ordenar o limitar. La UI distingue carga, vacío, permiso, error y
fuente no disponible. Una consulta fallida nunca se convierte en cero.

La ficha consulta la vista activa al abrir Toques. Actualiza mientras la pestaña del navegador
está visible cada 30 segundos, al volver al foco, al reconectar la red o el
cliente SSE y bajo petición. El evento de Messaging disponible identifica
Conversation y el sistema Voice no emite una invalidación persistida por
registro. El sondeo acotado permite observar mensajes nuevos, cambios de
estado y llamadas finalizadas sin emitir información a un canal nuevo ni
solicitar reconciliación a Twilio.

La proyección de Voice y `selectVoiceCommercialMetrics` forman la capacidad
interna reutilizable. Cualquier consumidor futuro deberá aplicar su propia
autoridad de operación y reutilizar la misma proyección de duración confirmada
dentro de la consulta autorizada. CP-05 no registra validadores ni hooks de
transición de etapa.

## Instalación y evidencia

Fast Instance Command `1796324400000` agrega exclusivamente
`COMMERCIAL_ACTIVITY` al enum `core.pageLayoutWidget_type_enum`. No cambia filas,
tablas de actividad, Lead ni Folio. El camino de reversión conserva el valor
aditivo para evitar una reescritura de layouts y se detiene si existen widgets
de Toques. El plan requiere identidad del clúster dedicado, tracking específico,
respaldo comprobado y verificaciones de fuente antes de instalar.

Instalado en DEV-LOCAL-R1 el 4 de diciembre de 2026. El Fast se ejecutó una
vez tras verificar la identidad del clúster dedicado y la base, el tracking
y la lectura completa del respaldo con `pg_restore`. La huella SHA-256 del
respaldo se conserva en la evidencia privada.
La comparación en la transacción conservó 18 tablas protegidas, incluidas
las filas de layouts publicados, el proceso y el historial comerciales, y
los registros de Lead y Folio. Hay un build anterior recuperable de Nest.
El proxy Vite y Nest pasaron las comprobaciones de salud.

- Tipos de servidor y frontend, codegen del cliente verificado contra el
  esquema instalado, 179 pruebas focalizadas de servidor y 48 de frontend.
  Las suites incluyen regresiones de CP-01 a CP-04 R1, Voice y Messaging.
- La API creó y retiró dos Leads de prueba y 24 llamadas sintéticas aisladas.
  Para el registro probado devolvió 23 llamadas, 18 entrantes, 5 salientes,
  3 largas, 18 cortas, 2 con duración sin confirmar y 48 s confirmados.
  La llamada del otro Lead quedó fuera y el historial devolvió páginas de
  20 y 3 sin repeticiones. Se verificaron el estado vacío y el rechazo de
  peticiones anónimas, registros inexistentes y un objeto incorrecto.
- Un layout de ficha independiente se guardó y volvió a leer por la API
  nativa con Toques en la pestaña elegida. El editor React se ejercitó por
  prueba del selector. El layout temporal fue retirado. Los layouts
  publicados de Lead coincidieron antes y después. El operador confirmó
  desde su navegador que el editor ofrece el widget y permite colocarlo
  como secundario en pantalla completa, como principal en el panel
  izquierdo y en la vista rápida. También confirmó su uso en modo oscuro.
  Esta comprobación visual y de colocación corresponde a CP-05 antes de R1.
- WhatsApp se ejercitó en PostgreSQL con fixtures de Message, Conversation
  y DispatchAttempts. La consulta probada devolvió 4 mensajes, 1 entrante,
  3 salientes y 1 fallo definitivo, conservó UNKNOWN, y excluyó otros
  workspaces, objetos y conversaciones ajenas. La API de DEV-LOCAL-R1 mostró
  **No disponible** porque Messaging carecía de un anclaje CRM configurado.
- En la muestra local el agregado de Voice tardó 4,1 ms en PostgreSQL y la
  lectura de la API con fixtures tardó 27 ms. El plan usó el índice de
  historial de Voice. En WhatsApp, el plan usó los índices del vínculo
  exacto y de Conversation en Message. La muestra de rendimiento de este
  canal carecía de actividad enlazada y no representa su volumen operativo.
- La cuenta limitada existente fue rechazada al autenticar. Las
  comprobaciones reales de roles restringidos, equipos y permisos de campo
  siguen pendientes. El alcance de otros workspaces se probó con fixtures
  de consulta en PostgreSQL.

CP-04 R1 fue confirmado en navegador por el operador el 4 de diciembre de
2026. La validación con sesión limitada sigue un control independiente.
[Véanse CP-04 y R2](INCONNECT_COMMERCIAL_PROCESS_CP_04.md).

## CP-05 R1 · Presentación responsive

Disponible en el frontend de DEV-LOCAL-R1. Los totales tienen mayor
jerarquía, las tarjetas usan los iconos y los tokens nativos de Twenty,
y los estados de canal se muestran con etiquetas breves. Se conservan
Historial, Actualizar, Última actividad y la duración sin confirmar.

Las tarjetas se apilan en contenedores estrechos y pasan a tres columnas
a partir de 38 rem de ancho útil. El navegador comprobó el CSS servido por
Vite con una muestra sintética en seis anchos de 210 a 824 px, tanto en
modo claro como oscuro. Los 12 casos pasaron sin desbordamiento horizontal.
También pasaron cinco pruebas focalizadas de presentación, actualización y
editor, además de la comprobación TypeScript del frontend. Se compilaron y
sirvieron los catálogos de inglés y español en Vite.

El 7 de diciembre de 2026 el operador confirmó personalmente desde el
navegador que la presentación de R1 le resulta satisfactoria en la ficha
completa, el panel lateral y la vista rápida. Se conserva el diseño
aprobado. El 8 de diciembre el operador verificó que Toques contabilizó
una sola llamada comercial saliente real en un Lead del piloto, con 12
segundos de duración confirmada. Siguen pendientes la prueba entrante
de Voice y las comprobaciones con usuarios limitados.
[Aceptación del recorrido](INCONNECT_COMMERCIAL_PROCESS_CP_04.md#aceptación-funcional-del-8-de-diciembre-de-2026)
