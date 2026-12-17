# REQ-MSG-001-C-R1 · ensayo físico del 16 de diciembre de 2026

El operador aceptó la implementación en fuente y autorizó el ensayo aislado.
La referencia de Git es `feature/inconnect-lead-management`, HEAD
`63efef4d8b3d04ddda78c585d54e503c30587e2e`, más los cambios locales de C-R1.
Las 121 pruebas del checkpoint son evidencia previa. La instalación y la
activación de DEV-LOCAL-R1 conservan su gate.
[Contrato financiero](INCONNECT_MESSAGING_COST_ACCOUNTING.md#req-msg-001-c-r1--estimación-automática-durable)

## Fast Command y aislamiento

La vía de 001-B + R1 se reutilizó a partir de una copia privada del
clon detenido y acreditado de ese ensayo. PostgreSQL y Redis sólo
tuvieron listeners de loopback en namespaces distintos del anfitrión.
El launcher exigió red sin ruta por defecto ni interfaz exterior,
montajes privados, entorno limpio, identidad PostgreSQL por disco y
TCP, y Redis de ensayo sin colas operativas. Las pruebas de negocio
usaron mensajes, conexiones, receipts y tarifas sintéticos. Del
contenido histórico de la copia se recogieron conteos y huellas
para la comprobación de conservación.

El CLI de la build candidata descubrió 182 Legacy instalados, 138 Fast
históricos completos y 38 Slow históricos completos. El único Fast
pendiente fue
`2.32.0_AddInconnectMessagingAutomaticCostsFastInstanceCommand_1797462000000`.
El Fast de 001-B estaba completo. El segmento de workspace contiene
los refresh históricos de Voice y Finanzas. El recorrido autorizado
`run-instance-commands` se ejecutó sin `--force` ni `--include-slow`, y
quedó limitado al Fast nuevo. Un `upgrade` agregado tiene un recorrido de
workspace distinto y queda fuera de este ensayo.

La primera ejecución oficial registró un intento completado de instancia
y dos de workspace. La segunda omitió el Fast por tracking y conservó
las mismas 197 filas previas, además de los tres intentos nuevos. Se
conservaron las huellas de 27 mensajes, 48 receipts, 32 eventos y 73 filas
Outbox. Las tablas de tarifas, evidencia contable y revisiones del
baseline estaban vacías. La instalación creó cero intenciones
financieras. Los tres triggers quedaron deshabilitados.

En una segunda copia se sembraron una tarifa, una calificación y
una revisión manual sintéticas antes del Fast. El runner y su
repetición conservaron las tres huellas y la del Outbox completo.
La comprobación de conservación de revisiones abarcó así un ledger
con datos además del baseline archivado.

El catálogo PostgreSQL confirmó el CHECK de estados, la unicidad compuesta
del Outbox, el índice parcial exigible y la referencia de procedencia por
intención, workspace y Message. El CHECK contable exige una procedencia
humana o automática. Los cambios de Outbox concuerdan con la entidad
TypeORM. El ledger sigue gestionado mediante SQL explícito. Su ALTER
conserva los INSERT manuales de 001-C. El Fast requiere propiedad de
las tablas y capacidad de crear la función en `core`. En runtime, los
triggers invoker requieren lectura de sus referencias causales e INSERT
en Outbox. El consumidor usa SELECT y UPDATE en Outbox, SELECT sobre
las tablas de ámbito y evidencia, el lock del Message, y SELECT e INSERT
en estimaciones. El runner de ensayo usó el propietario privado del
clon. El corte futuro debe verificar los grants exactos de sus
principales runtime.

## Artefactos

Twenty Shared se reconstruyó con Vite, declaraciones emitidas por
`tsgo` y resolución con `tsc-alias`, en un candidato local. Nest,
CLI y worker se compilaron con el target SWC nativo. El SDK empaquetado
se tomó del artefacto local que usa el target del servidor. El primer
preflight de arranque se detuvo por falta de ese asset, antes de
invocar el runner. Se corrigió el empaquetado y se usó una copia nueva.
Typecheck y runtime resolvieron Twenty Shared mediante sus exports
nativos. Las huellas y los logs locales se conservaron bajo
`.cache/inconnect-001c-r1-physical/`.

## Capacidad y recuperación manual

Los diez trabajos corresponden al límite de cada ejecución del job
financiero. En la ruta normal, el scheduler de recuperación hace una
solicitud por minuto. Por lo tanto, el mismo límite condiciona la
capacidad nominal normal y la recuperación. Un tick con 15 intenciones
procesó 10 y dejó 5 exigibles. Un segundo tick drenó las cinco.

Para una intención terminal, identificar primero el Message y la
causa mediante su ID durable. Un operador con los dos permisos
financieros y acceso vigente al Message puede recalcular únicamente
ese Message mediante la mutación autorizada de 001-C, tras subsanar
la causa. Conservar la intención terminal y su número de intentos
como evidencia. Una restitución administrativa de la intención
requeriría autorización específica, verificación de la causa y un
registro de auditoría del nuevo intento. Evitar cambiar el estado de
entrega o reenviar al proveedor para recuperar un cálculo.

## Resultados físicos de cálculo y fallos

| Comprobación | Evidencia en el clon |
| --- | --- |
| Captura y activación independiente | Un mensaje previo a la captura generó cero intenciones. Con captura habilitada y consumo deshabilitado quedaron 15 intenciones pendientes. La reversión de una transacción de origen eliminó tanto el mensaje sintético como su intención. |
| Webhook y deduplicación | El worker real de webhooks procesó un receipt Meta sintético durante un fallo del consumidor financiero. El evento de entrega quedó correlacionado con `appliedToProjection=false`, el Message permaneció `READ` y se capturó una intención. La repetición equivalente colapsó en la prueba de constraints y trigger. |
| Finanzas | El worker real acreditó gratis con cero y moneda nula, ausencia de evidencia, contradicción, facturable sin tarifa y facturable con tarifa sintética. Conservó `0.123456789012 MXN` y `0.000000000001 USD` en componentes distintos y seleccionó una tarifa histórica cuyo intervalo mide dos microsegundos. |
| Concurrencia y autoridad | Dos consumidores Nest atendieron el mismo conjunto sin multiplicar revisiones. El recálculo manual compitió con el automático bajo el lock PostgreSQL del mismo Message y quedó una revisión. La vía manual recibió una autoridad sintética limitada para la prueba. Una intención con referencia cruzada a otro workspace quedó en `INVALID_COST_INTENT`. |
| Atomicidad | Una excepción antes del INSERT y otra después del INSERT, al actualizar el Outbox, dejaron cero revisiones confirmadas para las intenciones fallidas. El reinicio y los reintentos recuperaron las intenciones válidas sin doble contabilización. |
| Leases y agotamiento | Se observó un lease de 120 segundos, se mató el worker dueño del lease y otro retomó el trabajo. El predicado de finalización rechazó el token antiguo. Se observaron las esperas programadas de 60 segundos por intento y el fallo terminal en el quinto. Los fixtures adelantaron `availableAt` y el vencimiento del lease para acotar el ensayo. El código y sus parámetros permanecieron iguales. |
| Redis | Un error real de Redis al encolar quedó registrado y el siguiente tick recuperó la intención. También se detuvo y reinició el proceso Redis privado. Un mensaje pudo confirmar su intención durante la interrupción y el worker la procesó tras recuperar Redis. |

El caso de evidencia tardía detectó que `ORDER BY revision` podía resolver
la proyección `revision::text`. El motor compartido ahora ordena por
`entry.revision` y devuelve la revisión como texto. La regresión física
comprobó la sucesión 9 → 10 → 11, incluida la referencia a la revisión
inmediatamente anterior. Pasaron 26 pruebas de las dos suites financieras
afectadas, con las constantes nativas de Twenty Shared. Se repitieron
typecheck acotado y compilación del candidato.

## Independencia y rollback

Con una intención financiera deliberadamente fallida y todavía
pendiente, el worker de despacho real completó `FAILED_BEFORE_SUBMIT`
para un remitente sintético deshabilitado y conservó nula la marca de
solicitud al proveedor. El worker de media aplicó su rechazo de seguridad
normal al adjunto sintético y el publicador marcó el evento de media
`PUBLISHED`. El ensayo usó el caso seguro de proveedor deshabilitado
para ambas superficies. La prueba del webhook acreditó procesamiento
de estado sin transición de entrega durante el fallo financiero.

El rollback suspendió el consumo y la captura antes de arrancar el
worker anterior con el esquema ampliado. El worker anterior completó
la recuperación de Outbox sin seleccionar la intención financiera
pendiente. Permanecieron la revisión automática y el tracking. Al
restaurar el binario candidato, se registró el cron mediante el CLI.
Su siguiente tick natural procesó la intención pendiente una sola
vez. La revisión previa y las huellas de tracking coincidieron después
de reactivar. El ensayo conservó el esquema ampliado. El primer intento
de rollback se detuvo porque el binario anterior se arrancó desde un
directorio que hizo resolver las entidades desde el build candidato.
El ensayo final montó su árbol en el directorio `dist` esperado y usó
su propio directorio de trabajo.

La consulta contextual de Messaging ejecutó una lectura PostgreSQL de
un registro Person sintético vinculado mientras la intención financiera
seguía en reintento. El ensayo usó autoridad de conversación y Record
Access de fixture, aplicados en la consulta. La llamada sin esa
autoridad obtuvo una denegación. Las pruebas de concurrencia manual
y contexto no modificaron Roles ni asignaciones.

Quedan para el corte operativo la comprobación de grants con los
principales efectivos, la aceptación de navegador y los gates de
`/healthz` y `/client-config` del entorno objetivo. La prueba de
independencia de despacho y media acreditó sus rutas con un remitente
deshabilitado, que no realiza submit ni descarga externa. Tarifas
comerciales, conciliación, verificación exacta de «ga» e incidencia
del PDF histórico siguen pendientes. PG0, PG1, Stage C5 y exact-upgrade
conservan sus gates.
