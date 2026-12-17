# CC-04 · Historial y actividad por canal

CC-04 usa las tablas instaladas de CC-01, CC-02 y CC-03. En **Calls** del
Lead, **Recents** del teléfono y **Toques**, el selector presenta los
canales activos con actividad visible para el usuario en esa vista. Se
puede consultar con permiso de lectura aunque falte permiso para marcar
o enviar. **Todos los canales** incluye las llamadas históricas sin canal
bajo su autorización original. El filtro por canal exige atribución exacta.

- **Voice.** Las llamadas atribuidas exigen elegibilidad vigente en el
  canal original, por asignación individual o equipo activo del mismo
  workspace. El predicado se añade al alcance de Voice y Record Access
  en listas, consultas por ID, listado de grabaciones, reproducción y
  descarga. Pausar la línea conserva el historial autorizado. Desactivar
  el canal o retirar la última asignación válida retira el acceso.
- **Toques.** Resumen, duración, última actividad y detalle usan el mismo
  filtro. WhatsApp usa la conexión exacta de la Conversation y su permiso de
  lectura. Los workspaces Messaging en modo legacy conservan la lectura
  previa en la vista general. Los recuentos conservan una fila por llamada
  comercial lógica y una por mensaje, con desempates y microsegundos de
  CP-05. La selección reinicia la paginación y el cursor de Toques pertenece
  a ese filtro.
- **CP-06.** Los contadores humanos reutilizan el alcance actualizado de
  Voice. La decisión de transición sigue evaluando toda la evidencia
  comercial persistida del Lead exacto en su transacción, con los umbrales
  y excepciones publicados.

[Roadmap](INCONNECT_PRODUCT_BACKLOG.md#cc--communication-channels--multi-line-voice--multi-sender-messaging) ·
[CC-01](INCONNECT_COMMUNICATION_CHANNELS_CC_01.md) ·
[CC-02](INCONNECT_COMMUNICATION_CHANNELS_CC_02.md) ·
[CC-03](INCONNECT_COMMUNICATION_CHANNELS_CC_03.md) ·
[CP-05](INCONNECT_COMMERCIAL_PROCESS_CP_05.md) ·
[CP-06](INCONNECT_COMMERCIAL_PROCESS_CP_06.md)

## Validación de fuente

Pasaron 35 pruebas focalizadas de servidor y 10 de frontend en WSL,
con SQL inspeccionado sin conexión y rutas REST con dependencias simuladas.
Oxlint con diagnóstico de tipos pasó en ambos paquetes. Los comandos,
huellas, resultados y recursos se conservaron en `.cache/cc-04-validation/`.

## Aceptación en DEV-LOCAL-R1

Tras el corte autorizado de API y frontend, comprobar con actividad
existente y perfiles autorizados que cada selector limita sus filas y
agregados, y que cambiarlo vuelve a la primera página. Cotejar el modo
general con el historial previo. Probar con un perfil que pueda leer sin
marcar ni enviar, y con otro sin acceso al canal o al Lead, incluidas las
rutas directas de llamada y grabación. Comprobar búsqueda por canal y
remitente en Inbox y la vista de requisitos de CP-06. Los escenarios que
requieran cambios de asignaciones, fixtures persistidos o tráfico externo
siguen sujetos a autorización específica. [Gates de instalación](INCONNECT_OPERATIONS_AND_UPGRADES.md#dev-local-r1--operación-del-crm-real)

## Corte del 17 de diciembre de 2026

El operador aceptó la fuente y autorizó el corte de API y Vite en
DEV-LOCAL-R1. El preflight PostgreSQL `READ ONLY` acreditó el destino y
cero operaciones incompatibles. Se promovieron Nest `581620` y Vite
`581699`. Pasaron salud y configuración directa y vía proxy,
descubrimiento TypeORM offline y denegación anónima. PostgreSQL, Redis,
workers, proxies, túnel Meta y configuraciones conservaron sus
identidades o huellas. Coincidió el estado personal de lectura tras el
recorrido. Los artefactos anteriores quedaron disponibles para rollback.

| Superficie | Resultado en el CRM autenticado |
| --- | --- |
| Calls | La vista general mostró 48 intentos, 30 contestadas y 19:36 de conexión. Canal Digital mostró 4 intentos, 2 contestadas y 00:40. |
| Recents | El selector mostró Canal Digital. Se cargaron llamadas del 15 y 9 de diciembre con el teléfono desconectado. |
| Toques | El filtro pasó de 44 a 3 llamadas comerciales y de 1 001 a 40 segundos confirmados. Los 51 mensajes correspondían al canal. El historial mantuvo la selección y presentó el control de página siguiente. |
| Grabaciones | La sesión autorizada abrió y reprodujo una grabación local del canal. El listado directo y la reproducción vía proxy devolvieron HTTP 403 sin sesión. |
| CP-06 | En un Lead de piloto en Pendiente de contactar, la vista de transición mostró una larga de al menos 10 segundos o dos cortas, cero intentos visibles de ambas clases y el guardado deshabilitado. Se canceló el diálogo. |
| Inbox | Canal y remitente filtraron la conversación vinculada. Una búsqueda sin coincidencias mostró el estado vacío y al borrarla reapareció la conversación. El enlace abrió el Lead correcto. |

La comprobación utilizó la asignación y sesión existentes. La revocación
de un canal con un segundo perfil y el avance de página en navegador
quedan fuera de esta evidencia física. Se reutilizaron las pruebas de
fuente aprobadas. El manifiesto y los preflights del corte están en
`.cache/cc-04-dev-local-r1-install/`.
